// v0.10.1: what tests/delivery-crash.test.ts (and its child runner, tests/delivery-crash-child.ts) need to drive delivery on real
// repositories. Git's global and system configuration are kept out (GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM): each repository has its own
// identity, set locally. One template repository (a bare `origin` and its clone) is made once per process and copied for every run:
// copying a dozen files is far cheaper than the eight git processes that make it.
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  chmodSync,
  cpSync,
  existsSync,
  readdirSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { Director } from '../src/director.ts';
import { RemoteBoundary, promptContract } from './helpers.ts';
import * as G from '../src/delivery.ts';

// A child process (tests/delivery-crash-child.ts) inherits the parent's folder and environment through LAB_SCRATCH and makes nothing.
const inherited = process.env.LAB_SCRATCH;
export const scratch = inherited ?? realpathSync(mkdtempSync(join(tmpdir(), 'pd-lab-')));
if (!inherited) {
  writeFileSync(join(scratch, 'gitconfig'), '');
  process.env.LAB_SCRATCH = scratch;
}
process.env.GIT_CONFIG_GLOBAL = join(scratch, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
// v0.12.5: configuration given in the environment (GIT_CONFIG_COUNT, GIT_CONFIG_KEY_n, GIT_CONFIG_VALUE_n) is the machine's too, and kept
// out: a machine that rewrites git@github.com: to https would send the lab's pushes to the network.
for (const k of Object.keys(process.env))
  if (/^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS)$/.test(k)) delete process.env[k];

/**
 * v0.12.5 (A3): the lab's repositories have a GitHub identity. The project's remote is git@github.com:acme/demo.git, a GitHub repository
 * as the engine reads it; Git reaches it over ssh, and the lab's ssh ($GIT_SSH_COMMAND, the "simple" variant: host, then the command) maps
 * github.com:acme/demo (any spelling Git sends: with or without a leading slash or .git, any case) to the run's bare repository
 * ($LAB_GH_DIR/../origin.git), another repository OWNER/NAME to $LAB_GH_DIR/../repos/OWNER/NAME.git when a test made it, and a repository
 * on another host to $LAB_GH_DIR/../hosts/HOST/OWNER/NAME.git when a test made it; anything else is "Repository not found". So
 * `git remote get-url --push --all` is real Git with real configuration (pushurl, pushInsteadOf), and a push really lands where it says.
 * Every connection is logged in $LAB_GH_DIR/ssh-log (verb, host, path); while $LAB_GH_DIR/remote-down exists the connection is refused.
 */
export const sshScript = join(scratch, 'ssh');
if (!inherited)
  writeFileSync(
    sshScript,
    `#!/bin/sh
D="$LAB_GH_DIR"; host="$1"; cmd="$2"; verb=\${cmd%% *}; path=\${cmd#* }
path=$(printf '%s' "$path" | sed "s/^'//; s/'\\$//; s#^/##; s#\\.git\\$##" | tr 'A-Z' 'a-z'); h=\${host#*@}
mkdir -p "$D"; printf '%s %s %s\\n' "$verb" "$h" "$path" >> "$D/ssh-log"
[ -f "$D/remote-down" ] && { echo "ssh: connect to host $h port 22: Connection refused" >&2; exit 255; }
if [ "$h" = github.com ] && [ "$path" = acme/demo ]; then bare="$D/../origin.git"; elif [ "$h" = github.com ]; then bare="$D/../repos/$path.git"; else bare="$D/../hosts/$h/$path.git"; fi
[ -d "$bare" ] || { echo "ERROR: Repository not found." >&2; exit 128; }
case "$verb" in git-upload-pack) exec git upload-pack "$bare";; git-receive-pack) exec git receive-pack "$bare";; esac
echo "unknown command $verb" >&2; exit 1
`,
    { mode: 0o755 }
  );
process.env.GIT_SSH_COMMAND = sshScript;
process.env.GIT_SSH_VARIANT = 'simple';
// Second verification by the lead: the lab's remote is spelled as a real one (git@github.com:acme/demo.git), and these tests also run on the
// owner's machine at install. So Git itself is told which transports exist here: a local path and ssh (which is the script above, never the
// real ssh). An https remote that no rule rewrites is refused by Git before any connection ("transport 'https' not allowed").
process.env.GIT_ALLOW_PROTOCOL = 'file:ssh';
/** v0.12.5: the lab's remote, as the project names it. */
export const LAB_REMOTE = 'git@github.com:acme/demo.git';

/**
 * A scripted `gh` with state, in sh (a node script costs ~50 ms per call). It keeps the pull requests themselves on disk, one folder per
 * pull request under $LAB_GH_DIR/prs/<number> (head, base, title, body, state): `pr create` adds one (and refuses a second open one for
 * the same head, as GitHub does), `pr view <branch>` reads them, `pr edit <url>` rewrites the body. Every call is also logged, one line of
 * arguments separated by \x1f. $LAB_GH_DIR is inside each run's folder, so a copied run starts with the pull requests it was copied with.
 * v0.11.3: $LAB_GH_DIR/edit-refusals holds a number: while it is above zero, `pr edit` is refused (the service unavailable) and it counts
 * down by one. Nothing is changed on the far side by a refused edit.
 * v0.12.2: `pr view` gives the request's base as `baseRefName`, from the base it was opened with; while $LAB_GH_DIR/old-gh exists it leaves
 * the field out, as a gh that does not know it would. `plantPr` puts a request on the far side that the director did not open.
 * v0.12.3: `pr view` also reads one request by its URL, in any state (OPEN, CLOSED, MERGED), and gives `headRefOid`: the commit the
 * remote branch has now, or, for a merged request, the one it was merged at. Its base and state can be changed from the far side
 * (`setBase`, `closePr`, `reopenPr`, `mergePr`); while $LAB_GH_DIR/no-head-oid exists the head is left empty (`noHeadOid`). $LAB_GH_DIR/view-refusals holds a number: while it is above zero, a `pr view` by URL fails
 * (the service unavailable) and counts down by one.
 * v0.13.1 (C5): `--repo` is refused unless it names its host (github.com/OWNER/NAME), and `auth status` takes `--hostname github.com`.
 * v0.12.4: `pr list --head BRANCH --state open --json …` lists the open requests of a branch (exit 0 and `[]` when there is none), with the
 * same fields as `pr view`. A reading (a `pr list`, or a `pr view` by URL) fails while $LAB_GH_DIR/view-refusals is above zero, in the way
 * $LAB_GH_DIR/fail-how names: `exit1` (exit 1 and an error text, as a real gh 2.46.0 gives for "no pull requests found"), `503` (a server
 * error, the default), `junk` (exit 0 with an answer that is not JSON), `object` and `entries` (second verification: exit 0 with JSON that is not a list of requests: `{}`, `[1]`). `pr view BRANCH` is kept as the review measured it on gh 2.46.0:
 * exit 1 both when no request exists and on a failure. $LAB_GH_DIR/auth-fail makes `auth status` fail (not signed in). As the lead's
 * addendum measured on gh 2.46.0: `pr list` gives exit 0 and `[]` and a newline when none is open, exit 0 and an array when one is, and on
 * a server error exit 1 with nothing on stdout and `HTTP 503: … (https://…/api/graphql)` on stderr.
 */
export const ghScript = join(scratch, 'gh');
if (!inherited)
  writeFileSync(
    ghScript,
    `#!/bin/sh
D="$LAB_GH_DIR"; mkdir -p "$D/prs"
for a in "$@"; do printf '%s\\037' "$a"; done >> "$D/log"; printf '\\n' >> "$D/log"
body=""; head=""; base=""; title=""; prev=""
for a in "$@"; do case "$prev" in --body-file) body="$a";; --head) head="$a";; --base) base="$a";; --title) title="$a";; esac; prev="$a"; done
open_for() { for p in "$D"/prs/*; do [ -d "$p" ] && [ "$(cat "$p/head")" = "$1" ] && [ "$(cat "$p/state")" = "OPEN" ] && { basename "$p"; return 0; }; done; return 1; }
url() { echo "https://github.com/acme/demo/pull/$1"; }
view() { P="$D/prs/$1"; st=$(cat "$P/state"); hd=$(cat "$P/head")
  if [ -f "$P/merged-at" ]; then oid=$(cat "$P/merged-at"); else oid=$(git --git-dir "$D/../origin.git" rev-parse -q --verify "refs/heads/$hd" 2>/dev/null); fi; [ -f "$D/no-head-oid" ] && oid=""
  cx=false; if [ -f "$P/fork-head" ]; then cx=true; oid=$(cat "$P/fork-head"); fi
  bp=""; [ -f "$D/old-gh" ] || bp=$(printf ',"baseRefName":"%s"' "$(cat "$P/base")")
  printf '{"url":"%s","state":"%s","headRefName":"%s","headRefOid":"%s","isCrossRepository":%s%s}\\n' "$(url "$1")" "$st" "$hd" "$oid" "$cx" "$bp"; }
refused() { [ -f "$D/view-refusals" ] && [ "$(cat "$D/view-refusals")" -gt 0 ] || return 1; echo $(( $(cat "$D/view-refusals") - 1 )) > "$D/view-refusals"
  case "$(cat "$D/fail-how" 2>/dev/null)" in exit1) echo "no pull requests found for branch \\"$1\\"" >&2; exit 1;; junk) echo "<html>Bad gateway</html>"; exit 0;; object) echo "{}"; exit 0;; entries) echo "[1]"; exit 0;; *) echo "HTTP 503: Service Unavailable (https://api.github.com/graphql)" >&2; exit 1;; esac; }
repo=""; prev=""; for a in "$@"; do [ "$prev" = --repo ] && repo="$a"; prev="$a"; done
# v0.13.1 (C5): a repository is named with its host, github.com/OWNER/NAME; one named without it would let gh choose the host: refused.
if [ -n "$repo" ]; then case "$repo" in github.com/*) repo="\${repo#github.com/}";; *) echo "the lab's gh: --repo $repo names no host; name it as github.com/OWNER/NAME" >&2; exit 1;; esac; fi
# v0.12.5 (A3): a reading or a write names its repository (--repo); the lab's GitHub has one, acme/demo (case does not matter, as on GitHub).
if [ -n "$repo" ] && [ "$(printf '%s' "$repo" | tr 'A-Z' 'a-z')" != acme/demo ]; then echo "GraphQL: Could not resolve to a Repository with the name '$repo'. (repository)" >&2; exit 1; fi
case "$1 $2" in
  "auth status") [ -f "$D/auth-fail" ] && { echo "You are not logged into any GitHub hosts. To log in, run: gh auth login" >&2; exit 1; }; echo "github.com: Logged in"; exit 0;;
  "pr list") refused "$head"; out=""; for p in "$D"/prs/*; do [ -d "$p" ] && [ "$(cat "$p/head")" = "$head" ] && [ "$(cat "$p/state")" = "OPEN" ] && out="$out\${out:+,}$(view "$(basename "$p")")"; done; echo "[$out]"; exit 0;;
  "pr view") case "$3" in https://*) refused "$3"
      n="\${3##*/}"; [ -d "$D/prs/$n" ] || { echo "no pull request $3" >&2; exit 1; }; view "$n"; exit 0;; esac
    if [ -f "$D/view-refusals" ] && [ "$(cat "$D/view-refusals")" -gt 0 ]; then echo $(( $(cat "$D/view-refusals") - 1 )) > "$D/view-refusals"; n=""; else n=$(open_for "$3"); fi
    if [ -z "$n" ]; then echo "no pull requests found for branch \\"$3\\"" >&2; exit 1; fi; view "$n"; exit 0;;
  "pr create") if [ -f "$D/create-refusals" ] && [ "$(cat "$D/create-refusals")" -gt 0 ]; then echo $(( $(cat "$D/create-refusals") - 1 )) > "$D/create-refusals"; echo "HTTP 502: Bad Gateway (https://api.github.com/graphql)" >&2; exit 1; fi
    if open_for "$head" > /dev/null; then echo "a pull request for branch \\"$head\\" already exists" >&2; exit 1; fi
    n=$(( $(ls "$D/prs" | wc -l) + 1 )); P="$D/prs/$n"; mkdir "$P"
    printf '%s' "$head" > "$P/head"; printf '%s' "$base" > "$P/base"; printf '%s' "$title" > "$P/title"; cp "$body" "$P/body"; printf 'OPEN' > "$P/state"
    url "$n"; exit 0;;
  "pr edit") if [ -f "$D/edit-refusals" ] && [ "$(cat "$D/edit-refusals")" -gt 0 ]; then echo $(( $(cat "$D/edit-refusals") - 1 )) > "$D/edit-refusals"; echo "HTTP 503: the service is unavailable" >&2; exit 1; fi
    n="\${3##*/}"; P="$D/prs/$n"; [ -d "$P" ] || { echo "no pull request $3" >&2; exit 1; }; cp "$body" "$P/body"; echo "$3"; exit 0;;
esac
exit 2
`,
    { mode: 0o755 }
  );
process.env.DIRECTOR_GH = ghScript;

/** v0.11.3: the next `n` calls of `gh pr edit` in this run are refused (0 lets them through again). */
export function refuseEdits(root: string, n: number) {
  mkdirSync(join(root, 'gh'), { recursive: true });
  writeFileSync(join(root, 'gh', 'edit-refusals'), String(n));
}
/** v0.12.2: an open pull request from `head` to `base` on the far side, opened by someone else (the owner, an earlier run); its number. */
/** Second verification by the lead: request `n` is a fork's (isCrossRepository true), its branch of the same name at `oid` in the fork. */
export function forkPr(root: string, n: number, oid: string) {
  writeFileSync(join(root, 'gh', 'prs', String(n), 'fork-head'), oid);
}
/** Second verification by the lead: the next `n` tries to open a request are refused by GitHub (502); the push before them stands. */
export function refuseCreates(root: string, n: number) {
  mkdirSync(join(root, 'gh'), { recursive: true });
  writeFileSync(join(root, 'gh', 'create-refusals'), String(n));
}
export function plantPr(root: string, head: string, base: string, body = 'opened by hand\n'): number {
  const dir = join(root, 'gh', 'prs');
  mkdirSync(dir, { recursive: true });
  const n = readdirSync(dir).length + 1,
    P = join(dir, String(n));
  mkdirSync(P);
  for (const [f, v] of [
    ['head', head],
    ['base', base],
    ['title', 'by hand'],
    ['body', body],
    ['state', 'OPEN']
  ])
    writeFileSync(join(P, f), v);
  return n;
}
/** v0.12.3: the far side changes a request: its base (the owner retargets it), or its state (closed, reopened, merged at the branch's head now). */
const prFile = (root: string, n: number, f: string, v: string) =>
  writeFileSync(join(root, 'gh', 'prs', String(n), f), v);
export function setBase(root: string, n: number, base: string) {
  prFile(root, n, 'base', base);
}
// A request that stops being open keeps the body it had then (`body-at-close`), so a test can tell that nothing was written to it after.
const keepBody = (root: string, n: number) =>
  prFile(root, n, 'body-at-close', readFileSync(join(root, 'gh', 'prs', String(n), 'body'), 'utf8'));
export function closePr(root: string, n: number) {
  keepBody(root, n);
  prFile(root, n, 'state', 'CLOSED');
}
export function reopenPr(root: string, n: number) {
  rmSync(join(root, 'gh', 'prs', String(n), 'body-at-close'), { force: true });
  prFile(root, n, 'state', 'OPEN');
}
export function mergePr(root: string, n: number) {
  const head = readFileSync(join(root, 'gh', 'prs', String(n), 'head'), 'utf8');
  keepBody(root, n);
  prFile(root, n, 'merged-at', sh(join(root, 'origin.git'), 'rev-parse', `refs/heads/${head}`));
  prFile(root, n, 'state', 'MERGED');
}
/** v0.12.3: from now on `gh pr view` gives an empty `headRefOid` (true), as a gh that does not report it, or gives it again (false). */
export function noHeadOid(root: string, on: boolean) {
  mkdirSync(join(root, 'gh'), { recursive: true });
  const f = join(root, 'gh', 'no-head-oid');
  if (on) writeFileSync(f, '');
  else rmSync(f, { force: true });
}
/**
 * v0.12.3: the next `n` readings fail (0 lets them through again). v0.12.4: a reading is a `pr list` or a `pr view`, and it fails `how`:
 * exit 1 with an error text, a server error (503), or an answer that is not JSON.
 */
export function refuseViews(root: string, n: number, how: 'exit1' | '503' | 'junk' | 'object' | 'entries' = '503') {
  mkdirSync(join(root, 'gh'), { recursive: true });
  writeFileSync(join(root, 'gh', 'view-refusals'), String(n));
  writeFileSync(join(root, 'gh', 'fail-how'), how);
}
/** v0.12.4: `gh auth status` fails from now on (not signed in), or works again. */
export function authFail(root: string, on: boolean) {
  mkdirSync(join(root, 'gh'), { recursive: true });
  const f = join(root, 'gh', 'auth-fail');
  if (on) writeFileSync(f, '');
  else rmSync(f, { force: true });
}
/** v0.12.4: someone else pushes a commit to `branch` on the far side (from a clone of their own); its SHA. The project does not have it. */
export function foreignPush(
  root: string,
  branch: string,
  file = `foreign-${Math.random().toString(36).slice(2)}.txt`
): string {
  const c = join(root, `foreign-${Date.now()}-${Math.floor(Math.random() * 1e6)}`);
  sh(root, 'clone', '-q', '--branch', branch, join(root, 'origin.git'), c);
  sh(c, 'config', 'user.name', 'Someone');
  sh(c, 'config', 'user.email', 'someone@example.invalid');
  writeFileSync(join(c, file), "not the director's\n");
  sh(c, 'add', '-A');
  sh(c, 'commit', '-q', '-m', 'a foreign commit');
  sh(c, 'push', '-q', 'origin', `HEAD:refs/heads/${branch}`);
  const sha = sh(c, 'rev-parse', 'HEAD');
  rmSync(c, { recursive: true, force: true });
  return sha;
}
/**
 * v0.12.5 (A1): the owner moves the branch on the far side by force, to `sha` (back to an earlier commit of the engine's, or sideways to a
 * commit of nobody's branch): what `git push --force` does, done on the bare repository. `sha` must be there (the engine's commits are).
 */
export function forceBranch(root: string, branch: string, sha: string) {
  sh(join(root, 'origin.git'), 'update-ref', `refs/heads/${branch}`, sha);
}
/** v0.12.5 (A1): a commit made on the far side beside the branch (nobody's), from `from`: for a branch moved sideways. Its SHA. */
export function sideCommit(root: string, from: string): string {
  const bare = join(root, 'origin.git'),
    tree = sh(bare, 'rev-parse', `${from}^{tree}`);
  return execFileSync('git', ['commit-tree', tree, '-p', from, '-m', 'sideways'], {
    cwd: bare,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_AUTHOR_NAME: 'Someone',
      GIT_AUTHOR_EMAIL: 'someone@example.invalid',
      GIT_COMMITTER_NAME: 'Someone',
      GIT_COMMITTER_EMAIL: 'someone@example.invalid'
    }
  }).trim();
}
/** v0.12.5 (A3): a bare repository the lab's ssh reaches as github.com:OWNER/NAME (or HOST:OWNER/NAME), so a push there would land. */
export function otherRepo(root: string, name: string, host = 'github.com'): string {
  const p =
    host === 'github.com'
      ? join(root, 'repos', `${name.toLowerCase()}.git`)
      : join(root, 'hosts', host, `${name.toLowerCase()}.git`);
  mkdirSync(dirname(p), { recursive: true });
  sh(root, 'init', '-q', '--bare', '-b', 'main', p);
  return p;
}
/** v0.12.5 (A3): the project's push URLs for the remote, set in its Git configuration (several: one pushurl each); [] removes them. */
export function setPushUrls(x: { project: string }, urls: string[], remote = 'origin') {
  ok(x.project, 'config', '--unset-all', `remote.${remote}.pushurl`);
  for (const u of urls) sh(x.project, 'config', '--add', `remote.${remote}.pushurl`, u);
}
/** v0.12.5: the lab's ssh refuses every connection (the remote cannot be read or written), or lets them through again. */
export function remoteDown(root: string, on: boolean) {
  mkdirSync(join(root, 'gh'), { recursive: true });
  const f = join(root, 'gh', 'remote-down');
  if (on) writeFileSync(f, '');
  else rmSync(f, { force: true });
}
/** v0.12.5: every connection the lab's ssh made in this run: [verb, host, path]. */
export function sshCalls(root: string): string[][] {
  const f = join(root, 'gh', 'ssh-log');
  return existsSync(f)
    ? readFileSync(f, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(l => l.split(' '))
    : [];
}
/** v0.12.4: the remote branch's SHA in the lab's bare repository, or null. */
export const remoteSha = (root: string, branch: string) =>
  ok(join(root, 'origin.git'), 'rev-parse', '-q', '--verify', `refs/heads/${branch}`);
/** v0.12.2: from now on `gh pr view` leaves out the base (true), or gives it again (false). */
export function oldGh(root: string, on: boolean) {
  mkdirSync(join(root, 'gh'), { recursive: true });
  const f = join(root, 'gh', 'old-gh');
  if (on) writeFileSync(f, '');
  else rmSync(f, { force: true });
}
/** Every gh call of a run, in order (arguments without "gh"). */
export function ghCalls(root: string): string[][] {
  const log = join(root, 'gh', 'log');
  if (!existsSync(log)) return [];
  return readFileSync(log, 'utf8')
    .split('\n')
    .filter(Boolean)
    .map(l => {
      const a = l.split('\x1f');
      a.pop();
      return a;
    });
}
export type Pr = {
  number: number;
  head: string;
  base: string;
  title: string;
  body: string;
  state: string;
  bodyAtClose: string | null;
};
/** The pull requests on the far side, as the scripted gh keeps them. */
export function prs(root: string): Pr[] {
  const dir = join(root, 'gh', 'prs');
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .map(n => {
      const r = (f: string) => readFileSync(join(dir, n, f), 'utf8');
      return {
        number: Number(n),
        head: r('head'),
        base: r('base'),
        title: r('title'),
        body: r('body'),
        state: r('state'),
        bodyAtClose: existsSync(join(dir, n, 'body-at-close')) ? r('body-at-close') : null
      };
    })
    .sort((a, b) => a.number - b.number);
}

export const sh = (cwd: string, ...a: string[]) =>
  execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
export const ok = (cwd: string, ...a: string[]) => {
  try {
    return sh(cwd, ...a);
  } catch {
    return null;
  }
};

let template: string | null = null;
/** The repository every run starts from: origin (bare, main with README.md and .gitignore) and its clone with a local identity. */
function templateRoot(): string {
  if (template) return template;
  const root = join(scratch, 'template'),
    bare = join(root, 'origin.git'),
    seed = join(scratch, 'seed'),
    project = join(root, 'project');
  mkdirSync(root);
  sh(root, 'init', '-q', '--bare', '-b', 'main', bare);
  mkdirSync(seed);
  sh(seed, 'init', '-q', '-b', 'main');
  sh(seed, 'config', 'user.name', 'Owner');
  sh(seed, 'config', 'user.email', 'owner@example.invalid');
  writeFileSync(join(seed, 'README.md'), 'demo\n');
  writeFileSync(join(seed, '.gitignore'), 'cache/\n');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '-q', '-m', 'initial');
  sh(seed, 'push', '-q', bare, 'main');
  sh(root, 'clone', '-q', bare, project);
  sh(project, 'config', 'user.name', 'Owner');
  sh(project, 'config', 'user.email', 'owner@example.invalid');
  return (template = root);
}
/** A copy of the template at `root` (made if missing): the clone's origin URL is pointed at the copy's own bare repository. */
export function freshRepo(root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-lab-run-')))) {
  const t = templateRoot();
  mkdirSync(root, { recursive: true });
  cpSync(join(t, 'origin.git'), join(root, 'origin.git'), { recursive: true });
  cpSync(join(t, 'project'), join(root, 'project'), { recursive: true });
  // v0.12.5 (A3): the remote is the lab's GitHub repository (reached over the lab's ssh), no longer the bare repository's path.
  const cfg = join(root, 'project', '.git', 'config');
  writeFileSync(cfg, readFileSync(cfg, 'utf8').split(join(t, 'origin.git')).join(LAB_REMOTE));
  mkdirSync(join(root, 'manager'));
  return {
    root,
    bare: join(root, 'origin.git'),
    project: join(root, 'project'),
    mgr: join(root, 'manager'),
    state: join(root, 'state.sqlite')
  };
}

export type Lab = ReturnType<typeof labFixture>;
/** A bound record on a fresh repository, the scripted T3 platform beside it, and the gh state of this run. */
export function labFixture(root?: string) {
  const r = freshRepo(root);
  process.env.LAB_GH_DIR = join(r.root, 'gh');
  const d = new Director(r.state);
  d.bind({
    environmentId: 'env',
    projectId: 'p',
    root: r.project,
    manager: { threadId: 'manager', projectId: 'm', workspace: r.mgr },
    sessions: [
      { threadId: 'worker', projectId: 'p', workspace: r.project, role: 'executor', model: 'approved-model' },
      { threadId: 'review', projectId: 'p', workspace: r.project, role: 'reviewer', model: 'approved-review' }
    ]
  });
  d.setHome(r.root);
  return {
    ...r,
    d,
    adapter: new RemoteBoundary(r.project, r.mgr),
    git: (...a: string[]) => sh(r.project, ...a),
    cleanup() {
      try {
        this.d.close();
      } catch {}
      rmSync(r.root, { recursive: true, force: true });
    }
  };
}
/** Reopen the record of a run in this process (a new Director on the same file): the scripted T3 platform is kept. */
export function reopen(x: Lab) {
  x.d = new Director(x.state);
  process.env.LAB_GH_DIR = join(x.root, 'gh');
  return x;
}

/**
 * A task judged by its reviewer alone: no machine check. A check runs under a supervising node process and costs about a quarter of a
 * second per task, half of a whole run; delivery does not read checks (it commits a settled task whatever verified it), so the sweeps
 * leave them out. `over` puts them back where a test wants them.
 */
export const task = (id: string, dependsOn: string[] = [], over: any = {}) => ({
  id,
  goal: `work ${id}`,
  dependsOn,
  criteria: ['AC1'],
  checks: [],
  ...over
});
export const spec = (title: string, tasks: any[], delivery: any, over: any = {}) => ({
  title,
  maxRepairs: 2,
  allowedModels: ['approved-model', 'approved-review'],
  tasks,
  delivery,
  ...over
});

export function put(x: { project: string }, files: Record<string, string | null>) {
  for (const [p, c] of Object.entries(files)) {
    const fp = join(x.project, p);
    if (c === null) rmSync(fp, { force: true });
    else {
      mkdirSync(dirname(fp), { recursive: true });
      writeFileSync(fp, c);
    }
  }
}
export const opts = { collect: true, notify: 'none' } as const;
/** The executor's run: the files change and it reports (`extra`: more fields of the report, v0.12.0 `learned`). The record gathers the report at the next tick. */
export async function sendWork(x: Lab, id: string, files: Record<string, string | null>, extra: any = {}) {
  const a = await x.d.dispatch(id, null, x.adapter);
  put(x, files);
  x.adapter.finish(x.d.get('attempt', a.id), {
    taskId: id,
    attemptId: a.id,
    status: 'reported_done',
    summary: 'done',
    ...extra
  });
  return a;
}
/** The reviewer's run: pass (with a non-blocking advisory) or fail (one blocking finding). Gathered at the next tick. */
export async function sendReview(x: Lab, id: string, pass: boolean) {
  const a = await x.d.dispatchReview(id, 'review', x.adapter),
    c = promptContract(x.adapter.sends.at(-1).prompt);
  x.adapter.finish(
    x.d.get('attempt', a.id),
    pass
      ? {
          taskId: id,
          attemptId: a.id,
          status: 'pass',
          sourceHash: c.sourceHash,
          criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
          findings: [
            {
              severity: 'non_blocking',
              criterion: null,
              claim: 'a name could be clearer',
              evidence: 'a.js:1',
              challenge: 'read it'
            }
          ]
        }
      : {
          taskId: id,
          attemptId: a.id,
          status: 'fail',
          sourceHash: c.sourceHash,
          criteria: Object.fromEntries(c.criteria.map((k: string) => [k, false])),
          findings: [
            {
              severity: 'blocking',
              criterion: c.criteria[0],
              claim: 'the empty input is wrong',
              evidence: 'a.js:2',
              challenge: 'ran it'
            }
          ]
        }
  );
  return a;
}
export function hook(x: { project: string }, failing: boolean | null) {
  const f = join(x.project, '.git', 'hooks', 'pre-commit');
  if (failing === null) rmSync(f, { force: true });
  else {
    writeFileSync(f, failing ? '#!/bin/sh\necho refused by the hook\nexit 1\n' : '#!/bin/sh\nexit 0\n');
    chmodSync(f, 0o755);
  }
}

/**
 * Calls `onWrite` before every write to the record made inside delivery's own code (deliveryStep, deliveryGate and what they call): each
 * transaction (`tx`), and each single write made outside a transaction (`put`; an event recorded after a commit is one). A write inside a
 * transaction is part of it and not counted again. v0.12.0: also before the map learns, which happens only for a task with offers.
 */
export function instrument(d: any, onWrite: (what: string) => void) {
  let depth = 0,
    inTx = false;
  for (const m of ['deliveryStep', 'deliveryGate']) {
    const orig = d[m].bind(d);
    d[m] = (...a: any[]) => {
      depth++;
      try {
        return orig(...a);
      } finally {
        depth--;
      }
    };
  }
  // v0.12.0: the write that learns (inside the transaction that makes a task verified_done; a stop there is the stop before that transaction).
  if (typeof d.learnMap === 'function') {
    const learn = d.learnMap.bind(d);
    d.learnMap = (...a: any[]) => {
      onWrite('transaction that learns');
      return learn(...a);
    };
  }
  const tx = d.tx.bind(d),
    put = d.put.bind(d);
  d.tx = (fn: any) => {
    if (depth > 0 && !inTx) onWrite('transaction in delivery');
    const was = inTx;
    inTx = true;
    try {
      return tx(fn);
    } finally {
      inTx = was;
    }
  };
  d.put = (k: string, id: string, v: any) => {
    if (depth > 0 && !inTx) onWrite(`single write (${k}) in delivery`);
    return put(k, id, v);
  };
}

/** A command's name as a crash point names it: `git commit`, `git rev-parse`, `gh pr create`. */
export const commandName = (argv: string[]) =>
  argv[0] === 'gh' ? `gh ${argv.slice(1, 3).join(' ')}` : `git ${argv.slice(1).find(a => !a.startsWith('-')) ?? ''}`;
/** A crash point: the command (or write) and its occurrence in the process, e.g. `git commit #2`, `transaction in delivery #5`. */
export type Point = { kind: 'git' | 'write'; id: string };
export type Seen = Point & { phase: string; argv?: string[] };
/**
 * Records every crash point a process reaches, in order, and calls `stop` at the one named `at` (before it happens). After the stop every
 * further point throws: nothing after it has an effect. Shared by the in-process sweep and the child runner, so both name the same points.
 */
export function record(d: any, at: Point | null, stop: (id: string) => void, phase: () => string = () => 'start') {
  const seen: Seen[] = [],
    occ = new Map<string, number>();
  let stopped: string | null = null;
  const hit = (kind: Point['kind'], name: string, argv?: string[]) => {
    if (stopped) throw new Error(`after the stop at ${stopped}`);
    const n = (occ.get(name) ?? 0) + 1;
    occ.set(name, n);
    const id = `${name} #${n}`;
    if (at && at.kind === kind && at.id === id) {
      stopped = id;
      stop(id);
      throw new Error(`stopped at ${id}`);
    }
    seen.push({ kind, id, phase: phase(), ...(argv ? { argv } : {}) });
  };
  G.setGitTrace(argv => hit('git', commandName(argv), argv));
  instrument(d, what => hit('write', what));
  return { seen, stopped: () => stopped };
}
