// v0.10.0: delivery (docs/DESIGN-0.10.0.md). The engine creates one branch, commits each settled task's work, and (pr) pushes it and
// opens a pull request; agents never run Git. Real temporary repositories, a local bare repository as `origin`, and a scripted `gh`
// pointed to by DIRECTOR_GH. Git's global and system configuration are kept out (GIT_CONFIG_GLOBAL, GIT_CONFIG_NOSYSTEM): each
// repository has its own identity, set locally, and nothing global is read or written.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  chmodSync,
  existsSync,
  readdirSync,
  statSync,
  unlinkSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { Director, describePlan, describeAmendment } from '../src/director.ts';
import { fingerprint } from '../src/evidence.ts';
import { guardTask } from '../src/guard.ts';
import { RemoteBoundary, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';
// v0.12.5 (A3): a pull request is pushed only to the GitHub repository it was read in, so the bare `origin` of these tests has a GitHub
// identity: the project's remote is git@github.com:acme/demo.git, reached over the lab's ssh (tests/delivery-lab.ts), which maps it to the
// fixture's own bare repository ($LAB_GH_DIR/../origin.git). Importing the lab also keeps the machine's Git configuration out of the environment.
import { LAB_REMOTE } from './delivery-lab.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const G = await import('../src/delivery.ts').catch(() => null as any);
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0100-cfg-')));
writeFileSync(join(scratch, 'gitconfig'), '');
process.env.GIT_CONFIG_GLOBAL = join(scratch, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';

// ------------------------------------------------------------------ the scripted gh
const FAKE_GH = `#!/usr/bin/env node
const fs=require('fs'),a=process.argv.slice(2),mode=process.env.FAKE_GH_MODE||'ok',rec={argv:a,cwd:process.cwd()},i=a.indexOf('--body-file');
if(i>=0)rec.body=fs.readFileSync(a[i+1],'utf8');
fs.appendFileSync(process.env.FAKE_GH_LOG,JSON.stringify(rec)+'\\n');
if(a[0]==='auth'&&a[1]==='status'){if(mode==='authfail'){console.error('You are not logged into any GitHub hosts. To log in, run: gh auth login');process.exit(1)}console.log('github.com: Logged in');process.exit(0)}
// v0.12.3: a request read by its address (before a write, and at every deliver) is open and targets FAKE_GH_BASE (main); a request found
// by its branch gives its base too (baseRefName), as a current gh does.
// v0.12.4: the open requests of a branch (gh pr list --head B --state open --json ...): the one this fake opened (kept beside its log), #7
// when one exists already, another repository's request of the same branch name (fork). Each head is what the remote has now.
const made=process.env.FAKE_GH_LOG+'.pr',git=(...x)=>{try{return require('child_process').execFileSync('git',x,{encoding:'utf8'}).trim()}catch{return ''}},tip=b=>git('ls-remote','origin','refs/heads/'+b).split(String.fromCharCode(9))[0]||'';
if(a[0]==='pr'&&mode==='authfail'){console.error('To get started with GitHub CLI, please run:  gh auth login');process.exit(4)}
if(a[0]==='pr'&&a[1]==='list'){const h=a[a.indexOf('--head')+1],out=[];
 if(mode==='exists')out.push({url:'https://github.com/acme/demo/pull/7',state:'OPEN',headRefName:h,headRefOid:tip(h)||tip('main'),isCrossRepository:false,baseRefName:'main'});
 if(mode==='fork')out.push({url:'https://github.com/acme/demo/pull/7',state:'OPEN',headRefName:h,headRefOid:'f'.repeat(40),isCrossRepository:true,baseRefName:'main'});
 if(fs.existsSync(made)){const p=JSON.parse(fs.readFileSync(made,'utf8'));if(p.head===h)out.push({url:p.url,state:'OPEN',headRefName:h,headRefOid:tip(h),isCrossRepository:false,baseRefName:process.env.FAKE_GH_BASE||p.base});}
 console.log(JSON.stringify(out));process.exit(0)}
if(a[0]==='pr'&&a[1]==='view'&&String(a[2]).startsWith('https:')){console.log(JSON.stringify({url:a[2],state:'OPEN',isCrossRepository:false,baseRefName:process.env.FAKE_GH_BASE||'main'}));process.exit(0)}
if(a[0]==='pr'&&a[1]==='view'){if(mode==='merged'||mode==='fork'){console.log(JSON.stringify({url:'https://github.com/acme/demo/pull/7',state:mode==='merged'?'MERGED':'OPEN',headRefName:a[2],isCrossRepository:mode==='fork'}));process.exit(0)}if(mode==='exists'){console.log(JSON.stringify({url:'https://github.com/acme/demo/pull/7',state:'OPEN',headRefName:a[2],isCrossRepository:false,baseRefName:'main'}));process.exit(0)}console.error('no pull requests found for branch "'+a[2]+'"');process.exit(1)}
if(a[0]==='pr'&&a[1]==='create'){if(mode==='createfail'){console.error('GraphQL: Resource not accessible (createPullRequest)');process.exit(1)}fs.writeFileSync(made,JSON.stringify({url:'https://github.com/acme/demo/pull/42',base:a[a.indexOf('--base')+1],head:a[a.indexOf('--head')+1]}));console.log('https://github.com/acme/demo/pull/42');process.exit(0)}
if(a[0]==='pr'&&a[1]==='edit'){console.log('https://github.com/acme/demo/pull/42');process.exit(0)}
process.exit(2);
`;
const ghFile = join(scratch, 'gh');
writeFileSync(ghFile, FAKE_GH);
chmodSync(ghFile, 0o755);
function useGh(mode: 'ok' | 'authfail' | 'exists' | 'createfail' | 'missing' | 'merged' | 'fork' = 'ok') {
  const log = join(scratch, `gh-${Math.random().toString(36).slice(2)}.log`);
  writeFileSync(log, '');
  process.env.DIRECTOR_GH = mode === 'missing' ? join(scratch, 'no-such-gh') : ghFile;
  process.env.FAKE_GH_MODE = mode;
  process.env.FAKE_GH_LOG = log;
  return {
    calls: () =>
      readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(l => JSON.parse(l)),
    mode: (m: string) => {
      process.env.FAKE_GH_MODE = m;
    }
  };
}

// ------------------------------------------------------------------ real repositories
const sh = (cwd: string, ...a: string[]) =>
  execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const ident = (cwd: string) => {
  sh(cwd, 'config', 'user.name', 'Owner');
  sh(cwd, 'config', 'user.email', 'owner@example.invalid');
};
function repo(o: { identity?: boolean; commits?: boolean } = {}) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0100-'))),
    bare = join(root, 'origin.git'),
    seed = join(root, 'seed'),
    project = join(root, 'project');
  sh(root, 'init', '-q', '--bare', '-b', 'main', bare);
  mkdirSync(seed);
  sh(seed, 'init', '-q', '-b', 'main');
  ident(seed);
  writeFileSync(join(seed, 'README.md'), 'demo\n');
  writeFileSync(join(seed, '.gitignore'), 'cache/\n');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '-q', '-m', 'initial');
  sh(seed, 'push', '-q', bare, 'main');
  if (o.commits === false) {
    mkdirSync(project);
    sh(project, 'init', '-q', '-b', 'main');
  } else {
    sh(root, 'clone', '-q', bare, project);
    sh(project, 'remote', 'set-url', 'origin', LAB_REMOTE);
  }
  process.env.LAB_GH_DIR = join(root, 'gh');
  if (o.identity !== false) ident(project);
  return { root, bare, project };
}
function gfix(o: { identity?: boolean; commits?: boolean; git?: boolean } = {}) {
  const r =
    o.git === false
      ? (() => {
          const root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0100-')));
          mkdirSync(join(root, 'project'));
          return { root, bare: '', project: join(root, 'project') };
        })()
      : repo(o);
  const management = join(r.root, 'manager');
  mkdirSync(management);
  const d = new Director(join(r.root, 'state.sqlite'));
  d.bind({
    environmentId: 'env',
    projectId: 'p',
    root: r.project,
    manager: { threadId: 'manager', projectId: 'm', workspace: management },
    sessions: [
      { threadId: 'worker', projectId: 'p', workspace: r.project, role: 'executor', model: 'approved-model' },
      { threadId: 'review', projectId: 'p', workspace: r.project, role: 'reviewer', model: 'approved-review' }
    ]
  });
  d.setHome(r.root);
  const adapter = new RemoteBoundary(r.project, management);
  return {
    ...r,
    d,
    adapter,
    git: (...a: string[]) => sh(r.project, ...a),
    cleanup() {
      d.close();
      rmSync(r.root, { recursive: true, force: true });
    }
  };
}
type F = ReturnType<typeof gfix>;
const dplan = (n: number, delivery: any, over: any = {}) => ({ ...plan(n), maxRuns: undefined, ...over, delivery });
const put = (f: F, files: Record<string, string | null>) => {
  for (const [p, c] of Object.entries(files)) {
    const fp = join(f.project, p);
    if (c === null) rmSync(fp);
    else {
      mkdirSync(dirname(fp), { recursive: true });
      writeFileSync(fp, c);
    }
  }
};
/** The coordinator does the task: the files change, it reports, and the record gathers the report and runs the checks. */
async function work(f: F, id: string, files: Record<string, string | null> = {}, during?: () => void) {
  const a = await f.d.dispatch(id, null, f.adapter);
  put(f, files);
  during?.();
  f.adapter.finish(f.d.get('attempt', a.id), { taskId: id, attemptId: a.id, status: 'reported_done', summary: 'done' });
  await f.d.tick(f.adapter, { collect: true, notify: 'none' });
  return a;
}
async function review(f: F, id: string, pass = true) {
  const a = await f.d.dispatchReview(id, 'review', f.adapter),
    c = promptContract(f.adapter.sends.at(-1).prompt);
  f.adapter.finish(
    f.d.get('attempt', a.id),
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
  await f.d.tick(f.adapter, { collect: true, notify: 'none' });
}
const settle = async (f: F, id: string, files: Record<string, string | null>) => {
  await work(f, id, files);
  await review(f, id);
};
const start = (f: F, spec: any) => {
  const h = f.d.setPlan(spec);
  f.d.approve(h);
  return h;
};
/** Commits on the delivery branch after the base: subject, the two trailers. */
const commits = (f: F, from = 'origin/main') =>
  f
    .git(
      'log',
      '--reverse',
      '--format=%H%x1f%s%x1f%(trailers:key=Director-Plan,valueonly)%x1f%(trailers:key=Director-Task,valueonly)%x1e',
      `${from}..HEAD`
    )
    .split('\x1e')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const [sha, subject, plan, task] = s.split('\x1f');
      return { sha, subject, plan: plan.trim(), task: task.trim() };
    });
const refs = (f: F) => ({
  main: f.git('rev-parse', 'refs/heads/main'),
  originMain: f.git('rev-parse', 'refs/remotes/origin/main'),
  bareMain: f.bare ? sh(f.bare, 'rev-parse', 'refs/heads/main') : null
});

// ================================================================== D1: the plan field
test('D1: delivery is validated, filled in, part of the hash, inherited by an amendment and never set by one; a plan without it is stored as before', async () => {
  const f = gfix({ git: false });
  try {
    const base = plan(1);
    for (const [bad, why] of [
      [{}, /invalid delivery\.mode/],
      [{ mode: 'push' }, /invalid delivery\.mode/],
      [null, /invalid delivery:/],
      [[], /invalid delivery:/],
      [{ mode: 'pr', extra: 1 }, /unknown extra/],
      [{ mode: 'pr', base: '' }, /invalid delivery\.base/],
      [{ mode: 'pr', base: '-x' }, /invalid delivery\.base/],
      [{ mode: 'pr', branch: 'a b' }, /invalid delivery\.branch/],
      [{ mode: 'pr', remote: 'o\u0007' }, /invalid delivery\.remote/],
      [{ mode: 'pr', branch: 'x'.repeat(201) }, /invalid delivery\.branch/],
      [{ mode: 'branch', base: 'main', branch: 'main' }, /branch is the base/],
      [{ mode: 'pr', draft: 'yes' }, /invalid delivery\.draft/]
    ] as any[])
      assert.throws(() => f.d.setPlan({ ...base, delivery: bad } as any), why, JSON.stringify(bad));
    assert.equal(
      'delivery' in f.d.normalize(plan(1) as any),
      false,
      'absent stays absent: the stored spec, and so the hash, is what 0.9.1 stored'
    );
    const h1 = f.d.setPlan({ ...base, delivery: { mode: 'pr' } } as any);
    assert.deepEqual(f.d.get('plan').spec.delivery, { mode: 'pr', remote: 'origin', draft: false });
    const h2 = f.d.setPlan({ ...base, delivery: { mode: 'pr', draft: true } } as any);
    assert.notEqual(h1, h2, 'part of the hash');
    const h3 = f.d.setPlan(base as any);
    assert.notEqual(h3, h2);
    assert.equal(f.d.deliveryRecord(), null);
    f.d.approve(h3);
    assert.throws(
      () => f.d.prepareAmendment({ tasks: [{ ...base.tasks[0], id: 'T9' }], delivery: { mode: 'pr' } }),
      /cannot set delivery/
    );
  } finally {
    f.cleanup();
  }
  const g = gfix();
  try {
    const h = start(g, dplan(1, { mode: 'branch' }));
    await settle(g, 'T1', { 'a.js': 'one\n' });
    const am = g.d.prepareAmendment({
      tasks: [
        {
          id: 'T2',
          goal: 'more',
          criteria: ['AC1'],
          checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
        }
      ]
    });
    assert.deepEqual(g.d.amendment()!.spec.delivery, { mode: 'branch', remote: 'origin', draft: false }, 'inherited');
    const shown = describeAmendment(g.d.amendment()!, g.d.get('plan').spec);
    assert.doesNotMatch(shown, /DECISION for the owner: the director creates branch/);
    assert.match(shown, /Delivery: the added tasks are committed on the plan's delivery branch\./);
    g.d.approve(am);
    assert.equal(g.d.deliveryRecord().root, h, 'the amended plan keeps its delivery record');
  } finally {
    g.cleanup();
  }
});

// ================================================================== no delivery: no Git
test('D1 (red): without delivery the engine runs no delivery Git command, and the repository is exactly as it was after a whole plan', async () => {
  const f = gfix(),
    seen: string[][] = [];
  G?.setGitTrace?.((x: string[]) => seen.push(x));
  try {
    const before = {
      head: f.git('rev-parse', 'HEAD'),
      branch: f.git('symbolic-ref', '--short', 'HEAD'),
      refs: f.git('for-each-ref', '--format=%(refname) %(objectname)')
    };
    start(f, plan(2));
    await settle(f, 'T1', { 'a.js': '1\n' });
    await settle(f, 'T2', { 'b.js': '2\n' });
    assert.equal(f.d.task('T2').state, 'verified_done');
    assert.equal(f.d.deliveryStatus().delivery, null);
    assert.deepEqual(seen, [], 'not one command from src/delivery.ts');
    assert.deepEqual(
      {
        head: f.git('rev-parse', 'HEAD'),
        branch: f.git('symbolic-ref', '--short', 'HEAD'),
        refs: f.git('for-each-ref', '--format=%(refname) %(objectname)')
      },
      before
    );
    assert.match(f.git('status', '--porcelain'), /a\.js/, 'the work stays in the tree, uncommitted, as in 0.9.1');
    assert.doesNotMatch(f.adapter.sends[0].prompt, /director commits your work/i);
  } finally {
    G?.setGitTrace?.(null);
    f.cleanup();
  }
});

// ================================================================== D2, V2: the summary
test("D2 (red): the summary carries the owner's delivery decision, one line for the branch and one for leaving the machine", () => {
  const h = 'ab'.repeat(32),
    spec = (d: any) => ({
      ...plan(1),
      title: 'Add CSV export!',
      maxRuns: 6,
      maxRepairs: 2,
      delivery: { remote: 'origin', draft: false, ...d }
    });
  let s = describePlan(spec({ mode: 'branch' }), h);
  assert.match(
    s,
    /^WARNING: DECISION for the owner: the director creates branch director\/add-csv-export-abababab from the branch checked out at the first send and commits each task's work there once it is verified or accepted, one commit per task\. The base branch is never moved, and no agent runs Git$/m
  );
  assert.doesNotMatch(s, /pushes|leaves this machine/);
  s = describePlan(spec({ mode: 'pr', base: 'main', branch: 'feat/x', draft: true }), h);
  assert.match(s, /DECISION for the owner: the director creates branch feat\/x from origin\/main/);
  assert.match(
    s,
    /^WARNING: DECISION for the owner: when the plan is complete the director pushes feat\/x to origin and opens a draft pull request against main: the work leaves this machine\. Its description is the director's report \(per task: commit, checks, review, the reviewer's advisories\)\. Merging stays the owner's$/m
  );
  assert.match(describePlan(spec({ mode: 'pr' }), h), /from origin's default branch/);
  assert.doesNotMatch(describePlan(plan(1), h), /Delivery|DECISION/);
});

test('V2 (red): a check repeated in three tasks is a warning naming it; two tasks, or the guard task alone, are not', () => {
  const h = 'cd'.repeat(32),
    suite = ['npm', 'test'],
    t = (id: string, argv = suite) => ({ id, goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv }] });
  const spec = (tasks: any[]) => ({
    title: 'x',
    maxRuns: 100,
    maxRepairs: 2,
    protectedPaths: ['tests'],
    readiness: { summary: 'nothing', items: [] },
    tasks
  });
  const w = describePlan(spec([t('T1'), t('T2'), t('T3')]), h);
  assert.match(
    w,
    /^WARNING: the check \["npm","test"\] runs in 3 tasks\. If it is the project's full suite, keep it in the last task only and give each task the narrow check for what it changes$/m
  );
  assert.doesNotMatch(
    describePlan(spec([t('T1'), t('T2'), t('T3', ['npm', 'test', '--', 'a'])]), h),
    /runs in \d tasks/
  );
  assert.doesNotMatch(
    describePlan(spec([guardTask(ROOT, 'SG'), t('T1', ['node', 'a.js']), t('T2', ['node', 'b.js'])]), h),
    /runs in \d tasks/,
    'the guard task has three checks, in one task'
  );
  const long = ['node', '-e', 'x'.repeat(300)];
  assert.match(
    describePlan(spec([t('T1', long), t('T2', long), t('T3', long), t('T4', long)]), h),
    /the check \["node","-e","x+\.\.\. runs in 4 tasks/
  );
});

// ================================================================== D3: preflight
test('D3 (red): each preflight problem is named; at approval they refuse, at submission they are warnings', async () => {
  const gh = useGh('ok');
  const problems = (f: F) => f.d.deliveryPreflight({ fetch: true })!.problems.join('\n');
  let f = gfix({ git: false });
  try {
    f.d.setPlan(dplan(1, { mode: 'branch' }));
    assert.match(problems(f), /is not a Git repository/);
    assert.throws(
      () => f.d.approve(f.d.get('plan').hash),
      /delivery cannot start from this repository; nothing was approved:\n- .*is not a Git repository/
    );
    assert.equal(f.d.get('control').approved, null);
  } finally {
    f.cleanup();
  }
  f = gfix({ commits: false });
  try {
    f.d.setPlan(dplan(1, { mode: 'branch' }));
    assert.match(problems(f), /has no commits yet/);
  } finally {
    f.cleanup();
  }
  f = gfix({ identity: false });
  try {
    f.d.setPlan(dplan(1, { mode: 'branch' }));
    assert.match(problems(f), /no Git identity for commits \(user\.name, user\.email not set\)/);
  } finally {
    f.cleanup();
  }
  f = gfix();
  try {
    f.d.setPlan(dplan(1, { mode: 'branch' }));
    assert.equal(problems(f), '', 'a clean clone with an identity passes');
    put(f, { 'x.txt': 'x', 'dir/y.txt': 'y', 'README.md': 'changed\n' });
    assert.match(
      problems(f),
      /the working tree is not clean \(3 paths: README\.md, dir\/y\.txt, x\.txt\); the owner commits, moves or ignores them first: the director never discards work/
    );
    assert.throws(() => f.d.approve(f.d.get('plan').hash), /not clean/);
    f.git('checkout', '-q', '--', 'README.md');
    rmSync(join(f.project, 'x.txt'));
    rmSync(join(f.project, 'dir'), { recursive: true });
    f.d.setPlan(dplan(1, { mode: 'branch', branch: 'bad..name' }));
    assert.match(problems(f), /"bad\.\.name" is not a valid branch name/);
    f.d.setPlan(dplan(1, { mode: 'branch', branch: 'main' }));
    assert.match(
      problems(f),
      /the delivery branch "main" is the base branch/,
      'base absent: the current branch, which is the one named'
    );
    f.d.setPlan(dplan(1, { mode: 'branch', base: 'nope' }));
    assert.match(problems(f), /the base branch "nope" cannot be resolved/);
    f.git('branch', 'taken');
    f.d.setPlan(dplan(1, { mode: 'branch', branch: 'taken' }));
    assert.match(problems(f), /branch "taken" already exists here and was not created by this plan/);
    f.d.setPlan(dplan(1, { mode: 'pr', remote: 'upstream' }));
    assert.match(problems(f), /remote "upstream" does not exist/);
    f.d.setPlan(dplan(1, { mode: 'pr', base: 'nope' }));
    assert.match(problems(f), /git fetch origin nope failed/);
    assert.match(problems(f), /the base "origin\/nope" cannot be resolved/);
    sh(f.bare, 'branch', 'already', 'main');
    f.d.setPlan(dplan(1, { mode: 'pr', branch: 'already' }));
    assert.match(problems(f), /branch "already" already exists on origin and was not created by this plan/);
    f.git('symbolic-ref', '-d', 'refs/remotes/origin/HEAD');
    f.d.setPlan(dplan(1, { mode: 'pr' }));
    assert.match(problems(f), /name the base: origin's default branch is not known here/);
    f.git('checkout', '-q', '--detach');
    f.d.setPlan(dplan(1, { mode: 'branch' }, { title: 'detached' }));
    assert.match(problems(f), /HEAD is detached/);
    f.git('checkout', '-q', 'main');
    // Warnings: local commits not on the remote base, and gh that cannot act.
    writeFileSync(join(f.project, 'local.txt'), 'l');
    f.git('add', '-A');
    f.git('commit', '-q', '-m', 'local only');
    f.d.setPlan(dplan(1, { mode: 'pr', base: 'main' }));
    let pf = f.d.deliveryPreflight({ fetch: true })!;
    assert.deepEqual(pf.problems, []);
    assert.match(
      pf.warnings.join('\n'),
      /local main is 1 commit ahead of origin\/main: it will not be in the delivery branch/
    );
    gh.mode('authfail');
    pf = f.d.deliveryPreflight({ fetch: true })!;
    assert.match(
      pf.warnings.join('\n'),
      /gh auth status failed: .*not logged into any GitHub hosts.*: nothing will be pushed and no pull request opened; the director commits on the branch here and stops \(gh_unavailable\)/
    );
    useGh('missing');
    pf = f.d.deliveryPreflight({ fetch: true })!;
    assert.match(pf.warnings.join('\n'), /gh was not found .*: nothing will be pushed and no pull request opened/);
  } finally {
    f.cleanup();
  }
});

test('D3: a repository that changes between approval and the first send stops that send for the owner; deliver releases it once fixed', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'branch' }));
    put(f, { 'stray.txt': 'owner was here' });
    await assert.rejects(
      f.d.dispatch('T1', null, f.adapter),
      /delivery is blocked \(preflight\): the working tree is not clean .*stray\.txt.*Nothing was sent\. Once the cause is fixed: \.\/director deliver/
    );
    let t = f.d.task('T1');
    assert.equal(t.state, 'awaiting_owner');
    assert.equal(t.reason, 'delivery_blocked');
    assert.equal(f.adapter.sends.length, 0);
    assert.ok(
      f.d
        .all('inbox')
        .some(
          (e: any) =>
            e.type === 'needs_owner' && e.reason === 'delivery_blocked' && /stray\.txt/.test(JSON.stringify(e.detail))
        )
    );
    assert.throws(() => f.d.retry('T1'), /fix the cause .*\.\/director deliver/);
    assert.match(f.d.brief('T1').next, /delivery is blocked; `\.\/director deliver --status` says why/);
    let st = await f.d.deliver();
    assert.ok(st.blocked, 'still dirty: still blocked');
    assert.equal(f.d.task('T1').state, 'awaiting_owner');
    rmSync(join(f.project, 'stray.txt'));
    st = await f.d.deliver();
    assert.equal(st.blocked, null);
    t = f.d.task('T1');
    assert.equal(t.state, 'ready');
    assert.equal(t.reason, null);
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(f.git('symbolic-ref', '--short', 'HEAD'), f.d.deliveryRecord().branch);
  } finally {
    f.cleanup();
  }
});

// ================================================================== D4, D5: branch and commits
test('D4, D5 (red): mode branch: the branch starts at the local base at the first send; one commit per task with its trailers; an empty task has none; the base never moves', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const h = start(f, dplan(3, { mode: 'branch' }, { title: 'CSV export: add the writer' })),
      before = refs(f),
      rec0 = f.d.deliveryRecord();
    assert.equal(rec0.state, 'pending');
    assert.equal(rec0.branch, `director/csv-export-add-the-writer-${h.slice(0, 8)}`);
    assert.equal(f.git('symbolic-ref', '--short', 'HEAD'), 'main', 'nothing in Git before the first send');
    await work(f, 'T1', { 'src/writer.js': 'export const w = 1;\n' });
    const rec = f.d.deliveryRecord();
    assert.equal(rec.state, 'active');
    assert.equal(rec.base, 'main');
    assert.equal(rec.start, before.main);
    assert.equal(rec.baseAtStart.local, before.main);
    assert.equal(f.git('symbolic-ref', '--short', 'HEAD'), rec.branch);
    assert.equal(
      f.d.get('attempt', f.d.task('T1').executionId).git.branch,
      rec.branch,
      'the send saw the branch it works on'
    );
    assert.equal(
      spawnSync('git', ['config', '--get', `branch.${rec.branch}.merge`], { cwd: f.project }).status,
      1,
      'no upstream: --no-track'
    );
    assert.match(
      f.adapter.sends[0].prompt,
      /The director commits your work after it is verified, so leave Git alone: no commit, stage, branch or push\./
    );
    await review(f, 'T1');
    await settle(f, 'T2', {}); // T2 changes nothing
    await settle(f, 'T3', { 'src/writer.js': 'export const w = 2;\n', 'README.md': 'demo\nwith csv\n' });
    const list = commits(f, 'main');
    assert.deepEqual(
      list.map(c => c.task),
      ['T1', 'T3'],
      'one commit per task with changes; none for T2'
    );
    assert.ok(list.every(c => c.plan === h.slice(0, 12)));
    assert.equal(list[0].subject, 'T1: produce correct result');
    const msg = f.git('log', '-1', '--format=%B', list[0].sha);
    assert.equal(
      msg,
      `T1: produce correct result\n\nChecks: 1 machine checks passed\nReview: checks+review\n\nDirector-Plan: ${h.slice(0, 12)}\nDirector-Task: T1`
    );
    assert.equal(
      f.git('log', '-1', '--format=%an <%ae>', list[0].sha),
      'Owner <owner@example.invalid>',
      "the repository's own identity"
    );
    const st = f.d.deliveryStatus();
    assert.deepEqual(
      st.tasks.map((x: any) => [x.id, !!x.commit, !!x.noChanges]),
      [
        ['T1', true, false],
        ['T2', false, true],
        ['T3', true, false]
      ]
    );
    assert.equal(f.git('status', '--porcelain'), '', 'clean after the last commit');
    assert.deepEqual(refs(f), before, 'main, origin/main and the remote main never moved');
    assert.equal(f.git('show', `${list[1].sha}:src/writer.js`), 'export const w = 2;');
  } finally {
    f.cleanup();
  }
});

test('D5: a long or multi-line goal: the subject stays within 72 characters and the whole goal is in the body', () => {
  const m = G.commitMessage({
    taskId: 'T12',
    goal: 'Rewrite the CSV writer so that quoted fields with embedded newlines round-trip exactly\nand keep the old API.',
    checks: 3,
    review: 'accepted by owner: "fine as is"',
    plan: 'f'.repeat(64)
  });
  const [subject, blank, ...rest] = m.split('\n');
  assert.ok(subject.length <= 72, subject);
  assert.match(subject, /^T12: Rewrite the CSV writer .*…$/);
  assert.equal(blank, '');
  assert.match(
    rest.join('\n'),
    /^Rewrite the CSV writer so that quoted fields with embedded newlines round-trip exactly\nand keep the old API\.\n\nChecks: 3 machine checks passed\nReview: accepted by owner: "fine as is"\n\nDirector-Plan: ffffffffffff\nDirector-Task: T12\n$/
  );
});

test('D4 (red): mode pr: the branch starts at origin/base after a fetch, even when local base is ahead; nothing is pushed before completion', async () => {
  useGh('ok');
  const f = gfix();
  try {
    writeFileSync(join(f.project, 'local.txt'), 'l');
    f.git('add', '-A');
    f.git('commit', '-q', '-m', 'local only, not pushed');
    // The remote moved since the clone: the branch must start from what the remote has now.
    const other = join(f.root, 'other');
    sh(f.root, 'clone', '-q', f.bare, other);
    ident(other);
    writeFileSync(join(other, 'r.txt'), 'r');
    sh(other, 'add', '-A');
    sh(other, 'commit', '-q', '-m', 'remote moved');
    sh(other, 'push', '-q', 'origin', 'main');
    const remoteMain = sh(f.bare, 'rev-parse', 'main'),
      localMain = f.git('rev-parse', 'main');
    start(f, dplan(1, { mode: 'pr', base: 'main' }));
    await work(f, 'T1', { 'a.js': '1' });
    const rec = f.d.deliveryRecord();
    assert.equal(rec.start, remoteMain);
    assert.equal(rec.baseAtStart.remote, remoteMain);
    assert.equal(rec.baseAtStart.local, localMain);
    assert.equal(f.git('rev-parse', 'HEAD'), remoteMain);
    assert.ok(!existsSync(join(f.project, 'local.txt')), 'the unpushed local commit is not in the branch');
    assert.equal(f.git('rev-parse', 'main'), localMain, 'local main untouched');
    assert.equal(
      spawnSync('git', ['config', '--get', `branch.${rec.branch}.merge`], { cwd: f.project }).status,
      1,
      'the remote base is not its upstream'
    );
    assert.equal(sh(f.bare, 'branch', '--list', rec.branch), '', 'not pushed yet');
  } finally {
    f.cleanup();
  }
});

test('D4: a restart after the branch was created but before it was recorded continues on it; it is never created twice', async () => {
  useGh('ok');
  const f = gfix(),
    seen: string[][] = [];
  try {
    start(f, dplan(1, { mode: 'branch' }));
    const rec = f.d.deliveryRecord(),
      main = f.git('rev-parse', 'main');
    // As if the engine stopped right after `git switch -c`: the intent is on record, the result is not.
    f.d.put('delivery', rec.root, {
      ...rec,
      creating: { base: 'main', startRef: 'refs/heads/main', startCommit: main, local: main, remote: null, at: 'x' }
    });
    f.git('switch', '-q', '-c', rec.branch, main);
    G.setGitTrace((x: string[]) => seen.push(x));
    await f.d.dispatch('T1', null, f.adapter);
    assert.ok(!seen.some(x => x[1] === 'switch'), 'no second git switch');
    assert.equal(f.d.deliveryRecord().state, 'active');
    assert.equal(f.d.deliveryRecord().start, main);
    assert.equal(f.adapter.sends.length, 1);
  } finally {
    G?.setGitTrace?.(null);
    f.cleanup();
  }
});

test('D5 (red): the engine stopping between its commit and its record: the commit is adopted, never made twice', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(2, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const rec = f.d.deliveryRecord(),
      sha = rec.tasks.T1.commit;
    assert.ok(sha);
    // The record as it stood after the intent and before the result.
    f.d.put('delivery', rec.root, {
      ...rec,
      head: rec.start,
      dirtyBy: 'T1',
      tasks: { T1: { intent: true, at: 'x', plan: rec.root } }
    });
    f.d.deliveryStep();
    const now = f.d.deliveryRecord();
    assert.equal(now.tasks.T1.commit, sha);
    assert.equal(now.tasks.T1.adopted, true);
    assert.equal(now.head, sha);
    assert.equal(now.dirtyBy, null);
    assert.equal(now.blocked, null);
    assert.equal(commits(f, 'main').length, 1);
    await settle(f, 'T2', { 'b.js': '2' });
    assert.deepEqual(
      commits(f, 'main').map(c => c.task),
      ['T1', 'T2']
    );
    // A commit with the trailers of a task the director was not committing is not adopted: it is someone else's.
    put(f, { 'c.js': '3' });
    f.git('add', '-A');
    f.git('commit', '-q', '-m', `forged\n\nDirector-Plan: ${rec.root.slice(0, 12)}\nDirector-Task: T2`);
    f.d.deliveryStep();
    assert.equal(f.d.deliveryRecord().blocked.cause, 'head_moved');
    assert.match(
      f.d.deliveryRecord().blocked.detail[0],
      /HEAD moved outside the director: [0-9a-f]{12} -> [0-9a-f]{12}/
    );
  } finally {
    f.cleanup();
  }
});

test("D5: only the director's own interrupted commit is adopted: not one naming a task it was not committing, nor one of another plan", async () => {
  useGh('ok');
  // A commit that names a task the director has not started to commit.
  let f = gfix();
  try {
    start(f, dplan(2, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const rec = f.d.deliveryRecord();
    put(f, { 'b.js': '2' });
    f.git('add', '-A');
    f.git('commit', '-q', '-m', `looks like ours\n\nDirector-Plan: ${rec.root.slice(0, 12)}\nDirector-Task: T2`);
    f.d.deliveryStep();
    const now = f.d.deliveryRecord();
    assert.equal(now.blocked?.cause, 'head_moved');
    assert.equal(now.tasks.T2, undefined);
    assert.equal(now.head, rec.head);
  } finally {
    f.cleanup();
  }
  // The director's intent for T1 is on record, but the commit after it carries another plan's hash.
  f = gfix();
  try {
    start(f, dplan(2, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const rec = f.d.deliveryRecord();
    f.git('reset', '-q', '--soft', 'HEAD~1');
    f.git('commit', '-q', '-m', `T1 of another plan\n\nDirector-Plan: ${'0'.repeat(12)}\nDirector-Task: T1`);
    f.d.put('delivery', rec.root, {
      ...rec,
      head: rec.start,
      dirtyBy: 'T1',
      tasks: { T1: { intent: true, at: 'x', plan: rec.root } }
    });
    f.d.deliveryStep();
    const now = f.d.deliveryRecord();
    assert.equal(now.blocked?.cause, 'head_moved');
    assert.equal(now.tasks.T1.commit, undefined, 'not adopted');
  } finally {
    f.cleanup();
  }
});

test('D5: the commit runs outside any transaction of the record: a hook that needs the record (as the relay or a command would) is not locked out', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const hook = join(f.project, '.git', 'hooks', 'pre-commit'),
      db = join(f.root, 'state.sqlite');
    writeFileSync(
      hook,
      `#!/bin/sh\nexec "${process.execPath}" --no-warnings -e "const {DatabaseSync}=require('node:sqlite');const d=new DatabaseSync(process.argv[1]);d.exec('PRAGMA busy_timeout=0');try{d.exec('BEGIN IMMEDIATE');d.exec('ROLLBACK')}catch(e){console.error('record locked during the commit: '+e.message);process.exit(1)}" "${db}"\n`
    );
    chmodSync(hook, 0o755);
    start(f, dplan(1, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    assert.equal(f.d.deliveryRecord().blocked, null, JSON.stringify(f.d.deliveryRecord().blocked));
    assert.deepEqual(
      commits(f, 'main').map(c => c.task),
      ['T1']
    );
  } finally {
    f.cleanup();
  }
});

test('fingerprint (git mode) is the same before and after a commit of the same files', () => {
  const r = repo();
  try {
    writeFileSync(join(r.project, 'a.js'), '1');
    mkdirSync(join(r.project, 'cache'));
    writeFileSync(join(r.project, 'cache', 'x'), 'ignored');
    const before = fingerprint(r.project).hash;
    sh(r.project, 'add', '-A');
    sh(r.project, 'commit', '-q', '-m', 'x');
    assert.equal(fingerprint(r.project).hash, before);
  } finally {
    rmSync(r.root, { recursive: true, force: true });
  }
});

// ================================================================== D6: clean tree before a send
test("D6 (red): another task's unsettled work in the tree makes a send wait; it proceeds after that task settles (accepted, committed with the owner's words)", async () => {
  useGh('ok');
  const f = gfix();
  try {
    const spec = dplan(2, { mode: 'branch' }, { maxRepairs: 0 });
    spec.tasks[1].dependsOn = [];
    start(f, spec);
    await work(f, 'T1', { 'a.js': 'one' });
    await review(f, 'T1', false);
    assert.equal(f.d.task('T1').state, 'awaiting_owner');
    assert.equal(f.d.task('T1').reason, 'repair_limit');
    // v0.13.1 (second verification by the lead): T1 at its repair limit needs no run whatever the owner decides for it, so with the default
    // run limit (the worst case) the runs left are not short and nothing waits for a choice to spend them: 2 left, 2 needed (T2's).
    assert.deepEqual([f.d.runs()!.left, f.d.runs()!.needed, f.d.runs()!.short, f.d.runsHeld()], [2, 2, false, false]);
    assert.throws(() => f.d.spend('go on'), /the runs are not short/);
    const sends = f.adapter.sends.length;
    await assert.rejects(
      f.d.dispatch('T2', null, f.adapter),
      /T1's work is in the project and not settled yet \(awaiting_owner: repair_limit\).*Nothing was sent; wait until T1 has settled/
    );
    assert.equal(f.adapter.sends.length, sends);
    assert.equal(f.d.task('T2').state, 'ready', 'a wait, not a stop');
    assert.ok(!f.d.all('inbox').some((e: any) => e.reason === 'delivery_blocked'));
    // The engine-lead loop waits too, without an error.
    await f.d.tick(f.adapter, { advance: true, notify: 'none' });
    assert.equal(f.adapter.sends.length, sends);
    f.d.accept('T1', 'the empty input never happens here');
    await work(f, 'T2', { 'b.js': 'two' });
    const list = commits(f, 'main');
    assert.deepEqual(
      list.map(c => c.task),
      ['T1']
    );
    assert.match(
      f.git('log', '-1', '--format=%B', list[0].sha),
      /\nReview: accepted by the owner, with the reviewer's finding kept in the director's record\n/
    );
    // What the owner said at `accept` stays in the record: a commit message and a pull request leave this machine.
    assert.doesNotMatch(f.git('log', '-1', '--format=%B', list[0].sha), /never happens here/);
    const body = f.d.prBody();
    assert.match(
      body,
      /### T1: [^\n]*\n- Commit: [0-9a-f]{12}\n[^\n]*\n- Review: accepted by the owner\n- Accepted by the owner with the reviewer's blocking finding kept in the director's record\n/
    );
    assert.doesNotMatch(body, /never happens here/, "the owner's words are not published");
    assert.equal(f.d.task('T2').state, 'reported_done', 'the engine commit before T2 is not a git_changed of T2');
    await review(f, 'T2');
    assert.deepEqual(
      commits(f, 'main').map(c => c.task),
      ['T1', 'T2']
    );
  } finally {
    f.cleanup();
  }
});

test('D6: a repair of the same task goes out with its own work in the tree; the work of all its rounds is one commit', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'branch' }));
    await work(f, 'T1', { 'a.js': 'first try' });
    await review(f, 'T1', false);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    await work(f, 'T1', { 'a.js': 'fixed' });
    await review(f, 'T1');
    const list = commits(f, 'main');
    assert.equal(list.length, 1);
    assert.equal(f.git('show', `${list[0].sha}:a.js`), 'fixed');
  } finally {
    f.cleanup();
  }
});

test('D10 (red): a commit or a branch switch made outside the director between tasks stops the next send; deliver releases it once HEAD is back', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(2, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const ours = f.git('rev-parse', 'HEAD');
    put(f, { 'hand.txt': 'h' });
    f.git('add', '-A');
    f.git('commit', '-q', '-m', 'by hand');
    await assert.rejects(
      f.d.dispatch('T2', null, f.adapter),
      /delivery is blocked \(head_moved\): HEAD moved outside the director: [0-9a-f]{12} -> [0-9a-f]{12}/
    );
    assert.equal(f.d.task('T2').reason, 'delivery_blocked');
    f.git('reset', '-q', '--soft', ours);
    f.git('reset', '-q');
    rmSync(join(f.project, 'hand.txt')); // the owner puts it back
    assert.equal((await f.d.deliver()).blocked, null);
    assert.equal(f.d.task('T2').state, 'ready');
    f.git('switch', '-q', 'main');
    await assert.rejects(
      f.d.dispatch('T2', null, f.adapter),
      /head_moved\): the branch changed outside the director: director\/.* -> main/
    );
  } finally {
    f.cleanup();
  }
});

test("D10: an agent's commit during a task is still git_changed", async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'branch' }));
    await work(f, 'T1', { 'a.js': '1' }, () => {
      f.git('add', '-A');
      f.git('commit', '-q', '-m', 'agent commits');
    });
    const t = f.d.task('T1');
    assert.equal(t.state, 'awaiting_owner');
    assert.equal(t.reason, 'git_changed');
  } finally {
    f.cleanup();
  }
});

// ================================================================== D7: never committed
test('D7 (red): a secret-looking file is never committed: unstaged, blocked with its path; committed once it is gone', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1', 'config/.env': 'TOKEN=1', 'keys/server.key': 'k', 'app/secrets/db.txt': 'x' });
    const rec = f.d.deliveryRecord();
    assert.equal(rec.blocked.cause, 'secret');
    assert.match(
      rec.blocked.detail[0],
      /T1's changes include secret-looking files, which the director never commits: app\/secrets\/db\.txt, config\/\.env, keys\/server\.key/
    );
    assert.equal(commits(f, 'main').length, 0);
    assert.equal(f.git('diff', '--cached', '--name-only'), '', 'nothing left staged');
    assert.ok(existsSync(join(f.project, 'config/.env')), 'and nothing removed from the tree');
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.ok(f.d.all('inbox').some((e: any) => e.type === 'plan_complete'));
    rmSync(join(f.project, 'config'), { recursive: true });
    rmSync(join(f.project, 'keys'), { recursive: true });
    rmSync(join(f.project, 'app'), { recursive: true });
    const st = await f.d.deliver();
    assert.equal(st.blocked, null);
    assert.deepEqual(
      commits(f, 'main').map(c => c.task),
      ['T1']
    );
  } finally {
    f.cleanup();
  }
  for (const p of [
    '.env',
    'a/.env.local',
    'id_rsa',
    'x/cert.pem',
    '.aws/credentials',
    'a/.npmrc',
    'secrets/x',
    'deep/secrets/y',
    'auth.json',
    'credentials-prod.txt'
  ])
    assert.ok(G.secretPath(p), p);
  for (const p of ['.env.example', 'config/.env.sample', 'src/key.js', 'docs/secrets.md', 'monkey.json', 'README.md'])
    assert.ok(!G.secretPath(p), p);
});

test("D7: the secret patterns are the guard's, unchanged", () => {
  const src = readFileSync(join(ROOT, 'templates', 'project-guard', 'director-guard.mjs'), 'utf8');
  const block = /const B = [^\n]+\nconst SECRET = \[[\s\S]*?\n\];/.exec(src)![0];
  const guard: RegExp[] = new Function(block + '\nreturn SECRET;')();
  assert.deepEqual(
    G.SECRET.map((r: RegExp) => r.source + '/' + r.flags),
    guard.map(r => r.source + '/' + r.flags)
  );
});

test('D7, D9 (red): a pre-commit hook that fails blocks delivery with its output, the plan stays complete; deliver commits once the hook passes', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const hook = join(f.project, '.git', 'hooks', 'pre-commit'),
      ran = join(f.root, 'hook-runs'),
      runs = () => (existsSync(ran) ? readFileSync(ran, 'utf8').length : 0);
    writeFileSync(
      hook,
      `#!/bin/sh\necho x >> "${ran}"\nfor i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20 21 22 23 24 25; do echo "lint line $i"; done\nexit 1\n`
    );
    chmodSync(hook, 0o755);
    start(f, dplan(1, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const b = f.d.deliveryRecord().blocked;
    assert.equal(b.cause, 'commit_failed');
    assert.match(b.detail[0], /git commit for T1 failed \(a hook refused it, or signing failed\)/);
    assert.ok(b.detail.includes('lint line 25') && !b.detail.includes('lint line 5'), 'the last 20 lines');
    assert.equal(commits(f, 'main').length, 0);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.ok(f.d.all('inbox').some((e: any) => e.type === 'plan_complete'));
    assert.equal(f.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length, 1);
    const before = runs();
    assert.equal(before, 2, 'the hook ran once');
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(
      f.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length,
      1,
      'one notice per cause'
    );
    assert.equal(runs(), before, 'and the hook is not run again by itself');
    assert.ok((await f.d.deliver()).blocked);
    assert.equal(runs(), before + 2, 'deliver tries again');
    assert.equal(
      f.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length,
      1,
      'the same cause is not told twice'
    );
    writeFileSync(hook, '#!/bin/sh\nexit 0\n');
    assert.equal((await f.d.deliver()).blocked, null);
    assert.deepEqual(
      commits(f, 'main').map(c => c.task),
      ['T1']
    );
  } finally {
    f.cleanup();
  }
});

test('D7: a hook that rewrites files after the commit blocks delivery: what is committed is not all that was verified', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const hook = join(f.project, '.git', 'hooks', 'pre-commit');
    writeFileSync(hook, '#!/bin/sh\necho "formatted" >> README.md\nexit 0\n');
    chmodSync(hook, 0o755);
    start(f, dplan(1, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const rec = f.d.deliveryRecord();
    assert.equal(rec.blocked.cause, 'hook_changed_files');
    assert.match(rec.blocked.detail[0], /a hook changed files.*README\.md/);
    assert.equal(rec.tasks.T1.commit, f.git('rev-parse', 'HEAD'), 'the commit itself is on record');
  } finally {
    f.cleanup();
  }
});

// v0.13.9: the hook rewrites a staged file and stages it again, so the project is clean after the commit and only the commit's tree shows it.
test('D7b: a hook that rewrites a staged file and stages it again stops delivery: the commit holds what nobody verified', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const hook = join(f.project, '.git', 'hooks', 'pre-commit');
    writeFileSync(hook, '#!/bin/sh\necho "// added by hook" >> a.js\ngit add a.js\nexit 0\n');
    chmodSync(hook, 0o755);
    start(f, dplan(1, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const rec = f.d.deliveryRecord(),
      head = f.git('rev-parse', 'HEAD');
    assert.equal(f.git('status', '--porcelain'), '', 'the project is clean, so the check of 0.10.0 sees nothing');
    assert.match(f.git('show', 'HEAD:a.js'), /added by hook/, 'the hook did change the commit');
    assert.equal(rec.blocked?.cause, 'hook_changed_commit');
    assert.match(
      rec.blocked.detail[0],
      new RegExp(`T1 was committed as ${head}, but a hook changed what the commit holds.*: a\\.js\\. The owner decides`)
    );
    assert.equal(rec.tasks.T1.commit, head, 'the commit itself is on record');
  } finally {
    f.cleanup();
  }
});
test('D7c: a hook that changes nothing staged lets delivery go on', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const hook = join(f.project, '.git', 'hooks', 'pre-commit');
    writeFileSync(hook, '#!/bin/sh\necho checked >&2\nexit 0\n');
    chmodSync(hook, 0o755);
    start(f, dplan(1, { mode: 'branch' }));
    await settle(f, 'T1', { 'a.js': '1' });
    assert.equal(f.d.deliveryRecord().blocked, null);
  } finally {
    f.cleanup();
  }
});

test('D6 (red): a task abandoned with its work in the tree: delivery is blocked with the paths; nothing is committed or discarded', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(2, { mode: 'branch' }));
    await work(f, 'T1', { 'a.js': '1' });
    await review(f, 'T1', false);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    f.d.abandon('wrong approach');
    const st = await f.d.deliver();
    assert.equal(st.blocked.cause, 'abandoned_work');
    assert.match(
      st.blocked.detail[0],
      /T1 was abandoned with its work in the project; the director neither commits nor discards it: a\.js/
    );
    assert.equal(commits(f, 'main').length, 0);
    assert.equal(readFileSync(join(f.project, 'a.js'), 'utf8'), '1');
  } finally {
    f.cleanup();
  }
});

// ================================================================== D8, D9: push and pull request
test("D8 (red): mode pr: at completion the branch is pushed to the bare origin and one pull request is opened, with the director's report as its body", async () => {
  const gh = useGh('ok');
  const f = gfix();
  try {
    // v0.12.5: the https URL is rewritten to the lab's ssh spelling of the same repository (a rewrite to the bare path is now push_destination).
    sh(f.project, 'config', `url.${LAB_REMOTE}.insteadOf`, 'https://github.com/acme/demo.git');
    f.git('remote', 'set-url', 'origin', 'https://github.com/acme/demo.git');
    const h = start(f, dplan(2, { mode: 'pr', base: 'main' }, { title: 'Export CSV' })),
      before = refs(f);
    await settle(f, 'T1', { 'a.js': '1' });
    assert.equal(
      sh(f.bare, 'branch', '--list', f.d.deliveryRecord().branch),
      '',
      'nothing pushed before the plan is complete'
    );
    await settle(f, 'T2', { 'b.js': '2' });
    const rec = f.d.deliveryRecord();
    assert.equal(sh(f.bare, 'rev-parse', `refs/heads/${rec.branch}`), rec.head);
    assert.equal(rec.push.head, rec.head);
    const create = gh.calls().filter(c => c.argv[0] === 'pr' && c.argv[1] === 'create');
    assert.equal(create.length, 1);
    const a = create[0].argv,
      at = (k: string) => a[a.indexOf(k) + 1];
    assert.equal(at('--base'), 'main');
    assert.equal(at('--head'), rec.branch);
    assert.equal(at('--title'), 'Export CSV');
    assert.equal(at('--repo'), 'github.com/acme/demo');
    /* v0.13.1 (C5): with its host */ assert.ok(!a.includes('--draft'));
    assert.ok(!at('--body-file').startsWith(f.project), 'the body file is outside the project');
    assert.ok(!existsSync(at('--body-file')), 'and removed afterwards');
    assert.equal(create[0].cwd, f.project);
    const body = create[0].body;
    assert.match(body, new RegExp(`Plan hash: ${h}`));
    assert.match(
      body,
      /### T1: produce correct result\n- Commit: [0-9a-f]{12}\n- Machine checks passed: 1 \(\d+\.\d s\)\n- Review: checks\+review\n- Reviewer advisory \(non-blocking\): a name could be clearer/
    );
    assert.match(body, /Total machine-check time: \d+\.\d s/);
    assert.match(
      body,
      /produced by AI agents under Project Director: each task passed its machine checks and an independent review/
    );
    assert.equal(rec.pr.url, 'https://github.com/acme/demo/pull/42');
    assert.ok(
      gh.calls().some(c => c.argv[0] === 'pr' && c.argv[1] === 'list'),
      'v0.12.4 (A): the open requests of the branch were read first'
    );
    assert.deepEqual(refs(f), before, 'the base never moved, here or on the remote');
    // deliver three times: no commit, no push, no second pull request. v0.12.4 (A): each deliver reads the open requests of the branch once
    // (the recorded one is among them, so it is not read again by its address), and asks gh nothing else.
    const n = gh.calls().length,
      sha = f.git('rev-parse', 'HEAD');
    for (let i = 0; i < 3; i++) {
      const st = await f.d.deliver();
      assert.equal(st.blocked, null);
      assert.equal(st.pr, rec.pr.url);
      assert.equal(st.pushed, true);
    }
    assert.equal(f.git('rev-parse', 'HEAD'), sha);
    assert.deepEqual(
      gh
        .calls()
        .slice(n)
        .map(c => c.argv.slice(0, 3)),
      Array(3).fill(['pr', 'list', '--head']),
      'only the readings asked of gh'
    );
    assert.equal(commits(f, 'main').length, 2);
  } finally {
    f.cleanup();
  }
});

test('D8: draft:true opens a draft; an open pull request for the branch is adopted, not opened again', async () => {
  let gh = useGh('ok');
  let f = gfix();
  try {
    start(f, dplan(1, { mode: 'pr', draft: true }));
    await settle(f, 'T1', { 'a.js': '1' });
    const c = gh.calls().find(x => x.argv[1] === 'create')!;
    assert.ok(c.argv.includes('--draft'));
    assert.equal(c.argv[c.argv.indexOf('--base') + 1], 'main', "the remote's default branch");
    assert.equal(
      c.argv[c.argv.indexOf('--repo') + 1],
      'github.com/acme/demo',
      'v0.12.5: a github.com remote, so the reading and the request name it'
    );
  } finally {
    f.cleanup();
  }
  gh = useGh('exists');
  f = gfix();
  try {
    start(f, dplan(1, { mode: 'pr' }));
    await settle(f, 'T1', { 'a.js': '1' });
    assert.equal(f.d.deliveryRecord().pr.url, 'https://github.com/acme/demo/pull/7');
    assert.ok(!gh.calls().some(x => x.argv[1] === 'create'));
  } finally {
    f.cleanup();
  }
});

test('D9 (red): a push that fails blocks delivery, never the plan; after the fix deliver pushes once and opens one pull request', async () => {
  const gh = useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(2, { mode: 'pr' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const url = f.git('remote', 'get-url', 'origin');
    f.git('remote', 'remove', 'origin');
    await settle(f, 'T2', { 'b.js': '2' });
    // v0.12.4 (A, addendum): with the remote gone the branch on it cannot be read (git ls-remote), so no push is even tried: pr_branch.
    // v0.13.1 (C5): with the remote gone no github.com repository is named, so gh is not asked at all: push_destination, where a push goes
    // could not be read (docs/evidence/v0.13.1/test-changes.md).
    const b = f.d.deliveryRecord().blocked;
    assert.equal(b.cause, 'push_destination');
    assert.match(b.detail[0], /could not read where a push goes/);
    assert.ok(f.d.currentTasks().every((t: any) => t.state === 'verified_done'));
    assert.ok(f.d.all('inbox').some((e: any) => e.type === 'plan_complete'));
    assert.ok(!gh.calls().some(x => x.argv[1] === 'create'));
    let st = await f.d.deliver();
    assert.ok(st.blocked);
    assert.equal(st.pushed, false);
    f.git('remote', 'add', 'origin', url);
    st = await f.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.pushed, true);
    assert.equal(st.pr, 'https://github.com/acme/demo/pull/42');
    for (let i = 0; i < 3; i++) await f.d.deliver();
    assert.equal(gh.calls().filter(x => x.argv[1] === 'create').length, 1);
    assert.equal(commits(f, 'main').length, 2);
    assert.equal(sh(f.bare, 'rev-parse', `refs/heads/${st.branch}`), f.git('rev-parse', 'HEAD'));
  } finally {
    f.cleanup();
  }
});

test('D9: gh pr create failing blocks delivery with its output; the branch is pushed', async () => {
  const gh = useGh('createfail');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'pr' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const b = f.d.deliveryRecord().blocked;
    assert.equal(b.cause, 'pr_failed');
    assert.ok(b.detail.some((l: string) => /Resource not accessible/.test(l)));
    gh.mode('ok');
    const st = await f.d.deliver();
    assert.equal(st.pr, 'https://github.com/acme/demo/pull/42');
    assert.equal(gh.calls().filter(x => x.argv[1] === 'create').length, 2);
  } finally {
    f.cleanup();
  }
});

// v0.12.4 (A): was "the branch is pushed and the owner gets a compare link". Without a working gh nothing can be proven, so nothing is pushed:
// gh_unavailable, with the push command and the compare link for the owner's own act.
test('D8: without gh, or with gh not signed in, nothing is pushed: gh_unavailable gives the push command and a compare link for a github.com remote (https and ssh), none for another', async () => {
  for (const [mode, url, want] of [
    ['missing', 'https://github.com/acme/demo.git', 'https://github.com/acme/demo/compare/main...'],
    ['authfail', 'git@github.com:acme/demo.git', 'https://github.com/acme/demo/compare/main...'],
    ['missing', 'ssh://git@github.com/acme/demo', 'https://github.com/acme/demo/compare/main...'],
    ['missing', null, null]
  ] as any[]) {
    useGh(mode);
    const f = gfix();
    try {
      if (url) {
        sh(f.project, 'config', `url.${LAB_REMOTE}.insteadOf`, url);
        f.git('remote', 'set-url', 'origin', url);
      } else f.git('remote', 'set-url', 'origin', f.bare);
      start(f, dplan(1, { mode: 'pr', base: 'main' }));
      await settle(f, 'T1', { 'a.js': '1' });
      // v0.13.1 (C5): a remote that names no github.com repository is not read through gh: push_destination, whatever gh is, and nothing pushed.
      if (!url) {
        const st = f.d.deliveryStatus();
        assert.equal(st.blocked?.cause, 'push_destination');
        assert.match(st.blocked.detail[0], /not a GitHub repository/);
        assert.equal(st.pushed, false);
        assert.equal(
          sh(f.bare, 'for-each-ref', '--format=%(refname)', 'refs/heads'),
          'refs/heads/main',
          'nothing pushed'
        );
        continue;
      }
      // v0.12.4, second verification: a gh that is there and fails is a failed reading at a relay step (no stop yet); deliver stops at once.
      if (mode === 'authfail') {
        assert.equal(f.d.deliveryStatus().blocked, null);
        await f.d.deliver();
      }
      const st = f.d.deliveryStatus();
      assert.equal(st.blocked?.cause, 'gh_unavailable');
      assert.equal(st.pushed, false);
      assert.equal(st.pr, null);
      const said = st.blocked.detail.join('\n');
      assert.ok(said.includes(`push -u origin refs/heads/${st.branch}:refs/heads/${st.branch}`), said);
      if (want) assert.ok(said.includes(want + st.branch + '?expand=1'), said);
      else assert.match(said, /on the remote's page/);
      assert.equal(
        sh(f.bare, 'for-each-ref', '--format=%(refname)', 'refs/heads'),
        'refs/heads/main',
        'nothing pushed'
      );
    } finally {
      f.cleanup();
    }
  }
  assert.equal(G.compareUrl('https://gitlab.com/a/b.git', 'main', 'x'), null);
});

test('D8 (red): tasks added after completion: committed, pushed again, and the pull request body refreshed', async () => {
  const gh = useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'pr' }));
    await settle(f, 'T1', { 'a.js': '1' });
    const first = f.d.deliveryRecord().push.head;
    const h = f.d.prepareAmendment({
      tasks: [
        {
          id: 'T2',
          goal: 'and more',
          criteria: ['AC1'],
          checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
        }
      ]
    });
    f.d.approve(h);
    await settle(f, 'T2', { 'b.js': '2' });
    const rec = f.d.deliveryRecord();
    assert.notEqual(rec.push.head, first);
    assert.equal(sh(f.bare, 'rev-parse', `refs/heads/${rec.branch}`), rec.head);
    assert.ok(sh(f.bare, 'merge-base', '--is-ancestor', first, rec.head) === '', 'a fast-forward');
    assert.equal(gh.calls().filter(x => x.argv[1] === 'create').length, 1);
    const edit = gh.calls().filter(x => x.argv[1] === 'edit');
    assert.equal(edit.length, 1);
    assert.equal(edit[0].argv[2], 'https://github.com/acme/demo/pull/42');
    assert.match(edit[0].body, /### T2: and more/);
    assert.match(edit[0].body, /first approved as/);
    assert.deepEqual(
      commits(f, 'main').map(c => c.task),
      ['T1', 'T2']
    );
    assert.equal(commits(f, 'main')[1].plan, h.slice(0, 12), 'the hash at commit time');
  } finally {
    f.cleanup();
  }
});

test('D9 (red): deliver --status changes nothing: only reading commands, the same refs, index and record', async () => {
  useGh('ok');
  const f = gfix(),
    seen: string[][] = [];
  try {
    start(f, dplan(2, { mode: 'pr' }));
    await settle(f, 'T1', { 'a.js': '1' });
    put(f, { 'b.js': 'in progress' });
    const snap = () =>
      JSON.stringify({
        refs: f.git('for-each-ref', '--format=%(refname) %(objectname)'),
        head: f.git('rev-parse', 'HEAD'),
        index: createHash('sha256')
          .update(readFileSync(join(f.project, '.git', 'index')))
          .digest('hex'),
        rec: f.d.deliveryRecord()
      });
    const was = snap();
    G.setGitTrace((x: string[]) => seen.push(x));
    const st = f.d.deliveryStatus();
    G.setGitTrace(null);
    assert.equal(snap(), was);
    assert.ok(seen.length);
    for (const x of seen)
      assert.ok(
        x[0] === 'git' &&
          (['rev-parse', 'symbolic-ref', 'config', 'log', 'merge-base'].includes(x[1]) ||
            (x[1] === '--no-optional-locks' && x[2] === 'status')),
        JSON.stringify(x)
      );
    assert.deepEqual(st.tree.changed, ['b.js']);
    assert.equal(st.commits, 1);
  } finally {
    G?.setGitTrace?.(null);
    f.cleanup();
  }
});

// ================================================================== V1
test('V1 (red): every check result carries its wall-clock ms; the brief shows it', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'branch' }));
    await work(f, 'T1', { 'a.js': '1' });
    const e = f.d.get('evidence', f.d.task('T1').checkEvidence);
    assert.ok(e.results.every((r: any) => Number.isInteger(r.ms) && r.ms >= 0));
    assert.ok(f.d.brief('T1').checks.results.every((r: any) => typeof r.ms === 'number'));
    assert.ok(f.d.checkMs('T1') >= 0);
  } finally {
    f.cleanup();
  }
});

// ================================================================== D11: texts and refresh
test('D11 (red): CONSTRAINTS.md names the one exception, the coordinator is told not to touch Git, tool-docs explains delivery, and refresh updates an unedited 0.9.x file', () => {
  const rules = readFileSync(join(ROOT, 'templates', 'manager', 'CONSTRAINTS.md'), 'utf8');
  const two = rules.split('\n').find(l => l.startsWith('2. '))!,
    seven = rules.split('\n').find(l => l.startsWith('7. '))!;
  assert.match(
    two,
    /publishing, Git push, buying, keys, deleting\..*a push and pull request that the approved plan's `delivery` names are done by `\.\/director` itself/
  );
  assert.match(seven, /No agent, the manager included, runs Git/);
  assert.match(rules, /Merging stays the owner's|merging stays the owner's/);
  const docs = readFileSync(join(ROOT, 'templates', 'manager', 'tool-docs.md'), 'utf8');
  assert.match(docs, /## Delivery \(v0\.10\.0\)/);
  assert.match(docs, /`delivery_blocked`/);
  assert.match(docs, /\.\/director deliver/);
  assert.match(docs, /never discards work/);
  assert.match(docs, /never run(s)? `?git`? or `?gh`?/i);
  assert.match(readFileSync(join(ROOT, 'templates', 'manager', 'guides', 'stops.md'), 'utf8'), /\.\/director deliver/); // v0.13.0: delivery blocked is a stop, in its guide
  assert.match(
    readFileSync(join(ROOT, 'templates', 'manager', 'AGENTS.md'), 'utf8'),
    /You never run git or gh yourself/
  );
  const plan = readFileSync(join(ROOT, 'skills', 'director-plan', 'SKILL.md'), 'utf8'),
    setup = readFileSync(join(ROOT, 'skills', 'director-setup', 'SKILL.md'), 'utf8');
  assert.match(plan, /once, at adoption/i);
  assert.match(plan, /notes\.md/);
  assert.match(plan, /full suite runs once, as the checks of the plan's last task/i);
  assert.match(setup, /how long the project's full verification takes/i);
  assert.match(setup, /gh/);
  // The 0.9.x text, rebuilt from this version's by putting back the two points that changed; its hash proves the rebuild is exact.
  const old = rules
    .replace(
      /^2\. .*$/m,
      '2. An action that cannot be undone or that leaves the project: publishing, Git push, buying, keys, deleting.'
    )
    .replace(
      /^7\. .*$/m,
      '7. Nobody writes outside the project folder and the temporary folder. For Claude sessions in a project whose guard is installed (its setup task, `./director guard-task`), the guard refuses it before it happens, together with Git changes, publishing and reading secret files; it reads the command text, so a script that opens files itself is not seen. For other agents it is an instruction only. A file an agent writes in its own temporary or scratch folder is allowed and is not a reason to stop.'
    );
  assert.ok(createHash('sha256').update(old).digest('hex').startsWith('0532d24651a39813'), 'the rebuilt 0.9.x text');
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-c0100-'))),
    m = join(dir, 'm'),
    cli = join(ROOT, 'src', 'cli.ts');
  const run = (...a: string[]) =>
    spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...a], {
      encoding: 'utf8',
      env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
    });
  try {
    assert.equal(run('new', '--dir', m).status, 0);
    writeFileSync(join(m, 'CONSTRAINTS.md'), old);
    assert.equal(run('refresh', '--state', join(m, 'instance', 'state.sqlite')).status, 0);
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), rules);
    assert.equal(existsSync(join(m, 'CONSTRAINTS.md.new')), false);
    writeFileSync(join(m, 'CONSTRAINTS.md'), old + '\n11. Mine.\n');
    assert.equal(run('refresh', '--state', join(m, 'instance', 'state.sqlite')).status, 0);
    assert.match(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), /11\. Mine\./);
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md.new'), 'utf8'), rules);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ================================================================== the command line
test("D2, D3, D9, V1 (red): the command line: warnings at submission, refusal at approval, the report's delivery line and check time, deliver and deliver --status", async () => {
  const l = lab();
  useGh('ok');
  try {
    sh(l.project, 'init', '-q', '-b', 'main');
    ident(l.project);
    sh(l.project, 'add', '-A');
    sh(l.project, 'commit', '-q', '-m', 'start');
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    writeFileSync(
      file,
      JSON.stringify({
        title: 'cli delivery',
        delivery: { mode: 'branch' },
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          {
            id: 'T1',
            goal: 'write it',
            criteria: ['c'],
            checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }]
          }
        ]
      })
    );
    writeFileSync(join(l.project, 'dirty.txt'), 'x');
    let r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    const h = r.stdout.trim();
    assert.match(r.stderr, /WARNING: DECISION for the owner: the director creates branch director\/cli-delivery-/);
    assert.match(
      r.stderr,
      /WARNING: delivery: the working tree is not clean \(1 path: dirty\.txt\).*Approval is refused until this is fixed/
    );
    assert.match(l.director('plan-show').stdout, /WARNING: delivery: the working tree is not clean/);
    r = l.director('approve', '--hash', h, '--owner-said', 'موافق');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /delivery cannot start from this repository; nothing was approved/);
    unlinkSync(join(l.project, 'dirty.txt'));
    r = l.director('approve', '--hash', h, '--owner-said', 'موافق');
    assert.equal(r.status, 0, r.stderr);
    const heard = join(l.root, 'heard.txt'),
      teller = join(l.root, 'tell.js');
    writeFileSync(
      teller,
      `require('fs').appendFileSync(${JSON.stringify(heard)}, JSON.stringify({kind:process.env.DIRECTOR_NOTIFY_KIND,text:process.env.DIRECTOR_NOTIFY_TEXT})+'\\n')`
    );
    assert.equal(
      l.director('notify', '--on', '--command', JSON.stringify([process.execPath, teller]), '--owner-said', 'نبهني')
        .status,
      0
    );
    r = l.director('deliver', '--status');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).state, 'pending');
    assert.equal(l.director('dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    writeFileSync(join(l.project, 'out.txt'), 'made');
    for (const c of [
      ['collect', '--task', 'T1'],
      ['verify', '--task', 'T1'],
      ['collect', '--task', 'T1']
    ]) {
      r = l.director(...c);
      assert.equal(r.status, 0, r.stderr);
    }
    const out = l.director('report').stdout;
    assert.match(out, /التسليم \(قرار المالك\): فرع director\/cli-delivery-[0-9a-f]{8} من main؛ تثبيتات: 1/);
    assert.match(out, /زمن الفحوص الآلية في الخطة: \d+\.\d ث \(T1 \d+\.\d ث\)/);
    r = l.director('watch', '--ticks', '1');
    assert.equal(r.status, 0, r.stderr);
    const told = readFileSync(heard, 'utf8')
      .trim()
      .split('\n')
      .map(x => JSON.parse(x))
      .find((x: any) => x.kind === 'plan_complete');
    assert.match(
      told.text,
      /اكتملت الخطة: 1 من 1 مثبتة\. الفرع: director\/cli-delivery-[0-9a-f]{8}، وفيه 1 تثبيت\./,
      'the plan-complete notice names the branch and its commits'
    );
    r = l.director('deliver');
    assert.equal(r.status, 0, r.stderr);
    const st = JSON.parse(r.stdout);
    assert.equal(st.commits, 1);
    assert.equal(st.tasks[0].id, 'T1');
    assert.ok(st.tasks[0].commit);
    assert.equal(sh(l.project, 'log', '-1', '--format=%(trailers:key=Director-Task,valueonly)').trim(), 'T1');
    writeFileSync(join(l.project, 'hand.txt'), 'x');
    sh(l.project, 'add', '-A');
    sh(l.project, 'commit', '-q', '-m', 'by hand');
    r = l.director('deliver');
    assert.equal(r.status, 1);
    assert.match(JSON.parse(r.stdout).blocked.detail[0], /HEAD moved outside the director/);
    assert.match(l.director('report').stdout, /← التسليم متوقف \(head_moved\): HEAD moved outside the director/);
    r = l.director('deliver', '--status');
    assert.equal(r.status, 1);
    assert.match(l.director('help').stdout, /deliver \[--status\]/);
    assert.match(l.director('help').stdout, /v0\.13\.13/);
  } finally {
    l.cleanup();
  }
});

test("D8 (red): the command line, mode pr: collect pushes and opens the pull request at completion; the owner's notice and the report carry its link", async () => {
  // v0.12.5 (A3): the lab's ssh finds the bare repository beside $LAB_GH_DIR, which the command line's environment takes when lab() is made.
  const far = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0100-far-')));
  process.env.LAB_GH_DIR = join(far, 'gh');
  const gh = useGh('ok'),
    l = lab();
  try {
    const bare = join(far, 'origin.git');
    sh(far, 'init', '-q', '--bare', '-b', 'main', bare);
    sh(l.project, 'init', '-q', '-b', 'main');
    ident(l.project);
    sh(l.project, 'add', '-A');
    sh(l.project, 'commit', '-q', '-m', 'start');
    sh(l.project, 'remote', 'add', 'origin', bare);
    sh(l.project, 'push', '-q', '-u', 'origin', 'main');
    sh(l.project, 'remote', 'set-head', 'origin', 'main');
    // v0.12.5 (A3): the remote has a GitHub identity (the lab's ssh maps it to this bare repository).
    sh(l.project, 'remote', 'set-url', 'origin', LAB_REMOTE);
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    writeFileSync(
      file,
      JSON.stringify({
        title: 'cli pr',
        delivery: { mode: 'pr' },
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          {
            id: 'T1',
            goal: 'write it',
            criteria: ['c'],
            checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }]
          }
        ]
      })
    );
    let r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      r.stderr,
      /DECISION for the owner: when the plan is complete the director pushes director\/cli-pr-[0-9a-f]{8} to origin and opens a pull request against its default branch/
    );
    assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'موافق').status, 0);
    const heard = join(l.root, 'heard.txt'),
      teller = join(l.root, 'tell.js');
    writeFileSync(
      teller,
      `require('fs').appendFileSync(${JSON.stringify(heard)}, JSON.stringify({kind:process.env.DIRECTOR_NOTIFY_KIND,text:process.env.DIRECTOR_NOTIFY_TEXT})+'\\n')`
    );
    assert.equal(
      l.director('notify', '--on', '--command', JSON.stringify([process.execPath, teller]), '--owner-said', 'نبهني')
        .status,
      0
    );
    assert.equal(l.director('dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    writeFileSync(join(l.project, 'out.txt'), 'made');
    for (const c of [
      ['collect', '--task', 'T1'],
      ['verify', '--task', 'T1'],
      ['collect', '--task', 'T1']
    ]) {
      r = l.director(...c);
      assert.equal(r.status, 0, r.stderr);
    }
    const st = JSON.parse(l.director('deliver', '--status').stdout);
    assert.equal(st.pushed, true);
    assert.equal(st.pr, 'https://github.com/acme/demo/pull/42');
    assert.equal(sh(bare, 'rev-parse', `refs/heads/${st.branch}`), sh(l.project, 'rev-parse', 'HEAD'));
    assert.equal(gh.calls().filter(c => c.argv[1] === 'create').length, 1);
    assert.match(
      l.director('report').stdout,
      /التسليم \(قرار المالك\): فرع وطلب دمج director\/cli-pr-[0-9a-f]{8} من origin\/main؛ تثبيتات: 1؛ دُفع: نعم \(عند آخر قراءة \d{4}-\d\d-\d\d \d\d:\d\d UTC\)؛ طلب الدمج: https:\/\/github\.com\/acme\/demo\/pull\/42/
    );
    assert.equal(l.director('watch', '--ticks', '1').status, 0);
    const told = readFileSync(heard, 'utf8')
      .trim()
      .split('\n')
      .map(x => JSON.parse(x))
      .find((x: any) => x.kind === 'plan_complete');
    assert.match(told.text, /اكتملت الخطة: 1 من 1 مثبتة\. طلب الدمج: https:\/\/github\.com\/acme\/demo\/pull\/42/);
    // v0.12.5 (A2): the notice says when GitHub was read: what it says is as of that reading.
    assert.match(told.text, /آخر قراءة لـ GitHub: \d{4}-\d\d-\d\d \d\d:\d\d UTC/);
  } finally {
    l.cleanup();
    rmSync(far, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ added at the second verification (6 December 2026): three mutants
// that survived the first test set (commit another task's unverified work; a forced push; Git writes after the plan was abandoned).
test("D6 (defence): should a settled task ever be seen while another task's unverified work is in the tree, it takes none of it into a commit", async () => {
  useGh('ok');
  const f = gfix();
  try {
    const spec = dplan(2, { mode: 'branch' }, { maxRepairs: 0 });
    spec.tasks[1].dependsOn = [];
    start(f, spec);
    await work(f, 'T1', {});
    await review(f, 'T1', false);
    assert.equal(f.d.task('T1').state, 'awaiting_owner');
    assert.equal(f.d.runsHeld(), false); // v0.13.1 (lead): as in D6 (red), no run is needed for T1
    // T1 left nothing in the project, so T2 may go; its work is then in the tree, reported but not reviewed.
    await work(f, 'T2', { 'b.js': 'two' });
    assert.equal(f.d.task('T2').state, 'reported_done');
    // The engine does not let this happen today: `accept` refuses once the project changed since the review, and no second task is sent
    // while one is running or in review. The state is forced here so that the rule in the reconcile step is held by a test, not by luck.
    await assert.rejects(async () => f.d.accept('T1', 'fine'), /the project changed since the review/);
    (f.d as any).tx(() =>
      (f.d as any).saveTask({
        ...f.d.task('T1'),
        state: 'accepted',
        reason: null,
        quiescent: true,
        acceptance: { reason: 'forced by the test' }
      })
    );
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.deliver();
    assert.equal(commits(f, 'main').length, 0, "T2 is not verified: nothing is committed, under any task's name");
    assert.equal(f.d.deliveryRecord().tasks.T1.empty, true);
    assert.match(f.git('status', '--porcelain'), /b\.js/);
    await review(f, 'T2');
    const list = commits(f, 'main');
    assert.deepEqual(
      list.map(c => c.task),
      ['T2']
    );
    assert.equal(f.git('show', '--name-only', '--format=', list[0].sha), 'b.js');
  } finally {
    f.cleanup();
  }
});

test('D8: a push is never forced: a commit someone else put on the remote branch stays, and delivery is blocked', async () => {
  useGh('ok');
  const f = gfix();
  try {
    start(f, dplan(1, { mode: 'pr', base: 'main' }));
    await work(f, 'T1', { 'a.js': '1' });
    const branch = f.d.deliveryRecord().branch,
      seed = join(f.root, 'seed');
    writeFileSync(join(seed, 'theirs.txt'), 'someone else\n');
    sh(seed, 'add', '-A');
    sh(seed, 'commit', '-q', '-m', 'someone else');
    sh(seed, 'push', '-q', f.bare, `HEAD:refs/heads/${branch}`);
    const theirs = sh(seed, 'rev-parse', 'HEAD');
    await review(f, 'T1');
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.ok(
      f.d.all('inbox').some((e: any) => e.type === 'plan_complete'),
      'the plan is complete all the same'
    );
    // v0.12.4 (A, addendum): the remote branch is read before the first push; someone else's commit there is pr_branch, and no push is tried.
    assert.equal(f.d.deliveryRecord().blocked?.cause, 'pr_branch');
    assert.ok(f.d.deliveryRecord().blocked.detail[0].includes(theirs.slice(0, 12)));
    assert.equal(
      sh(f.bare, 'rev-parse', `refs/heads/${branch}`),
      theirs,
      'the remote branch still holds the other commit'
    );
    await f.d.deliver();
    assert.equal(sh(f.bare, 'rev-parse', `refs/heads/${branch}`), theirs, 'and a retry does not overwrite it either');
    assert.deepEqual(
      commits(f, 'origin/main').map(c => c.task),
      ['T1'],
      'the work is committed here and lost nowhere'
    );
  } finally {
    f.cleanup();
  }
});

test('D5: after the owner abandons the plan the director writes nothing to Git, even for a task verified before', async () => {
  useGh('ok');
  const f = gfix();
  try {
    const hook = join(f.project, '.git', 'hooks', 'pre-commit');
    writeFileSync(hook, '#!/bin/sh\nexit 1\n');
    chmodSync(hook, 0o755);
    const spec = dplan(2, { mode: 'branch' });
    spec.tasks[1].dependsOn = [];
    start(f, spec);
    await settle(f, 'T1', { 'a.js': '1' });
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.equal(f.d.deliveryRecord().blocked?.cause, 'commit_failed');
    assert.equal(commits(f, 'main').length, 0);
    f.d.abandon('the owner stops this plan');
    writeFileSync(hook, '#!/bin/sh\nexit 0\n');
    const head = f.git('rev-parse', 'HEAD');
    await f.d.deliver();
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.git('rev-parse', 'HEAD'), head, 'no commit after the plan was abandoned');
    assert.equal(commits(f, 'main').length, 0);
    assert.equal(readFileSync(join(f.project, 'a.js'), 'utf8'), '1', 'and the work is where it was');
  } finally {
    f.cleanup();
  }
});

test('D8: only an open pull request of this repository is adopted: a merged one, or one from a fork with the same branch name, is not', async () => {
  const f = gfix();
  try {
    // v0.12.4 (A): findPr (gh pr view BRANCH) is gone. The open requests of the branch are listed and G.judge decides: one of this repository
    // to the plan's base, its head on the engine's branch, is adopted; another base is pr_base; a fork's request of the same branch name is
    // pr_branch (0.12.3 ignored it and opened another: the director cannot prove which one a push writes into); a merged one is not listed.
    const head = f.git('rev-parse', 'HEAD'),
      judged = (base: string) => {
        const l = G.listOpenPrs(f.project, 'feat/x', 'acme/demo');
        assert.equal(l.ok, true); // v0.13.1 (C5): gh is asked only with a named repository
        return G.judge({
          branch: 'feat/x',
          base,
          remote: 'origin',
          head,
          recorded: null,
          list: l.value,
          view: null,
          tip: { ok: true, value: null },
          contains: (x: string) => x === head,
          holds: (x: string) => x === head
        });
      };
    useGh('exists');
    const ex = G.listOpenPrs(f.project, 'feat/x', 'acme/demo').value[0];
    assert.equal(ex.url, 'https://github.com/acme/demo/pull/7');
    assert.deepEqual(
      G.judge({
        branch: 'feat/x',
        base: 'main',
        remote: 'origin',
        head: ex.head,
        recorded: null,
        list: [ex],
        view: null,
        contains: () => true,
        holds: () => true
      }),
      { act: 'adopt', pr: ex, was: null }
    );
    assert.equal(judged('staging').cause, 'pr_base', "another base is not the plan's");
    useGh('merged');
    assert.equal(judged('main').act, 'create', 'a merged pull request is history: it is not in the list of open ones');
    useGh('fork');
    assert.equal(judged('main').cause, 'pr_branch', "another repository's request of the same branch name: no proof");
    useGh('ok');
    assert.equal(judged('main').act, 'create');
  } finally {
    f.cleanup();
  }
});
