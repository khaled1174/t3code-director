// v0.10.0: delivery (docs/DESIGN-0.10.0.md). Every Git and gh command the engine runs is here: argument arrays, no shell, the project
// folder as cwd, no prompts, bounded time and output. Nothing here keeps state; the record (src/director.ts) decides when each runs.
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, isAbsolute, join } from 'node:path';

export type Delivery = { mode: 'branch' | 'pr'; base?: string; branch?: string; remote: string; draft: boolean };
export type Run = { ok: boolean; code: number | null; out: string; err: string; missing?: boolean; timedOut?: boolean };

/**
 * Copied from templates/project-guard/director-guard.mjs (SECRET), unchanged: tests/v0.10.0.test.ts keeps the two lists equal. The guard
 * file is not edited, because an installed guard is compared with the package copy byte for byte.
 */
const B = String.raw`(?:^|[\s'"=(:<,/])`,
  E = String.raw`(?=$|[\s'";|&)>,])`;
export const SECRET = [
  new RegExp(`${B}\\.env(?:\\.(?!example\\b|sample\\b|template\\b|dist\\b|defaults\\b)[\\w.-]+)?${E}`),
  new RegExp(`${B}\\.envrc${E}`),
  new RegExp(`${B}id_(?:rsa|dsa|ecdsa|ed25519)${E}`),
  new RegExp(String.raw`[\w-]\.(?:pem|key|p12|pfx|jks|keystore)(?=$|[\s'";|&>])`),
  new RegExp(`${B}credentials\\.json${E}`),
  /\.aws\/credentials\b/,
  new RegExp(`${B}\\.(?:npmrc|netrc|pgpass)${E}`),
  new RegExp(String.raw`(?:^|[\s'"=(:<,])(?:\./)?secrets/`),
  /(?:^|[\s'"=(:<~/])\.ssh\//,
  /\.config\/gh\//
];
/**
 * A path in a commit that looks like a secret: the guard's patterns, tried on the path and on every tail of it (a `secrets/` folder
 * anywhere), and two names the fingerprint never reads and the guard does not list (`credentials*`, `auth.json`). Not the fingerprint's
 * `.env*`, which would refuse a committed `.env.example`; the guard's own `.env` pattern leaves the example files out.
 */
export function secretPath(p: string): boolean {
  const parts = p.split('/'),
    tails = parts.map((_, i) => parts.slice(i).join('/'));
  return /(^|\/)(credentials[^/]*|auth\.json)$/.test(p) || tails.some(t => SECRET.some(r => r.test(' ' + t)));
}

const KEYS = ['mode', 'base', 'branch', 'remote', 'draft'];
const name = (v: unknown, what: string) => {
  if (typeof v !== 'string' || !v || v.length > 200 || v.startsWith('-') || /[\s\x00-\x1f\x7f]/.test(v))
    throw new Error(
      `invalid delivery.${what}: a non-empty name of at most 200 characters, without spaces or control characters, not starting with "-"`
    );
  return v;
};
/** The plan's `delivery`, checked and with its defaults filled in. Part of the plan hash. */
export function normalizeDelivery(v: any): Delivery {
  if (!v || typeof v !== 'object' || Array.isArray(v))
    throw new Error('invalid delivery: {"mode":"branch"|"pr", "base"?, "branch"?, "remote"?, "draft"?}');
  const extra = Object.keys(v).filter(k => !KEYS.includes(k));
  if (extra.length) throw new Error(`invalid delivery: unknown ${extra.join(', ')}`);
  if (!['branch', 'pr'].includes(v.mode))
    throw new Error(
      'invalid delivery.mode: "branch" (commits on a branch of this repository) or "pr" (the branch is pushed and a pull request opened)'
    );
  if (v.draft !== undefined && typeof v.draft !== 'boolean') throw new Error('invalid delivery.draft: true or false');
  const out: Delivery = {
    mode: v.mode,
    ...(v.base !== undefined ? { base: name(v.base, 'base') } : {}),
    ...(v.branch !== undefined ? { branch: name(v.branch, 'branch') } : {}),
    remote: v.remote === undefined ? 'origin' : name(v.remote, 'remote'),
    draft: v.draft ?? false
  };
  if (out.branch !== undefined && out.branch === out.base)
    throw new Error('invalid delivery: branch is the base; the director never commits on the base');
  return out;
}
/** director/<slug of the title>-<first 8 of the plan hash>. */
export function defaultBranch(title: string, hash: string): string {
  const slug =
    String(title)
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '')
      .slice(0, 40)
      .replace(/-+$/, '') || 'plan';
  return `director/${slug}-${hash.slice(0, 8)}`;
}

// ------------------------------------------------------------------------------------------------ running git and gh
let trace: ((argv: string[]) => void) | null = null;
/** Tests: see every command this module runs. */
export function setGitTrace(fn: ((argv: string[]) => void) | null) {
  trace = fn;
}
const ENV = () => ({
  ...process.env,
  GIT_TERMINAL_PROMPT: '0',
  GH_PROMPT_DISABLED: '1',
  GIT_EDITOR: 'true',
  GIT_OPTIONAL_LOCKS: '0'
});
function run(
  bin: string,
  label: string,
  args: string[],
  cwd: string,
  o: { timeout?: number; input?: string; env?: Record<string, string> } = {}
): Run {
  trace?.([label, ...args]);
  const r = spawnSync(bin, args, {
    cwd,
    encoding: 'utf8',
    timeout: o.timeout ?? 60000,
    maxBuffer: 8 * 1024 * 1024,
    env: { ...ENV(), ...o.env },
    input: o.input,
    stdio: [o.input !== undefined ? 'pipe' : 'ignore', 'pipe', 'pipe']
  });
  const e: any = r.error;
  return {
    ok: !e && r.status === 0,
    code: r.status,
    out: String(r.stdout ?? ''),
    err: String(r.stderr ?? '') + (e && e.code !== 'ENOENT' ? `\n${e.message}` : ''),
    ...(e?.code === 'ENOENT' ? { missing: true } : {}),
    ...(e?.code === 'ETIMEDOUT' ? { timedOut: true } : {})
  };
}
export const git = (
  cwd: string,
  args: string[],
  o: { timeout?: number; input?: string; env?: Record<string, string> } = {}
) => run('git', 'git', args, cwd, o);
/**
 * v0.17.2: one more setting for one call of Git, beside whatever the environment already gives. Some network shares (seen on SMB) change a
 * file's change time when it is only read, and Git takes that for a change by default: held work could not go back into the project although
 * every byte was the same. Size, time of writing and content are still compared.
 */
const noChangeTime = (): Record<string, string> => {
  const n = Number(process.env.GIT_CONFIG_COUNT) || 0;
  return {
    GIT_CONFIG_COUNT: String(n + 1),
    [`GIT_CONFIG_KEY_${n}`]: 'core.trustctime',
    [`GIT_CONFIG_VALUE_${n}`]: 'false'
  };
};
const ghBin = () => process.env.DIRECTOR_GH || 'gh';
/**
 * v0.13.1 (C5): every call of gh names its host. `--repo OWNER/NAME` lets gh choose the host (an enterprise host configured in its
 * environment was read instead of github.com, gh 2.46.0); `--repo github.com/OWNER/NAME` and `auth status --hostname github.com` do not.
 */
export const GH_HOST = 'github.com';
export const hosted = (repo: string) => `${GH_HOST}/${repo}`;
export const gh = (cwd: string, args: string[]) => run(ghBin(), 'gh', args, cwd, { timeout: 120000 });
const value = (r: Run) => (r.ok ? r.out.trim() : null);
/**
 * v0.13.3 (A.2): a diagnostic line: what Node says about a process it ran (`spawnSync git EPIPE`: its error's message, which `run` appends),
 * or a bare signal name; never what the process or the world said. It can differ between two readings of the same state.
 */
export const diagnostic = (l: string) => /^(?:spawn(?:Sync)? \S+ E[A-Z0-9]+|SIG[A-Z0-9]+)$/.test(String(l).trim());
/** The last lines a command printed, for the owner: what it said, literally. */
// v0.13.3 (A.2): the window of the last `n` lines is of what the process said; Node's diagnostics follow it, outside the window (0.13.2
// counted them inside it, so one of them pushed the first line out and two readings of one state were two windows).
export function tail(r: Run, n = 20): string[] {
  const lines = `${r.out}\n${r.err}`
      .split('\n')
      .map(l => l.trimEnd())
      .filter(Boolean),
    said = lines.filter(l => !diagnostic(l));
  return [
    ...(r.missing ? ['command not found'] : []),
    ...(r.timedOut ? ['timed out'] : []),
    ...said.slice(-n),
    ...lines.filter(diagnostic)
  ].map(l => l.slice(0, 400));
}

// ------------------------------------------------------------------------------------------------ reads
export const isRepo = (cwd: string) => value(git(cwd, ['rev-parse', '--is-inside-work-tree'])) === 'true';
export const headOf = (cwd: string) => value(git(cwd, ['rev-parse', '--verify', '-q', 'HEAD'])) || null;
export const branchOf = (cwd: string) => value(git(cwd, ['symbolic-ref', '-q', '--short', 'HEAD'])) || null;
export const resolve = (cwd: string, ref: string) =>
  value(git(cwd, ['rev-parse', '--verify', '-q', `${ref}^{commit}`])) || null;
/** v0.13.9: the tree the index holds now, i.e. what a commit made from it holds. Writes only tree objects, as `git commit` does. */
export const indexTree = (cwd: string) => value(git(cwd, ['write-tree'])) || null;
export const treeOf = (cwd: string, ref: string) =>
  value(git(cwd, ['rev-parse', '--verify', '-q', `${ref}^{tree}`])) || null;
/** v0.13.9: the paths that differ between two trees; null when Git cannot say. */
export function treeDiff(cwd: string, a: string, b: string): string[] | null {
  const r = git(cwd, ['diff-tree', '-r', '--name-only', '-z', '--no-renames', a, b]);
  return r.ok ? r.out.split('\0').filter(Boolean) : null;
}
/** Paths `git status` shows (tracked changes and untracked files, not ignored ones). */
export const dirty = (cwd: string): string[] => changes(cwd).map(c => c.path);
/** The same, with whether Git already tracks each path. */
export function changes(cwd: string): { path: string; tracked: boolean; fresh?: boolean }[] {
  const r = git(cwd, ['--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=all']);
  if (!r.ok) return [{ path: `(git status failed: ${tail(r, 1)[0] ?? 'no output'})`, tracked: true }];
  const items = r.out.split('\0'),
    out: { path: string; tracked: boolean; fresh?: boolean }[] = [];
  for (let i = 0; i < items.length; i++) {
    const x = items[i];
    if (!x) continue;
    // Finder writes `.DS_Store` whenever somebody opens the folder: it is nobody's work and no reason to stop.
    if (/^\?\? (.*\/)?\.DS_Store$/.test(x)) continue;
    // `fresh`: staged and not on the branch, as a new file is between `git add` and the commit.
    out.push({ path: x.slice(3), tracked: !x.startsWith('??'), ...(x[0] === 'A' ? { fresh: true } : {}) });
    if (/^[RC]/.test(x)) i++;
  }
  return out;
}
export function ancestor(cwd: string, a: string, b: string) {
  return git(cwd, ['merge-base', '--is-ancestor', a, b]).ok;
}
/** Commits after `from` up to HEAD, oldest first, with this director's trailers. */
export function trailerCommits(cwd: string, from: string): { sha: string; plan: string[]; task: string[] }[] | null {
  const r = git(cwd, [
    'log',
    '--reverse',
    '--format=%H%x1f%(trailers:key=Director-Plan,valueonly,separator=%x1d)%x1f%(trailers:key=Director-Task,valueonly,separator=%x1d)%x1e',
    `${from}..HEAD`
  ]);
  if (!r.ok) return null;
  return r.out
    .split('\x1e')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const [sha, plan, task] = s.split('\x1f');
      const list = (x = '') =>
        x
          .split('\x1d')
          .map(v => v.trim())
          .filter(Boolean);
      return { sha, plan: list(plan), task: list(task) };
    });
}
export function stagedPaths(cwd: string): string[] | null {
  const r = git(cwd, ['diff', '--cached', '--name-only', '-z']);
  return r.ok ? r.out.split('\0').filter(Boolean) : null;
}
/** `gh` that can act: found and signed in. */
export function ghReady(cwd: string): { ok: boolean; why?: string } {
  const r = gh(cwd, ['auth', 'status', '--hostname', GH_HOST]);
  return r.ok
    ? { ok: true }
    : {
        ok: false,
        why: r.missing
          ? `gh was not found (${ghBin()})`
          : `gh auth status failed: ${tail(r, 2).join(' / ') || 'exit ' + r.code}`
      };
}

// ------------------------------------------------------------------------------------------------ preflight
export type Preflight = {
  problems: string[];
  warnings: string[];
  branch: string;
  base: string | null;
  startRef: string | null;
  /** v0.16.0: the plan starts from the last plan's branch, because `base` (as approved) does not hold its work. */
  on?: Stand;
};
/** v0.16.0: the branch another one stands on, its last commit of the director's, and the base the owner approved. */
export type Stand = { branch: string; head: string; base: string | null };
/** v0.16.0: a delivered branch whose work the owner turned down: they said so when they abandoned its plan, or closed its pull request without merging. `newer`: than the branch the next plan stands on. */
export type Refused = { branch: string; head: string; under: string | null; why: string; newer: boolean };
/**
 * v0.16.0: does this commit hold that work? Only what Git proves: it is an ancestor, or merging it would change nothing (a squash or a rebase
 * of it is there). Anything Git cannot say is no.
 */
export function holds(cwd: string, ref: string, work: string): boolean {
  if (ancestor(cwd, work, ref)) return true;
  const m = git(cwd, ['merge-tree', '--write-tree', '--no-messages', ref, work]),
    tree = treeOf(cwd, ref);
  return m.ok && !!tree && m.out.trim() === tree;
}
/**
 * v0.16.0: where the next plan starts under a mandate. `ref`: where it would start by itself. When that holds the last plan's work, it is
 * there; otherwise it is the last plan's branch. When neither can be shown to hold the work there is a problem, and nothing is guessed.
 */
export function standing(
  cwd: string,
  last: { branch: string; head: string },
  ref: string | null
): { startRef?: string; problem?: string } {
  if (!resolve(cwd, last.head))
    return {
      problem: `the last plan's work (${last.branch} at ${last.head.slice(0, 12)}) is not in this repository any more, so nothing shows where the next plan starts: the owner brings the branch back (git fetch, or git branch), or approves this plan themselves from the base it names: ./director approve --hash HASH --from-base --owner-said "<their words>"`
    };
  if (ref && resolve(cwd, ref) && holds(cwd, ref, last.head)) return {};
  const tip = resolve(cwd, `refs/heads/${last.branch}`);
  if (!tip) return { startRef: last.head };
  return ancestor(cwd, last.head, tip)
    ? { startRef: `refs/heads/${last.branch}` }
    : {
        problem: `${last.branch} was moved and does not hold the last plan's work (${last.head.slice(0, 12)}) any more, and neither does ${ref ? ref.replace(/^refs\/(heads|remotes)\//, '') : 'any base'}: the owner puts the branch back, or approves this plan themselves from the base it names: ./director approve --hash HASH --from-base --owner-said "<their words>"`
      };
}
/**
 * What stands between this repository and the plan's delivery. Read-only, except `git fetch <remote> <base>` and `git ls-remote` when
 * `fetch` is set (approval and the first send, mode pr).
 */
export function preflight(
  cwd: string,
  dl: Delivery,
  o: {
    title: string;
    root: string;
    rec?: any;
    fetch?: boolean;
    workspaces?: string[];
    /** v0.16.0: the last delivered branch, when this plan is to stand on it. */
    last?: { branch: string; head: string } | null;
    /** v0.16.0: delivered work the owner turned down, newest first, and the branch under it. */
    refused?: Refused[];
  }
): Preflight {
  const problems: string[] = [],
    warnings: string[] = [],
    branch = dl.branch ?? defaultBranch(o.title, o.root),
    mine = !!o.rec?.start && o.rec.branch === branch;
  if (!isRepo(cwd))
    return { problems: [`${cwd} is not a Git repository`], warnings, branch, base: null, startRef: null };
  const away = (o.workspaces ?? []).filter(w => w !== cwd);
  if (away.length)
    problems.push(
      `delivery works in the project folder, and a coordinator session works in another folder (${away.join(', ')})`
    );
  if (!headOf(cwd)) problems.push('the repository has no commits yet');
  const d = dirty(cwd);
  if (d.length)
    problems.push(
      `the working tree is not clean (${d.length} path${d.length > 1 ? 's' : ''}: ${d.slice(0, 20).join(', ')}${d.length > 20 ? ', …' : ''}); the owner commits, moves or ignores them first: the director never discards work`
    );
  const who = ['user.name', 'user.email'].filter(k => !value(git(cwd, ['config', '--get', k])));
  if (who.length)
    problems.push(`no Git identity for commits (${who.join(', ')} not set); set it with git config in this repository`);
  if (branch.includes('@{') || !git(cwd, ['check-ref-format', '--branch', branch]).ok)
    problems.push(`"${branch}" is not a valid branch name`);
  let base: string | null = dl.base ?? null,
    startRef: string | null = null,
    remoteOk = true;
  if (dl.mode === 'pr' && !git(cwd, ['remote', 'get-url', dl.remote]).ok) {
    remoteOk = false;
    problems.push(`remote "${dl.remote}" does not exist in this repository`);
  }
  if (dl.mode === 'branch') {
    if (!base) {
      base = branchOf(cwd) ?? o.last?.branch ?? null;
      for (const x of o.refused ?? []) if (base === x.branch) base = o.last?.branch ?? x.under;
      if (!base)
        problems.push('HEAD is detached, so there is no current branch to start from: name the base in delivery.base');
    }
    if (base) {
      startRef = `refs/heads/${base}`;
      if (!mine && !resolve(cwd, startRef)) problems.push(`the base branch "${base}" cannot be resolved here`);
    }
  } else if (remoteOk) {
    if (!base) {
      const def = value(git(cwd, ['symbolic-ref', '-q', '--short', `refs/remotes/${dl.remote}/HEAD`]));
      base = def?.startsWith(dl.remote + '/') ? def.slice(dl.remote.length + 1) : null;
      if (!base)
        problems.push(
          `name the base: ${dl.remote}'s default branch is not known here (refs/remotes/${dl.remote}/HEAD); set delivery.base`
        );
    }
    if (base) {
      startRef = `refs/remotes/${dl.remote}/${base}`;
      if (o.fetch && !mine) {
        const f = git(cwd, ['fetch', '--quiet', dl.remote, base], { timeout: 120000 });
        if (!f.ok) problems.push(`git fetch ${dl.remote} ${base} failed: ${tail(f, 3).join(' / ')}`);
      }
      if (!mine && !resolve(cwd, startRef))
        problems.push(
          `the base "${dl.remote}/${base}" cannot be resolved${o.fetch ? '' : ' (not fetched here yet; it is fetched at approval)'}`
        );
      const local = resolve(cwd, `refs/heads/${base}`),
        remote = resolve(cwd, startRef);
      if (local && remote) {
        const n = Number(value(git(cwd, ['rev-list', '--count', `${startRef}..refs/heads/${base}`])) ?? 0);
        if (n > 0)
          warnings.push(
            `local ${base} is ${n} commit${n > 1 ? 's' : ''} ahead of ${dl.remote}/${base}: ${n > 1 ? 'they' : 'it'} will not be in the delivery branch, which starts from ${dl.remote}/${base}`
          );
      }
      const g = ghReady(cwd);
      // v0.12.4 (A): without a working gh nothing can be proven about the requests of the branch, so nothing is pushed.
      if (!g.ok)
        warnings.push(
          `${g.why}: nothing will be pushed and no pull request opened; the director commits on the branch here and stops (gh_unavailable), giving the owner the push command and the compare link, which are then the owner's own act`
        );
    }
  }
  if (dl.mode === 'pr' && remoteOk) {
    // v0.11.0: GitHub refuses a push whose commits expose an email the account keeps private (GH007, seen live on 6 December). The
    // director commits with the repository's own identity, so the owner hears it before approval. The address itself is never printed.
    const email = value(git(cwd, ['config', '--get', 'user.email']));
    if (email && githubRepo(remoteUrl(cwd, dl.remote)) && !/@users\.noreply\.github\.com$/i.test(email))
      warnings.push(NOREPLY_WARNING);
  }
  let on: Stand | undefined;
  const below = o.last && (o.refused ?? []).find(x => resolve(cwd, x.head) && ancestor(cwd, x.head, o.last!.head));
  if (!mine && !problems.length)
    for (const x of o.refused ?? [])
      if (startRef && x.newer && resolve(cwd, x.head) && x !== below && !holds(cwd, startRef, x.head))
        warnings.push(`it does not start from ${x.branch}: ${x.why}. What was committed there stays on that branch`);
  if (below && !mine && !problems.length && !(startRef && holds(cwd, startRef, below.head)))
    problems.push(
      `${o.last!.branch}, the last plan's branch, stands on ${below.branch}, and ${below.why}: only the owner can say where the next plan starts. They name the branch in delivery.base and approve the plan themselves: ./director approve --hash HASH --from-base --owner-said "<their words>"`
    );
  if (o.last && !mine && !problems.length) {
    const s = standing(cwd, o.last, startRef);
    if (s.problem) problems.push(s.problem);
    else if (s.startRef) {
      on = { ...o.last, base };
      if (dl.mode === 'pr')
        warnings.push(
          `it starts from ${o.last.branch}, the last plan's branch, because ${dl.remote}/${base} does not hold that work yet: its pull request stands on that branch and says so. Nothing waits for a merge: not the review, the push, the request or the next plan`
        );
      startRef = s.startRef;
      base = o.last.branch;
    }
  }
  if (base && base === branch)
    problems.push(
      `the delivery branch "${branch}" is the base branch: the director never commits on the base; name another branch`
    );
  if (!mine && resolve(cwd, `refs/heads/${branch}`))
    problems.push(`branch "${branch}" already exists here and was not created by this plan`);
  if (!mine && dl.mode === 'pr' && remoteOk && o.fetch) {
    const l = git(cwd, ['ls-remote', '--heads', dl.remote, `refs/heads/${branch}`], { timeout: 120000 });
    if (!l.ok) problems.push(`git ls-remote ${dl.remote} failed: ${tail(l, 3).join(' / ')}`);
    else if (l.out.trim())
      problems.push(`branch "${branch}" already exists on ${dl.remote} and was not created by this plan`);
  }
  return { problems, warnings, branch, base, startRef, ...(on ? { on } : {}) };
}

// ------------------------------------------------------------------------------------------------ v0.16.0: work kept beside the branch
/**
 * Where the work of a task that waits for the owner is kept while the others go on: a commit of its own on a ref of the director's, outside
 * the branches. It is never pushed, and never removed: work that is kept a second time gets another ref.
 */
export const asideRef = (root: string, task: string) =>
  `refs/director/held/${root.slice(0, 12)}/${task.replace(/[^A-Za-z0-9_-]+/g, '-').slice(0, 40)}-${createHash('sha256').update(task).digest('hex').slice(0, 8)}`;
/** What is staged now, as a commit on `ref` (or the next free one) that follows HEAD. HEAD, the branch and the files stay as they are. */
export function keepAside(cwd: string, ref: string, message: string): { commit: string; ref: string } | Run {
  const tree = indexTree(cwd),
    head = headOf(cwd);
  if (!tree || !head) return { ok: false, code: null, out: '', err: 'git write-tree gave nothing' };
  let to = ref;
  for (let n = 2; ; n++) {
    const old = resolve(cwd, to);
    if (!old) break;
    // Stopped between this and the record of it: the same work is there already.
    if (treeOf(cwd, to) === tree && resolve(cwd, `${to}^`) === head) return { commit: old, ref: to };
    to = `${ref}-${n}`;
  }
  const c = git(cwd, ['commit-tree', tree, '-p', head, '-F', '-'], { input: message });
  if (!c.ok) return c;
  const u = git(cwd, ['update-ref', to, c.out.trim(), '']); // '': only while there is no such ref
  return u.ok ? { commit: c.out.trim(), ref: to } : u;
}
const RULES = /(^|\/)\.gitignore$/;
/** Which of these paths the ignore rules of that commit leave out, whatever the `.gitignore` files in the project say now. Null: Git cannot say. */
export function ignoredBy(cwd: string, commit: string, paths: string[]): string[] | null {
  if (!paths.length) return [];
  const all = git(cwd, ['ls-tree', '-r', '-z', '--name-only', commit]),
    dir = git(cwd, ['rev-parse', '--absolute-git-dir']);
  if (!all.ok || !dir.ok) return null;
  const at = mkdtempSync(join(tmpdir(), 'director-rules-'));
  try {
    for (const p of all.out.split('\0').filter(p => RULES.test(p))) {
      const f = git(cwd, ['cat-file', 'blob', `${commit}:${p}`]);
      if (!f.ok) return null;
      mkdirSync(dirname(join(at, p)), { recursive: true });
      writeFileSync(join(at, p), f.out);
    }
    const c = git(
      at,
      [`--git-dir=${dir.out.trim()}`, `--work-tree=${at}`, 'check-ignore', '--no-index', '-z', '--stdin'],
      { input: paths.join('\0') + '\0' }
    );
    return c.ok || c.code === 1 ? c.out.split('\0').filter(Boolean) : null;
  } finally {
    rmSync(at, { recursive: true, force: true });
  }
}
/**
 * Everything Git sees changed, staged, but not what is nobody's work: a new `.DS_Store`, and new files that the rules of one of `commits` ignore
 * and that show only because a `.gitignore` is not as it is there. Those stay where they are. Files are only read. Null: Git cannot say.
 */
export function stageWork(cwd: string, commits: string[]): Run | null {
  const add = git(cwd, ['add', '-A']);
  if (!add.ok) return add;
  const fresh = git(cwd, ['diff', '--cached', '--name-only', '--no-renames', '--diff-filter=A', '-z']);
  if (!fresh.ok) return null;
  const names = fresh.out.split('\0').filter(Boolean),
    out = new Set(names.filter(p => /(^|\/)\.DS_Store$/.test(p)));
  if (
    names.length &&
    (treeDiff(cwd, 'HEAD', commits.at(-1)!)?.some(p => RULES.test(p)) || stagedPaths(cwd)?.some(p => RULES.test(p)))
  )
    for (const c of commits) {
      const ign = ignoredBy(cwd, c, names);
      if (!ign) return null;
      for (const p of ign) out.add(p);
    }
  return out.size
    ? git(cwd, ['reset', '--quiet', '--pathspec-from-file=-', '--pathspec-file-nul'], {
        input: [...out].map(p => `:(literal)${p}\0`).join('')
      })
    : add;
}
/** The paths, of what is staged now, that are neither as in `a` nor as in `b`: somebody else's. Null when Git cannot say. */
export function strangers(cwd: string, a: string, b: string): string[] | null {
  const now = indexTree(cwd),
    x = now && treeDiff(cwd, now, `${a}^{tree}`),
    y = now && treeDiff(cwd, now, `${b}^{tree}`);
  return x && y ? x.filter(p => y.includes(p)) : null;
}
/**
 * What stands where that tree has a file and is not staged: Git's own look passes over what is ignored, and would write over it. Null: Git
 * cannot say.
 */
export function inTheWay(cwd: string, to: string): string[] | null {
  const now = git(cwd, ['ls-files', '-z', '--cached']),
    next = git(cwd, ['ls-tree', '-r', '-z', '--name-only', to]);
  if (!now.ok || !next.ok) return null;
  // On a disk that takes README and Readme for one name, a file renamed so is not in its own way.
  const fold = value(git(cwd, ['config', '--get', 'core.ignorecase'])) === 'true',
    key = (p: string) => (fold ? p.toLowerCase() : p),
    names = new Set(now.out.split('\0').filter(Boolean).map(key)),
    has = { has: (p: string) => names.has(key(p)) },
    out = new Set<string>(),
    kind = (p: string) => {
      try {
        return lstatSync(join(cwd, p)).isDirectory() ? 'folder' : 'file';
      } catch {
        return null;
      }
    },
    inside = (p: string) => {
      for (const e of readdirSync(join(cwd, p), { withFileTypes: true }))
        if (e.isDirectory()) inside(`${p}/${e.name}`);
        else if (!has.has(`${p}/${e.name}`)) out.add(`${p}/${e.name}`);
    };
  for (const p of next.out.split('\0').filter(p => p && !has.has(p))) {
    const parts = p.split('/'),
      above = parts.slice(1).map((_, i) => parts.slice(0, i + 1).join('/')),
      file = above.find(d => kind(d) === 'file');
    if (file) {
      if (!has.has(file)) out.add(file);
    } else if (kind(p) === 'folder') inside(p);
    else if (kind(p)) out.add(p);
  }
  return [...out];
}
/**
 * From what is staged to the files as `to` has them. Nothing at all moves when a file is not as it is staged, or when one that is not staged,
 * ignored or not, is in the way: what somebody wrote meanwhile is never written over. HEAD does not move.
 */
export function moveTo(cwd: string, to: string, from?: string): Run {
  const way = inTheWay(cwd, to);
  if (!way || way.length)
    return {
      ok: false,
      code: null,
      out: '',
      err: way ? `in the way: ${way.slice(0, 20).join(', ')}` : 'git ls-files gave nothing'
    };
  // A file that was only touched is as it was: `read-tree` goes by the times on record. (Not ok when one did change; the move then says so.)
  const env = noChangeTime();
  git(cwd, ['update-index', '-q', '--refresh'], { env });
  return git(cwd, ['read-tree', '-m', '-u', '--no-recurse-submodules', ...(from ? [from] : []), to], { env });
}
/** The files as HEAD has them. Called only for work that is staged and that a commit already keeps. */
export const backToHead = (cwd: string): Run => moveTo(cwd, 'HEAD');
/** The tree of HEAD with that commit's change on top: a merge that touches no file. Null when it does not fit. */
export function onTop(cwd: string, commit: string): string | null {
  const m = git(cwd, ['merge-tree', '--write-tree', '--no-messages', 'HEAD', commit]);
  return m.ok ? m.out.split('\n')[0].trim() || null : null;
}
/** That tree in the files, on a project that is as HEAD has it, and nothing staged. Not ok: nothing was moved. */
export function putBackWork(cwd: string, tree: string): Run {
  const r = moveTo(cwd, tree, 'HEAD');
  return r.ok ? git(cwd, ['reset', '--quiet']) : r;
}
const there = (p: string) => {
  try {
    lstatSync(p);
    return true;
  } catch {
    return false;
  }
};
/** Untracked things Git shows that the rules of that commit ignore: what the work built under an ignore rule of its own. Whole folders where they hold nothing else. Null: Git cannot say. */
export function builtBy(cwd: string, commit: string): string[] | null {
  const seen = git(cwd, ['--no-optional-locks', 'status', '--porcelain', '-z', '--untracked-files=normal']),
    left = changes(cwd)
      .filter(c => !c.tracked)
      .map(c => c.path),
    ign = left.length ? ignoredBy(cwd, commit, left) : [];
  if (!seen.ok || !ign) return null;
  const mine = new Set(ign);
  return seen.out
    .split('\0')
    .filter(x => x.startsWith('?? '))
    .map(x => x.slice(3))
    .flatMap(p => {
      const inside = p.endsWith('/') ? left.filter(f => f.startsWith(p)) : [p];
      return inside.length && inside.every(f => mine.has(f)) ? [p.replace(/\/$/, '')] : inside.filter(f => mine.has(f));
    });
}
/** Where that is kept while its task waits: in the Git directory, which is no part of the project. One folder for each kept commit. */
export function builtDir(cwd: string, ref: string, commit: string): string | null {
  const p = value(
    git(cwd, ['rev-parse', '--git-path', `director-held/${ref.split('/').at(-1)}/${commit.slice(0, 12)}`])
  );
  return p ? (isAbsolute(p) ? p : join(cwd, p)) : null;
}
/** Which of these cannot go from one folder to the other because something is there already. */
export const taken = (from: string, to: string, paths: string[]) =>
  paths.filter(p => there(join(from, p)) && there(join(to, p)));
/** Does that tree have this path, as a file or a folder? */
export const holdsPath = (cwd: string, tree: string, p: string) => git(cwd, ['cat-file', '-e', `${tree}:${p}`]).ok;
/**
 * Each of them renamed from one folder to the other: whole, never copied, never over something, never removed. One that is not in the first any
 * more went before a stop. What could not go, with why.
 */
export function moveBuilt(from: string, to: string, paths: string[]): string[] {
  const left: string[] = [];
  for (const p of paths) {
    if (!there(join(from, p))) continue;
    if (there(join(to, p))) {
      left.push(`${p} (something is there already)`);
      continue;
    }
    try {
      mkdirSync(dirname(join(to, p)), { recursive: true });
      renameSync(join(from, p), join(to, p));
    } catch (e: any) {
      left.push(`${p} (${e.code ?? 'failed'})`);
    }
  }
  return left;
}
/** Of these paths, the ones that are there and that Git ignores, each with the rule that says so. A tracked file is not ignored. */
export function ignoredHere(cwd: string, paths: string[], gone = false): { path: string; rule: string }[] {
  const ask = (list: string[]): { path: string; rule: string }[] => {
    if (!list.length) return [];
    const c = git(cwd, ['check-ignore', '-v', '-z', '--stdin'], { input: list.join('\0') + '\0' });
    if (!c.ok && c.code !== 1) return list.length > 1 ? list.flatMap(p => ask([p])) : []; // one it cannot answer about hides no other
    const f = c.out.split('\0'),
      out: { path: string; rule: string }[] = [];
    for (let i = 0; i + 3 < f.length; i += 4)
      if (!f[i + 2].startsWith('!')) out.push({ path: f[i + 3], rule: `${f[i]}:${f[i + 1]} ${f[i + 2]}` });
    return out;
  };
  return ask([
    ...new Set(paths.filter(p => p && !isAbsolute(p) && !p.split('/').includes('..') && (gone || there(join(cwd, p)))))
  ]);
}
/** Folders and files that hold what can be fetched or made again and that no check is about: dependencies, caches, logs. */
const AGAIN =
  /(^|\/)(node_modules|bower_components|\.?venv|\.cache|\.pytest_cache|\.mypy_cache|\.ruff_cache|__pycache__|\.tox|\.gradle|\.next|\.nuxt|\.turbo|\.parcel-cache|\.svelte-kit|\.vite|\.idea|\.vscode|coverage|\.eslintcache|\.DS_Store|[^/]*\.(log|tsbuildinfo|swp|pyc))(\/|$)/;
export const again = (p: string) => AGAIN.test(p);
/** What Git ignores in the project now, whole folders as one, without those. */
export function ignoredNow(cwd: string): string[] {
  const r = git(cwd, ['ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']);
  return r.out
    .split('\0')
    .filter(p => p && !again(p))
    .map(p => p.replace(/\/$/, ''));
}
/** Is there a file under it that was last written in one of these spans of time? Looks at no more than 5,000 files. */
export function writtenIn(cwd: string, path: string, spans: { from: number; to: number }[]): boolean {
  let room = 5000;
  const look = (p: string): boolean => {
    let st;
    try {
      st = lstatSync(p);
    } catch {
      return false;
    }
    if (!st.isDirectory()) return room-- > 0 && spans.some(s => st.mtimeMs >= s.from && st.mtimeMs <= s.to);
    return readdirSync(p).some(n => room > 0 && !again(n) && look(join(p, n)));
  };
  return look(join(cwd, path));
}
/** Lines that a build of 0.16.0 before its release wrote in this repository's own ignore list, taken out again; the paths they hid. */
export function unhide(cwd: string, lines: string[]): string[] {
  const f = value(git(cwd, ['rev-parse', '--git-path', 'info/exclude'])),
    file = f ? (isAbsolute(f) ? f : join(cwd, f)) : null;
  if (file && existsSync(file)) {
    const all = readFileSync(file, 'utf8').split('\n');
    for (const l of lines) {
      const at = all.lastIndexOf(l);
      if (at >= 0) all.splice(at, 1);
    }
    writeFileSync(file, all.join('\n'));
  }
  return lines.map(l => l.replace(/^\//, '').replace(/\/$/, '').replace(/\\(.)/g, '$1'));
}

// ------------------------------------------------------------------------------------------------ writes
/** The one branch of the plan. `--no-track`: the base is never set as its upstream. Nothing else is switched, ever. */
export function createBranch(cwd: string, branch: string, startCommit: string): Run {
  return git(cwd, ['switch', '--no-track', '-c', branch, startCommit]);
}
export function commitMessage(o: {
  taskId: string;
  goal: string;
  checks: number;
  review: string;
  plan: string;
  /** v0.15.0: the decision by which the owner's mandate, and not the owner, approved this task. */
  mandate?: string;
}): string {
  const goal = String(o.goal).trim(),
    first = goal.split('\n')[0].trim();
  let subject = `${o.taskId}: ${first}`;
  if (subject.length > 72) subject = subject.slice(0, 71).trimEnd() + '…';
  const whole = subject !== `${o.taskId}: ${goal}`;
  return [
    subject,
    '',
    ...(whole ? [goal, ''] : []),
    `Checks: ${o.checks} machine checks passed`,
    `Review: ${o.review}`,
    '',
    `Director-Plan: ${o.plan.slice(0, 12)}`,
    `Director-Task: ${o.taskId}`,
    ...(o.mandate ? [`Director-Mandate: ${o.mandate}`] : []),
    ''
  ].join('\n');
}
export function commit(cwd: string, message: string): Run {
  return git(cwd, ['commit', '--quiet', '--cleanup=whitespace', '-F', '-'], { input: message });
}
export function push(cwd: string, remote: string, branch: string): Run {
  return git(cwd, ['push', '--quiet', '-u', remote, `refs/heads/${branch}:refs/heads/${branch}`], { timeout: 120000 });
}

/** owner/name of a github.com remote URL (https, ssh, scp form), else null. */
export function githubRepo(url: string | null | undefined): string | null {
  const m =
    /^(?:https?:\/\/(?:[^@/]+@)?github\.com\/|ssh:\/\/git@github\.com(?::\d+)?\/|git@github\.com:)([\w.-]+)\/([\w.-]+?)(?:\.git)?\/?$/.exec(
      String(url ?? '').trim()
    );
  return m ? `${m[1]}/${m[2]}` : null;
}
/**
 * v0.12.5 (A3): which GitHub repository a URL names, as one identity: owner and name in lower case (GitHub resolves both without regard to
 * case), whatever the spelling (https, ssh://, scp form, with or without .git). Null for anything that is not a github.com repository.
 */
export function repoOf(url: string | null | undefined): string | null {
  const r = githubRepo(url);
  return r ? r.toLowerCase() : null;
}
// v0.12.5 (B4): a branch name is one path of the compare link: each part encoded (`#`, `%`, spaces, `?`), the slashes kept.
const seg = (s: string) => s.split('/').map(encodeURIComponent).join('/');
export function compareUrl(url: string | null | undefined, base: string, branch: string): string | null {
  const repo = githubRepo(url);
  return repo ? `https://github.com/${repo}/compare/${seg(base)}...${seg(branch)}?expand=1` : null;
}
/** v0.12.5 (B4): one word for a POSIX shell, whatever it holds (a path with spaces, a quote): single-quoted, a quote inside written '\''. */
export const shq = (s: string) => (/^[\w@%+=:,./-]+$/.test(s) ? s : `'${s.replace(/'/g, `'\\''`)}'`);
export const NOREPLY_WARNING =
  "the commits the director makes carry this repository's Git email (user.email), which is not GitHub's no-reply address (…@users.noreply.github.com). If the GitHub account blocks pushes that expose a private email, GitHub refuses the push (its refusal names GH007). The owner sets the repository's email (git config user.email) before approving";
export const GH007_REMEDY =
  "GH007: GitHub refused the push because a commit carries an email the account keeps private. The owner sets this repository's email to the GitHub no-reply address (git config user.email …@users.noreply.github.com) for the commits to come, or allows the email in the account's email settings; commits already made keep their address, and the director never rewrites them. Then: ./director deliver";
/** The remote's URL as configured (not rewritten by url.*.insteadOf). */
export const remoteUrl = (cwd: string, remote: string) => value(git(cwd, ['config', '--get', `remote.${remote}.url`]));
/**
 * v0.12.5 (A3): where `git push REMOTE` sends, as Git itself resolves it (`remote.NAME.pushurl`, else the URL, each rewritten by
 * url.*.pushInsteadOf and url.*.insteadOf): every destination, one per line. A failure is a failure.
 */
export function pushDestinations(cwd: string, remote: string): GhRead<string[]> {
  const r = git(cwd, ['remote', 'get-url', '--push', '--all', remote]);
  return r.ok
    ? {
        ok: true,
        value: r.out
          .split('\n')
          .map(l => l.trim())
          .filter(Boolean)
      }
    : { ok: false, why: tail(r, 3) };
}

/** gh with the body in a file outside the project, removed afterwards. */
function withBody<T>(body: string, fn: (file: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'director-pr-')),
    file = join(dir, 'body.md');
  try {
    writeFileSync(file, body);
    return fn(file);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}
/**
 * v0.12.4 (A): what gh said of one pull request, as read in this step. `missing` names the fields gh did not give (or gave in a shape that
 * is not theirs): a request with a missing field proves nothing. 0.12.3 judged a request by `gh pr view BRANCH`, which a real gh answers
 * with exit 1 both when no request exists and when it fails, and took that failure for "none".
 */
export type PrSeen = {
  url: string;
  state: string | null;
  base: string | null;
  headName: string | null;
  head: string | null;
  cross: boolean | null;
  missing: string[];
};
const PR_FIELDS = 'url,state,baseRefName,headRefName,headRefOid,isCrossRepository';
function seen(j: any): PrSeen | null {
  if (!j || typeof j !== 'object' || Array.isArray(j)) return null;
  const s = (v: unknown) => (typeof v === 'string' && v ? v : null),
    missing: string[] = [];
  const out: PrSeen = {
    url: s(j.url) ?? '',
    state: s(j.state),
    base: s(j.baseRefName),
    headName: s(j.headRefName),
    head: s(j.headRefOid),
    cross: typeof j.isCrossRepository === 'boolean' ? j.isCrossRepository : null,
    missing
  };
  for (const [k, v] of [
    ['url', out.url || null],
    ['state', out.state],
    ['baseRefName', out.base],
    ['headRefName', out.headName],
    ['headRefOid', out.head],
    ['isCrossRepository', out.cross]
  ] as const)
    if (v === null) missing.push(k);
  return out;
}
export type GhRead<T> = { ok: true; value: T } | { ok: false; why: string[]; missing?: boolean };
/** v0.13.1 (C5): gh is never asked about a repository it would have to choose itself (and its host with it). */
const UNNAMED = { ok: false as const, why: ['the remote names no github.com repository, so gh was not asked'] };
/**
 * v0.12.4 (A): the open pull requests whose head is this branch (`gh pr list --head BRANCH --state open`). Exit 0 with `[]` is "none";
 * any failure, or an answer that is not a list of requests, is a failure and never "none".
 */
export function listOpenPrs(cwd: string, branch: string, repo: string | null): GhRead<PrSeen[]> {
  if (!repo) return UNNAMED;
  const r = gh(cwd, ['pr', 'list', '--head', branch, '--state', 'open', '--json', PR_FIELDS, '--repo', hosted(repo)]);
  if (!r.ok) return { ok: false, why: tail(r, 5), ...(r.missing ? { missing: true } : {}) };
  let j: any;
  try {
    j = JSON.parse(r.out);
  } catch {
    return { ok: false, why: ['gh answered something that is not JSON'] };
  }
  if (!Array.isArray(j)) return { ok: false, why: ['gh answered something that is not a list of pull requests'] };
  const list = j.map(seen);
  if (list.some(p => p === null))
    return { ok: false, why: ['gh answered a list with an entry that is not a pull request'] };
  return { ok: true, value: list as PrSeen[] };
}
/**
 * v0.12.4 (A, the lead's addendum): the branch on the remote, read before a push that no open request proves (the first push, and later work
 * after a merge): its commit, or null when the remote has no such branch. A failure is a failure.
 */
export function remoteTip(cwd: string, remote: string, branch: string): GhRead<string | null> {
  const r = git(cwd, ['ls-remote', '--heads', remote, `refs/heads/${branch}`], { timeout: 120000 });
  if (!r.ok) return { ok: false, why: tail(r, 5) };
  const line = r.out
    .split('\n')
    .map(l => l.trim())
    .find(l => l.endsWith(`\trefs/heads/${branch}`) || l.endsWith(` refs/heads/${branch}`));
  if (r.out.trim() && !line) return { ok: false, why: ['git ls-remote answered something that is not the branch'] };
  const sha = line ? line.split(/\s/)[0] : null;
  if (sha !== null && !/^[0-9a-f]{40,64}$/.test(sha))
    return { ok: false, why: ['git ls-remote answered something that is not a commit'] };
  return { ok: true, value: sha };
}
/** v0.12.4 (A): one request by its address (`gh pr view URL`), read only when the recorded one is not among the open ones of the branch. */
export function viewPr(cwd: string, url: string, repo: string | null): GhRead<PrSeen> {
  if (!repo) return UNNAMED;
  const r = gh(cwd, ['pr', 'view', url, '--json', PR_FIELDS, '--repo', hosted(repo)]);
  if (!r.ok) return { ok: false, why: tail(r, 5), ...(r.missing ? { missing: true } : {}) };
  let j: any;
  try {
    j = JSON.parse(r.out);
  } catch {
    return { ok: false, why: ['gh answered something that is not JSON'] };
  }
  const p = seen(j);
  return p ? { ok: true, value: p } : { ok: false, why: ['gh answered something that is not a pull request'] };
}
/**
 * v0.12.4 (A): what one reading allows. `create`: nothing is on record and no request is open from the branch: push, then open one.
 * `write`: the recorded request is proven: push to its branch, write its description. `adopt`: an open request proven to be the plan's is
 * taken (nothing on record, or the recorded one is closed or merged), then written to. `delivered`: the recorded request was merged into the
 * plan's base and holds every verified commit; nothing to write. `merged`: it was merged into the base, verified work came after, and no
 * request is open from the branch: that work may be pushed, then delivery stops (pr_merged). `stop`: nothing may be written.
 */
export type Judged =
  | { act: 'create' }
  | { act: 'write'; pr: PrSeen }
  | { act: 'adopt'; pr: PrSeen; was: PrSeen | null }
  | { act: 'delivered'; was: PrSeen; foreign: boolean }
  | { act: 'merged'; was: PrSeen }
  | {
      act: 'stop';
      cause: 'pr_base' | 'pr_closed' | 'pr_merged' | 'pr_branch' | 'pr_unverified' | 'push_destination';
      detail: string;
      more?: string[];
      was?: PrSeen | null;
      unread?: true;
    };
export type JudgeIn = {
  branch: string;
  base: string;
  remote: string;
  head: string;
  recorded: string | null;
  list: PrSeen[];
  view: PrSeen | null;
  /** The branch on the remote (git ls-remote), read when the list is empty: absent (null), a commit, or a reading that failed. */
  tip?: GhRead<string | null>;
  /** `sha` is the engine's head or a commit before it on the engine's branch (local objects only: false when not at hand). */
  contains: (sha: string) => boolean;
  /** The engine's head is `sha` or a commit before it (local objects only: false when not at hand). */
  holds: (sha: string) => boolean;
  /** v0.12.5 (A1): the commit the engine last pushed (`push.head` on record), or null when it never pushed (a request it adopted). */
  pushed?: string | null;
  /** v0.12.5 (A1): `pushed` is `sha` or a commit before it (local objects only). */
  after?: (sha: string) => boolean;
  /** v0.12.5 (A3): the repository the requests were read in (`--repo`), and where `git push` sends, read only when a push may follow. */
  repo?: string | null;
  dest?: GhRead<string[]>;
  /** The project folder, for the commands a stop gives the owner (full paths, quoted). */
  cwd?: string;
};
const said = (p: PrSeen) =>
  `${p.url || '(no address)'}: ${[p.state ? p.state.toLowerCase() : 'state not given', p.base ? `base ${p.base}` : 'base not given', p.head ? `head ${p.head.slice(0, 12)}` : 'head not given', p.headName && p.headName !== null ? `from ${p.cross ? "another repository's " : ''}${p.headName}` : ''].filter(Boolean).join(', ')}`;
/**
 * v0.12.4 (A): the one place that decides whether the engine may write to GitHub. Pure: it reads only what this step read. Every case it
 * cannot prove is a stop that names what was read; there is no case in which it guesses.
 */
export function judge(o: JudgeIn): Judged {
  // v0.12.5: a stop's sentence, and the owner's command as a line of its own (a stop's line is cut at 400 characters; a command must be whole).
  const stop = (
    cause: Extract<Judged, { act: 'stop' }>['cause'],
    said: string | string[],
    was: PrSeen | null = null
  ): Judged => {
    const [detail, ...more] = typeof said === 'string' ? [said] : said;
    return { act: 'stop', cause, detail, ...(more.length ? { more } : {}), was };
  };
  // A field missing proves nothing. The head is asked for only where it is used (after the base, so a request to another base says so).
  const lacks = (p: PrSeen, head = false) => p.missing.some(f => head || f !== 'headRefOid');
  const gap =
    o.list.find(p => lacks(p)) ?? (o.view && lacks(o.view) && !o.list.some(p => p.url === o.recorded) ? o.view : null);
  if (gap) return stop('pr_unverified', prUnverifiedProblem(o.branch, o.base, gap), o.view);
  const foreign = o.list.filter(p => p.headName !== o.branch || p.cross !== false || p.state !== 'OPEN');
  if (foreign.length) return stop('pr_branch', prForeignProblem(o.branch, foreign.map(said)), o.view);
  if (o.list.length > 1) return stop('pr_branch', prSeveralProblem(o.branch, o.base, o.list.map(said)), o.view);
  const one = o.list[0] ?? null;
  // The proof for an open request: the plan's base, and a head the engine's own branch contains (nobody else's commit is on the branch).
  // v0.12.5 (A1): and not before the commit the engine last pushed: that commit, or a later one of its branch (a push whose record a stop
  // lost is such a case). A head before it means someone moved the branch back: the engine does not push again over that. 0.12.4 accepted
  // any commit the engine's branch contains, so a branch moved back to T1 after T2 was pushed was "pushed", owing nothing.
  const back = (sha: string) => !!o.pushed && sha !== o.pushed && !(o.after ?? (() => false))(sha);
  const unproven = (p: PrSeen, was: PrSeen | null): Judged | null =>
    p.base !== o.base
      ? stop('pr_base', prBaseProblem(o.branch, o.base, { url: p.url, base: p.base }), was)
      : lacks(p, true)
        ? stop('pr_unverified', prUnverifiedProblem(o.branch, o.base, p), was)
        : !o.contains(p.head!)
          ? stop('pr_branch', prHeadProblem(o.branch, o.remote, o.head, p, o.cwd), was)
          : back(p.head!)
            ? stop('pr_branch', prMovedBackProblem(o.branch, o.remote, p.head!, o.pushed!, p.url, o.cwd), was)
            : null;
  // A push that no open request proves (the first one, and later work after a merge) needs the branch on the remote to be absent or at a
  // commit the engine's branch contains: an empty list proves no request receives it, not that the branch is the engine's to use.
  // (Not read only where nothing is pushed in this step: deliver with a task still open.) v0.12.5 (A1): and, when it is there, not before
  // the last push. (Absent stays allowed: GitHub may delete a merged request's branch by itself.) v0.12.5 (A4): a reading that failed is
  // marked, so a stop proven earlier is not replaced by it.
  const tipUnproven = (): Judged | null =>
    o.tip === undefined
      ? null
      : !o.tip.ok
        ? ({ ...stop('pr_branch', prTipProblem(o.branch, o.remote, null, o.tip.why)), unread: true } as Judged)
        : o.tip.value !== null && !o.contains(o.tip.value)
          ? stop('pr_branch', prTipProblem(o.branch, o.remote, o.tip.value, []))
          : o.tip.value !== null && back(o.tip.value)
            ? stop('pr_branch', prMovedBackProblem(o.branch, o.remote, o.tip.value, o.pushed!, null, o.cwd))
            : null;
  // v0.12.5 (A3): a push goes where Git resolves the remote's push URL: exactly one destination, the GitHub repository the requests were
  // read in. Read (dest) only when a push may follow in this step; then it decides before any push.
  const destUnproven = (): Judged | null => {
    if (o.dest === undefined) return null;
    const why = destinationProblem(o.dest, o.repo ?? null);
    return why ? stop('push_destination', pushDestinationProblem(o.branch, o.remote, why, o.cwd)) : null;
  };
  if (!o.recorded)
    return one
      ? (unproven(one, null) ?? destUnproven() ?? { act: 'adopt', pr: one, was: null })
      : (tipUnproven() ?? destUnproven() ?? { act: 'create' });
  if (one && one.url === o.recorded) return unproven(one, null) ?? destUnproven() ?? { act: 'write', pr: one };
  const v = o.view;
  if (!v)
    return stop(
      'pr_unverified',
      `the pull request on record, ${o.recorded}, was not read; the director writes nothing`
    );
  // The recorded request is not among the open ones of the branch: it was closed or merged (an open one there has another head).
  const instead = (was: PrSeen): Judged | null =>
    one ? (unproven(one, was) ?? destUnproven() ?? { act: 'adopt', pr: one, was }) : null;
  if (v.state === 'OPEN') return stop('pr_unverified', prOtherProblem(o.branch, said(v)), v);
  if (v.state === 'CLOSED') return instead(v) ?? stop('pr_closed', prClosedProblem(o.branch, o.base, o.recorded), v);
  if (v.state !== 'MERGED')
    return stop(
      'pr_unverified',
      `gh gave the pull request on record the state ${String(v.state).slice(0, 40)}, which the director does not know: ${said(v)}. It writes nothing. The owner checks it on GitHub; then ./director deliver`,
      v
    );
  if (v.base !== o.base) return instead(v) ?? stop('pr_base', prMergedElsewhereProblem(o.branch, o.base, v), v);
  // Merged where approved. Delivered only when it holds every verified commit: its head is the engine's, or contains it (squash merges make
  // ancestry in the base no test; the request's own head is the test).
  if (lacks(v, true)) return stop('pr_unverified', prUnverifiedProblem(o.branch, o.base, v), v);
  if (v.head === o.head || o.holds(v.head!)) return { act: 'delivered', was: v, foreign: v.head !== o.head };
  if (o.contains(v.head!)) return instead(v) ?? tipUnproven() ?? destUnproven() ?? { act: 'merged', was: v };
  return stop('pr_branch', prMergedHeadProblem(o.branch, o.remote, o.head, v), v);
}
/** v0.12.5 (A3): why the push destinations read do not prove the repository the requests were read in, or null when they do. */
export function destinationProblem(dest: GhRead<string[]>, repo: string | null): string | null {
  if (!dest.ok)
    return `git remote get-url --push --all could not read where a push goes (${dest.why.join(' / ').slice(0, 200)})`;
  if (dest.value.length !== 1)
    return dest.value.length
      ? `a push goes to ${dest.value.length} places (${dest.value.join(', ')}), not to one repository`
      : 'a push goes nowhere Git names';
  const to = repoOf(dest.value[0]);
  if (!to) return `a push goes to ${dest.value[0]}, which is not a GitHub repository`;
  if (!repo)
    return `a push goes to ${to}, and the pull requests were not read in a named GitHub repository (the remote's URL is not one)`;
  return to === repo.toLowerCase()
    ? null
    : `a push goes to ${dest.value[0]} (${to}), another repository than ${repo}, where the pull requests were read`;
}
/** v0.12.2: why an open request of the plan's branch is not the plan's: it targets another base. Names both branches, the request and the exits. */
export function prBaseProblem(branch: string, planBase: string, found: { url: string; base: string | null }): string {
  return `a pull request from ${branch} is open and targets ${found.base}, while the approved plan delivers to ${planBase}: ${found.url}. The director neither adopts it, nor writes to it, nor pushes to its branch, nor opens another. The owner closes that pull request or changes its base back to ${planBase}, or approves a plan whose delivery base is ${found.base}; then ./director deliver`;
}
/** v0.12.4 (A): the sentences of the other stops, each with what gh said and the exits. */
export function prMergedElsewhereProblem(branch: string, planBase: string, v: PrSeen): string {
  return `the pull request on record was merged into ${v.base}, not into ${planBase} where the approved plan delivers (gh says now: ${said(v)}), so the director cannot call the work delivered. It pushes nothing more to ${branch} and opens no request by itself. The owner opens a pull request from ${branch} to ${planBase} (the next ./director deliver adopts it), or approves a plan whose delivery base is ${v.base}; then ./director deliver`;
}
export function prUnverifiedProblem(branch: string, planBase: string, found: PrSeen): string {
  const what = found.missing.map(f => (f === 'baseRefName' ? 'the branch it targets (baseRefName)' : f)).join(', ');
  return `the pull request ${found.url || '(no address given)'} from ${branch} was read, and this gh does not report ${what}, so the director cannot tell that it is the request approved for ${planBase}. It neither adopts it nor writes to it, and pushes nothing. The owner installs a current gh (one whose gh pr list and gh pr view give ${found.missing.join(', ')}); then ./director deliver`;
}
export function prOtherProblem(branch: string, what: string): string {
  return `the pull request on record is open but gh does not list it among the open pull requests from ${branch} (gh says now: ${what}). The director does not write to it and pushes nothing. The owner checks the record against GitHub; then ./director deliver`;
}
export function prClosedProblem(branch: string, planBase: string, url: string): string {
  return `the pull request ${url} was closed, and no open pull request from ${branch} to ${planBase} exists. The director does not write to a closed request and does not open a new one over it. The owner reopens it, or opens one from ${branch} to ${planBase} (the next ./director deliver adopts it); then ./director deliver`;
}
export function prMergedProblem(branch: string, planBase: string, url: string): string {
  return `the pull request ${url} was merged, and ${branch} holds later verified work that it lacks; that work is committed on ${branch} and pushed to it (gh listed no open pull request from ${branch} that would receive it). The director does not write to a merged request and does not open a second one by itself. The owner opens a pull request from ${branch} to ${planBase} (the next ./director deliver adopts it and writes its description); then ./director deliver`;
}
export function prSeveralProblem(branch: string, planBase: string, list: string[]): string {
  return `more than one pull request from ${branch} is open (gh says now: ${list.join('; ')}), so the director cannot tell which is the plan's. It writes to none, pushes nothing and opens none. The owner closes all but one, from ${branch} to ${planBase}; then ./director deliver`;
}
export function prForeignProblem(branch: string, list: string[]): string {
  return `gh lists an open pull request for the branch name ${branch} that is not from this repository's ${branch} (gh says now: ${list.join('; ')}), so the director cannot prove which request a push to ${branch} would write into. It writes nothing and pushes nothing. The owner closes that request or renames the plan's branch in a new plan; then ./director deliver`;
}
// v0.12.5 (B4): a command given to the owner is pasteable as it stands: the project's full path and every word quoted for a shell.
const putBack = (cwd: string | undefined, remote: string, branch: string, from: string, to: string) =>
  `git ${cwd ? `-C ${shq(cwd)} ` : ''}push ${shq(`--force-with-lease=refs/heads/${branch}:${from}`)} ${shq(remote)} ${shq(`${to}:refs/heads/${branch}`)}`;
export function prHeadProblem(branch: string, remote: string, head: string, p: PrSeen, cwd?: string): string[] {
  return [
    `${branch} on GitHub is at ${p.head!.slice(0, 12)} (the pull request ${p.url} shows it), a commit the director's branch does not contain or does not have here: someone else pushed to it. The director writes nothing to the request and pushes nothing over that commit. The owner puts ${branch} on ${remote} back to the director's commit as their own act (the line below), or abandons the plan; then ./director deliver`,
    `put the branch back: ${putBack(cwd, remote, branch, p.head!, head)}`
  ];
}
/** v0.12.5 (A1): the branch is at a commit before the one the director last pushed: someone moved it back. Names both commits. */
export function prMovedBackProblem(
  branch: string,
  remote: string,
  read: string,
  pushed: string,
  url: string | null,
  cwd?: string
): string[] {
  return [
    `${branch} on GitHub is at ${read.slice(0, 12)}${url ? ` (the pull request ${url} shows it)` : ''}, a commit before ${pushed.slice(0, 12)}, the one the director last pushed: the branch was moved back. The director does not push again over a branch someone moved back, writes nothing to the request, and does not count ${pushed.slice(0, 12)} as pushed. If that was not meant, the owner puts ${branch} back to ${pushed.slice(0, 12)} as their own act (the line below), or abandons the plan; then ./director deliver, which reads again`,
    `put the branch back: ${putBack(cwd, remote, branch, read, pushed)}`
  ];
}
/** v0.12.5 (A3): a push would not go (only) to the repository the requests were read in. */
export function pushDestinationProblem(branch: string, remote: string, why: string, cwd?: string): string[] {
  return [
    `${why.slice(0, 200)}: the director cannot prove that a push of ${branch} lands in the repository whose pull requests it read, so it pushes nothing and writes nothing. The owner makes ${remote} push to that one repository (remote.${remote}.pushurl and url.*.pushInsteadOf decide it; the line below shows where it goes now), or approves a plan that names another remote; then ./director deliver`,
    `where a push goes: ${cwd ? `git -C ${shq(cwd)} ` : 'git '}remote get-url --push --all ${shq(remote)}`
  ];
}
export function prTipProblem(branch: string, remote: string, tip: string | null, why: string[]): string {
  return tip
    ? `${branch} on ${remote} is at ${tip.slice(0, 12)}, a commit the director's branch does not contain or does not have here, and no open pull request comes from it: the director cannot prove the branch is its own to push to. It pushes nothing and opens nothing. The owner removes ${branch} from ${remote} or puts it back to a commit the director made, as their own act, or abandons the plan; then ./director deliver`
    : `git ls-remote ${remote} could not read ${branch} on the remote (${why.join(' / ').slice(0, 300)}), so the director cannot prove the branch is absent or its own: it pushes nothing and opens nothing. Once the remote can be read: ./director deliver`;
}
export function prMergedHeadProblem(branch: string, remote: string, head: string, v: PrSeen): string {
  return `the pull request ${v.url} was merged into ${v.base} at ${v.head!.slice(0, 12)}, a commit the director does not have here or whose history does not match its branch (at ${head.slice(0, 12)}), so it cannot tell whether every verified commit was merged and does not call the work delivered. It writes nothing. The owner fetches it (git fetch ${remote}) so that the director can see it, or checks it on GitHub; then ./director deliver`;
}
/** v0.12.4 (A): without a working gh nothing can be proven, so nothing is pushed: the owner gets the two commands, which are then their own act. */
// v0.12.5 (B4): the push command is quoted for a shell (a project path with spaces is one word), and the link encodes the branch name.
export function ghUnavailableProblem(
  why: string,
  cwd: string,
  remote: string,
  branch: string,
  compare: string | null
): string[] {
  return [
    `${why.slice(0, 120)}: the director cannot read GitHub, so it cannot prove that a push of ${branch} writes into no pull request but the plan's; it pushed nothing and opened nothing. The work is committed on ${branch} here. The owner can push it and open the request as their own act (the two lines below), or install and sign in gh; then ./director deliver`,
    `push: git -C ${shq(cwd)} push -u ${shq(remote)} ${shq(`refs/heads/${branch}:refs/heads/${branch}`)}`,
    `open the pull request: ${compare ?? "on the remote's page, from " + branch}`
  ];
}
export function createPr(
  cwd: string,
  o: { base: string; branch: string; title: string; body: string; draft: boolean; repo: string | null }
): Run {
  const repo = o.repo;
  if (!repo) return { ok: false, code: null, out: '', err: UNNAMED.why[0] };
  return withBody(o.body, file =>
    gh(cwd, [
      'pr',
      'create',
      '--base',
      o.base,
      '--head',
      o.branch,
      '--title',
      o.title,
      '--body-file',
      file,
      ...(o.draft ? ['--draft'] : []),
      '--repo',
      hosted(repo)
    ])
  );
}
export function editPr(cwd: string, url: string, body: string, repo: string | null): Run {
  if (!repo) return { ok: false, code: null, out: '', err: UNNAMED.why[0] };
  return withBody(body, file => gh(cwd, ['pr', 'edit', url, '--body-file', file, '--repo', hosted(repo)]));
}
export const prUrl = (r: Run) =>
  r.out
    .split('\n')
    .map(l => l.trim())
    .filter(l => /^https?:\/\//.test(l))
    .pop() ?? null;
