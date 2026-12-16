// v0.13.7: `./director git-init`, the owner's decision to keep a project that is not in Git in Git (docs/DESIGN-0.13.7.md). The engine runs
// `git init` and the first commit; no file of the project is written; secrets and caches stay out; refused mid-task, outside a repository
// only, and without a Git identity. Git's own configuration is the test's: GIT_CONFIG_GLOBAL is a file made here, the system one is off.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync, existsSync, readdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fixture, approve } from './helpers.ts';

const ROOT = join(import.meta.dirname, '..');
const cfg = mkdtempSync(join(tmpdir(), 'pd-0137-git-'));
const withIdentity = join(cfg, 'with'),
  withoutIdentity = join(cfg, 'without');
writeFileSync(withIdentity, '[user]\n\tname = Owner\n\temail = owner@example.invalid\n');
writeFileSync(withoutIdentity, '');
process.env.GIT_CONFIG_NOSYSTEM = '1';
for (const k of Object.keys(process.env))
  if (/^GIT_CONFIG_(COUNT|KEY_\d+|VALUE_\d+|PARAMETERS)$/.test(k)) delete process.env[k];
const identity = (on: boolean) => (process.env.GIT_CONFIG_GLOBAL = on ? withIdentity : withoutIdentity);
const git = (cwd: string, ...args: string[]) => execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
const said = { via: 'chat' as const, said: 'نعم سوّ المستودع' };
/** Every file of a folder, but .git: what the project holds, to prove git-init wrote none of it. */
const files = (root: string, rel = ''): Record<string, string> => {
  const out: Record<string, string> = {};
  for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
    const n = rel ? `${rel}/${e.name}` : e.name;
    if (n === '.git') continue;
    if (e.isDirectory()) Object.assign(out, files(root, n));
    else out[n] = readFileSync(join(root, n), 'utf8');
  }
  return out;
};
const project = (p: string) => {
  mkdirSync(join(p, 'src'), { recursive: true });
  mkdirSync(join(p, 'node_modules', 'lib'), { recursive: true });
  mkdirSync(join(p, 'secrets'), { recursive: true });
  writeFileSync(join(p, 'src', 'app.py'), 'print("hi")\n');
  writeFileSync(join(p, 'SPEC.md'), '# spec\n');
  writeFileSync(join(p, '.env'), 'TOKEN=x\n');
  writeFileSync(join(p, '.env.example'), 'TOKEN=\n');
  writeFileSync(join(p, 'secrets', 'key.pem'), 'k\n');
  writeFileSync(join(p, 'node_modules', 'lib', 'index.js'), '1\n');
};

test('A: a project that is not in Git: one first commit of what it holds, secrets and caches kept out, nothing of the project written', () => {
  identity(true);
  const f = fixture();
  try {
    project(f.project);
    const before = files(f.project);
    const r = f.d.gitInit(said);
    assert.equal(r.branch, 'main', 'main unless the owner configured another default');
    assert.match(String(r.commit), /^[0-9a-f]{40}$/);
    assert.deepEqual(git(f.project, 'ls-files').split('\n').sort(), ['.env.example', 'SPEC.md', 'src/app.py']);
    assert.deepEqual(r.dirty, [], 'clean afterwards: delivery can start from it');
    assert.deepEqual(files(f.project), before, 'no file of the project was written or changed');
    assert.ok(
      r.keptOut.includes('.env') && r.keptOut.includes('secrets/key.pem') && r.keptOut.includes('node_modules/')
    );
    assert.match(readFileSync(join(f.project, '.git', 'info', 'exclude'), 'utf8'), /^\/\.env$/m);
    assert.match(
      git(f.project, 'log', '-1', '--format=%s%n%an'),
      /^Baseline: the project before Project Director\nOwner$/
    );
    assert.ok(
      !git(f.project, 'log', '-1', '--format=%B').includes(said.said),
      "the owner's words are not published in the commit"
    );
    const ev = f.d.all('event').find((e: any) => e.type === 'git_init');
    assert.equal(ev.by.said, said.said, "the owner's words are on the record");
    assert.equal(ev.commit, r.commit);
    // A later cache is no untracked change either (delivery needs a clean tree).
    mkdirSync(join(f.project, 'src', '__pycache__'));
    writeFileSync(join(f.project, 'src', '__pycache__', 'app.pyc'), 'x');
    assert.equal(git(f.project, 'status', '--porcelain'), '');
  } finally {
    f.cleanup();
  }
});

test("B: refused, and nothing done: already a repository, inside another one, no identity, mid-task; the owner's words are required from the chat", () => {
  identity(true);
  const f = fixture();
  try {
    project(f.project);
    assert.throws(() => f.d.gitInit({ via: 'chat', said: '  ' }), /invalid owner words/);
    // no identity
    identity(false);
    assert.throws(
      () => f.d.gitInit(said),
      /no Git identity for commits \(user\.name, user\.email not set\); nothing was done/
    );
    assert.ok(!existsSync(join(f.project, '.git')), 'refused before git init');
    identity(true);
    // mid-task: a task reported done is between its run and its settlement
    approve(f.d);
    const t = f.d.currentTasks()[0];
    f.d.saveTask({ ...t, state: 'reported_done' });
    assert.throws(
      () => f.d.gitInit(said),
      /T1 \(reported_done\) is between a run and its settlement[\s\S]*nothing was done/
    );
    assert.ok(!existsSync(join(f.project, '.git')));
    f.d.saveTask({ ...t, state: 'ready' });
    // a run in flight
    f.d.put('attempt', 'a1', { id: 'a1', state: 'running' });
    assert.throws(() => f.d.gitInit(said), /a run or a machine check is in flight; nothing was done/);
    f.d.put('attempt', 'a1', { id: 'a1', state: 'terminal' });
    // inside another repository
    git(f.root, 'init', '--quiet');
    assert.throws(
      () => f.d.gitInit(said),
      /is inside the Git repository [\s\S]*a repository inside another one is not made/
    );
    assert.ok(!existsSync(join(f.project, '.git')));
    rmSync(join(f.root, '.git'), { recursive: true, force: true });
    // already a repository (not one this command started)
    git(f.project, 'init', '--quiet');
    assert.throws(() => f.d.gitInit(said), /is already a Git repository; nothing was done/);
  } finally {
    f.cleanup();
  }
});

test('C: the default branch the owner configured is kept; a first attempt that stopped after git init is taken up again', () => {
  identity(true);
  const f = fixture(),
    g = fixture();
  try {
    writeFileSync(
      withIdentity,
      '[user]\n\tname = Owner\n\temail = owner@example.invalid\n[init]\n\tdefaultBranch = trunk\n'
    );
    project(f.project);
    assert.equal(f.d.gitInit(said).branch, 'trunk', "the owner's init.defaultBranch, not main");
    identity(true);
    writeFileSync(withIdentity, '[user]\n\tname = Owner\n\temail = owner@example.invalid\n');
    // As a first attempt that stopped after `git init`: its start recorded, the repository made, no commit.
    project(g.project);
    // Recorded under the path as given, which may be a link to the folder the binding holds (macOS's /var is /private/var).
    g.d.tx(() => g.d.event('git_init_started', { root: g.project, by: said }));
    git(g.project, 'init', '--quiet', '--initial-branch=work');
    const r = g.d.gitInit(said);
    assert.equal(r.branch, 'work');
    assert.match(String(r.commit), /^[0-9a-f]{40}$/);
    assert.equal(
      g.d.all('event').filter((e: any) => e.type === 'git_init_started').length,
      1,
      'taken up, not started again'
    );
  } finally {
    writeFileSync(withIdentity, '[user]\n\tname = Owner\n\temail = owner@example.invalid\n');
    f.cleanup();
    g.cleanup();
  }
});

test('D: after git-init, a plan that names delivery on a branch passes the delivery preflight', async () => {
  identity(true);
  const f = fixture();
  try {
    project(f.project);
    f.d.gitInit(said);
    const G = await import('../src/delivery.ts');
    const r = G.preflight(
      f.project,
      { mode: 'branch', remote: 'origin', draft: false } as any,
      {
        title: 't',
        root: 'x',
        fetch: false,
        workspaces: []
      } as any
    );
    assert.deepEqual(r.problems, [], r.problems.join('; '));
  } finally {
    f.cleanup();
  }
});

test("E: the command: refused without the owner's words when not in a terminal, and named in help", () => {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'help'],
    {
      encoding: 'utf8'
    }
  );
  assert.match(r.stdout + r.stderr, /git-init \[--owner-said "WORDS"\]/);
  const d = mkdtempSync(join(tmpdir(), 'pd-0137-cli-'));
  try {
    const m = join(d, 'manager');
    spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'new', '--dir', m],
      {
        encoding: 'utf8'
      }
    );
    const g = spawnSync(join(m, 'director'), ['git-init'], { encoding: 'utf8', stdio: ['pipe', 'pipe', 'pipe'] });
    assert.notEqual(g.status, 0);
    assert.match(g.stderr, /no record yet/, 'a manager with no project refuses before anything');
  } finally {
    rmSync(d, { recursive: true, force: true });
  }
});
