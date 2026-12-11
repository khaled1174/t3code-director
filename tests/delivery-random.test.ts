// v0.10.0: a randomized test of delivery's reconcile step, on a real repository each run (fast-check drives the engine through random
// sends, repairs, reviews, owner acceptances, failing hooks, a stop between a commit and its record, and `deliver`). The model of
// tests/properties.test.ts has no repository and could not host one cheaply, so delivery is searched here instead. After every step:
//   - HEAD is on the delivery branch, and the base (main, origin/main, the remote's main) never moves;
//   - every commit carries exactly one task's trailer and only that task's files; no task has two commits;
//   - what the record says was committed is in history once, what it says was empty is not there at all;
//   - the engine never discards work: every file an agent wrote is still there with what it wrote;
//   - when no unsettled task owns the tree and nothing is blocked, the tree is clean (after the engine has had its step);
//   - (pr) a complete, unblocked plan is pushed at its last commit, with one pull request.
//   DELIVERY_RUNS=200 node --experimental-strip-types --test tests/delivery-random.test.ts   for a longer search.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fc from 'fast-check';
import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  chmodSync,
  existsSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { Director, SETTLED } from '../src/director.ts';
import { RemoteBoundary, promptContract } from './helpers.ts';

const RUNS = Number(process.env.DELIVERY_RUNS ?? 12);
const scratch = realpathSync(mkdtempSync(join(tmpdir(), 'pd-drand-')));
writeFileSync(join(scratch, 'gitconfig'), '');
process.env.GIT_CONFIG_GLOBAL = join(scratch, 'gitconfig');
process.env.GIT_CONFIG_NOSYSTEM = '1';
const gh = join(scratch, 'gh'),
  ghLog = join(scratch, 'gh.log');
// v0.12.4: the open requests of a branch (gh pr list --head B --state open --json …): the one this stand-in opened (kept beside its log), with
// the remote branch's commit as its head, as gh gives it. A `gh pr view BRANCH` is never asked any more.
writeFileSync(
  gh,
  `#!/usr/bin/env node
const fs=require('fs'),a=process.argv.slice(2),made=process.env.FAKE_GH_LOG+'.pr';fs.appendFileSync(process.env.FAKE_GH_LOG,JSON.stringify(a)+'\\n');
const tip=b=>{try{return require('child_process').execFileSync('git',['ls-remote','origin','refs/heads/'+b],{encoding:'utf8'}).split(String.fromCharCode(9))[0]}catch{return ''}};
if(a[0]==='auth')process.exit(0);if(a[1]==='view'){console.error('no pull requests found');process.exit(1)}
if(a[1]==='list'){const h=a[a.indexOf('--head')+1],p=fs.existsSync(made)?JSON.parse(fs.readFileSync(made,'utf8')):null;
 console.log(JSON.stringify(p&&p.head===h?[{url:p.url,state:'OPEN',headRefName:h,headRefOid:tip(h),isCrossRepository:false,baseRefName:p.base}]:[]));process.exit(0)}
if(a[1]==='create')fs.writeFileSync(made,JSON.stringify({url:'https://github.com/acme/demo/pull/1',head:a[a.indexOf('--head')+1],base:a[a.indexOf('--base')+1]}));
if(a[1]==='create'||a[1]==='edit'){console.log('https://github.com/acme/demo/pull/1');process.exit(0)}process.exit(2);`
);
chmodSync(gh, 0o755);
process.env.DIRECTOR_GH = gh;
process.env.FAKE_GH_LOG = ghLog;
const sh = (cwd: string, ...a: string[]) =>
  execFileSync('git', a, { cwd, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'] }).trim();
const TASKS = ['T1', 'T2', 'T3'];
/** What the runs reached, printed at the end so a search that never reaches a path is seen. */
const seen = { runs: 0, commits: 0, adopted: 0, waits: 0, held: 0, complete: 0, blocked: {} as Record<string, number> };

type Cmd =
  | { k: 'next'; i: number; n: number; pass: boolean }
  | { k: 'work'; i: number; n: number }
  | { k: 'review'; i: number; pass: boolean }
  | { k: 'accept'; i: number }
  | { k: 'hook'; on: boolean }
  | { k: 'deliver' }
  | { k: 'tick' }
  | { k: 'crash' };
const cmd: fc.Arbitrary<Cmd> = fc.oneof(
  // The natural next step of a task (its work, or its review once its checks passed): most sequences then finish tasks, and plans.
  {
    weight: 10,
    arbitrary: fc.record({
      k: fc.constant('next' as const),
      i: fc.integer({ min: 0, max: 2 }),
      n: fc.integer({ min: 0, max: 2 }),
      pass: fc.integer({ min: 0, max: 3 }).map(x => x > 0)
    })
  },
  {
    weight: 5,
    arbitrary: fc.record({
      k: fc.constant('work' as const),
      i: fc.integer({ min: 0, max: 2 }),
      n: fc.integer({ min: 0, max: 2 })
    })
  },
  {
    weight: 5,
    arbitrary: fc.record({ k: fc.constant('review' as const), i: fc.integer({ min: 0, max: 2 }), pass: fc.boolean() })
  },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('accept' as const), i: fc.integer({ min: 0, max: 2 }) }) },
  { weight: 1, arbitrary: fc.record({ k: fc.constant('hook' as const), on: fc.boolean() }) },
  { weight: 1, arbitrary: fc.constant({ k: 'deliver' as const }) },
  { weight: 1, arbitrary: fc.constant({ k: 'tick' as const }) },
  { weight: 1, arbitrary: fc.constant({ k: 'crash' as const }) }
);

async function scenario(mode: 'branch' | 'pr', cmds: Cmd[]) {
  writeFileSync(ghLog, '');
  rmSync(ghLog + '.pr', { force: true });
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-drand-run-'))),
    bare = join(root, 'origin.git'),
    seed = join(root, 'seed'),
    project = join(root, 'project'),
    mgr = join(root, 'm');
  sh(root, 'init', '-q', '--bare', '-b', 'main', bare);
  mkdirSync(seed);
  sh(seed, 'init', '-q', '-b', 'main');
  for (const c of [seed]) {
    sh(c, 'config', 'user.name', 'Owner');
    sh(c, 'config', 'user.email', 'o@example.invalid');
  }
  writeFileSync(join(seed, 'README.md'), 'r\n');
  sh(seed, 'add', '-A');
  sh(seed, 'commit', '-q', '-m', 'init');
  sh(seed, 'push', '-q', bare, 'main');
  sh(root, 'clone', '-q', bare, project);
  sh(project, 'config', 'user.name', 'Owner');
  sh(project, 'config', 'user.email', 'o@example.invalid');
  mkdirSync(mgr);
  const d = new Director(join(root, 'state.sqlite')),
    adapter = new RemoteBoundary(project, mgr);
  d.bind({
    environmentId: 'env',
    projectId: 'p',
    root: project,
    manager: { threadId: 'manager', projectId: 'm', workspace: mgr },
    sessions: [
      { threadId: 'worker', projectId: 'p', workspace: project, role: 'executor', model: 'approved-model' },
      { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer', model: 'approved-review' }
    ]
  });
  d.setHome(root);
  const base = { main: sh(project, 'rev-parse', 'main'), origin: sh(project, 'rev-parse', 'origin/main') };
  const wrote = new Map<string, string>();
  let round = 0;
  const hook = join(project, '.git', 'hooks', 'pre-commit');
  try {
    const h = d.setPlan({
      title: 'random delivery',
      maxRepairs: 1,
      delivery: { mode },
      tasks: TASKS.map(id => ({
        id,
        goal: 'work ' + id,
        criteria: ['AC1'],
        checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
      }))
    } as any);
    d.approve(h);
    const check = (after: string, stepped: boolean) => {
      const rec = d.deliveryRecord();
      if (rec?.state !== 'active') return;
      const where = `${after} (mode ${mode})`;
      assert.equal(sh(project, 'symbolic-ref', '--short', 'HEAD'), rec.branch, `HEAD on the delivery branch, ${where}`);
      assert.equal(sh(project, 'rev-parse', 'main'), base.main, `main unmoved, ${where}`);
      assert.equal(sh(bare, 'rev-parse', 'main'), base.origin, `the remote's main unmoved, ${where}`);
      const list = sh(
        project,
        'log',
        '--format=%H%x1f%(trailers:key=Director-Task,valueonly,separator=%x2c)',
        'main..HEAD'
      )
        .split('\n')
        .filter(Boolean)
        .map(l => {
          const [sha, t] = l.split('\x1f');
          return {
            sha,
            tasks: t
              .split(',')
              .map(x => x.trim())
              .filter(Boolean)
          };
        });
      const per = new Map<string, number>();
      for (const c of list) {
        assert.equal(c.tasks.length, 1, `one task per commit, ${where}`);
        per.set(c.tasks[0], (per.get(c.tasks[0]) ?? 0) + 1);
        const files = sh(project, 'show', '--format=', '--name-only', c.sha).split('\n').filter(Boolean);
        assert.ok(
          files.every(p => p.startsWith(c.tasks[0] + '/')),
          `commit of ${c.tasks[0]} holds only its own files (${files.join(', ')}), ${where}`
        );
      }
      for (const id of TASKS) {
        assert.ok((per.get(id) ?? 0) <= 1, `${id} committed at most once, ${where}`);
        const e = rec.tasks?.[id];
        if (e?.commit) assert.equal(per.get(id), 1, `${id}'s recorded commit is in history once, ${where}`);
        if (e?.empty) assert.equal(per.get(id) ?? 0, 0, `${id} recorded empty has no commit, ${where}`);
      }
      for (const [p, c] of wrote)
        assert.ok(
          existsSync(join(project, p)) && readFileSync(join(project, p), 'utf8') === c,
          `${p} still holds what the agent wrote, ${where}`
        );
      const tasks = d.currentTasks(),
        owner = rec.dirtyBy ? tasks.find((t: any) => t.id === rec.dirtyBy) : null;
      if (
        stepped &&
        !rec.blocked &&
        (!owner || SETTLED.includes(owner.state)) &&
        !d.all('attempt').some((a: any) => ['prepared', 'running', 'unknown'].includes(a.state))
      )
        assert.equal(sh(project, 'status', '--porcelain'), '', `clean when no open task owns the tree, ${where}`);
      if (mode === 'pr' && stepped && !rec.blocked && tasks.every((t: any) => SETTLED.includes(t.state))) {
        assert.equal(rec.push?.head, rec.head, `pushed at its last commit, ${where}`);
        assert.equal(sh(bare, 'rev-parse', `refs/heads/${rec.branch}`), rec.head);
        assert.equal(
          readFileSync(ghLog, 'utf8')
            .split('\n')
            .filter(l => l.includes('"create"')).length,
          1,
          `one pull request, ${where}`
        );
      }
    };
    for (const [n, c0] of cmds.entries()) {
      const id = 'i' in c0 ? TASKS[c0.i] : '',
        label = `step ${n} ${JSON.stringify(c0)}`;
      const c: Cmd =
        c0.k !== 'next'
          ? c0
          : d.task(id).state === 'reported_done'
            ? { k: 'review', i: c0.i, pass: c0.pass }
            : { k: 'work', i: c0.i, n: c0.n };
      let stepped = false;
      if (c.k === 'work') {
        let a: any;
        try {
          a = await d.dispatch(id, null, adapter);
        } catch (e: any) {
          if (/not settled yet/.test(e.message)) seen.waits++;
          if (/delivery is blocked/.test(e.message)) seen.held++;
          check(label, false);
          continue;
        }
        round++;
        for (let j = 0; j < c.n; j++) {
          const p = `${id}/f${j}.txt`,
            v = `${id} round ${round} file ${j}\n`;
          mkdirSync(dirname(join(project, p)), { recursive: true });
          writeFileSync(join(project, p), v);
          wrote.set(p, v);
        }
        adapter.finish(d.get('attempt', a.id), {
          taskId: id,
          attemptId: a.id,
          status: 'reported_done',
          summary: 'done'
        });
        await d.tick(adapter, { collect: true, notify: 'none' });
        stepped = true;
      } else if (c.k === 'review') {
        const t = d.task(id);
        if (t.state !== 'reported_done' || !t.checkEvidence) {
          check(label, false);
          continue;
        }
        let a: any;
        try {
          a = await d.dispatchReview(id, 'review', adapter);
        } catch {
          check(label, false);
          continue;
        }
        const k = promptContract(adapter.sends.at(-1).prompt);
        adapter.finish(
          d.get('attempt', a.id),
          c.pass
            ? {
                taskId: id,
                attemptId: a.id,
                status: 'pass',
                sourceHash: k.sourceHash,
                criteria: { AC1: true },
                findings: []
              }
            : {
                taskId: id,
                attemptId: a.id,
                status: 'fail',
                sourceHash: k.sourceHash,
                criteria: { AC1: false },
                findings: [{ severity: 'blocking', criterion: 'AC1', claim: 'wrong', evidence: 'x:1' }]
              }
        );
        await d.tick(adapter, { collect: true, notify: 'none' });
        stepped = true;
      } else if (c.k === 'accept') {
        try {
          d.accept(id, 'fine as it is');
        } catch {}
      } else if (c.k === 'hook') {
        if (c.on) {
          writeFileSync(hook, '#!/bin/sh\necho refused by the hook\nexit 1\n');
          chmodSync(hook, 0o755);
        } else rmSync(hook, { force: true });
      } else if (c.k === 'deliver') {
        await d.deliver();
        stepped = true;
      } else if (c.k === 'tick') {
        await d.tick(adapter, { collect: true, notify: 'none' });
        stepped = true;
      } else if (c.k === 'crash') {
        // The engine stopped right after its last commit, before writing the result: the record goes back to the intent.
        // Only right after a commit: no task has been sent since (nothing owns the tree), as when the engine stops between the two writes.
        const rec = d.deliveryRecord(),
          last =
            rec?.state === 'active' && !rec.dirtyBy
              ? Object.entries(rec.tasks ?? {}).find(([, e]: any) => e.commit && e.commit === rec.head && !e.adopted)
              : undefined;
        if (last) {
          const parent = sh(project, 'rev-parse', `${rec.head}^`);
          d.put('delivery', rec.root, {
            ...rec,
            head: parent,
            dirtyBy: last[0],
            tasks: { ...rec.tasks, [last[0]]: { intent: true, at: 'x', plan: h } }
          });
          d.deliveryStep();
          stepped = true;
          if (!d.deliveryRecord().blocked)
            assert.equal(
              d.deliveryRecord().tasks[last[0]].commit,
              rec.head,
              'the commit made before the stop is adopted'
            );
        }
      }
      check(label, stepped && !existsSync(hook));
    }
    // The owner removes the hook and runs deliver: whatever settled is committed, and the tree is clean unless an open task owns it.
    rmSync(hook, { force: true });
    await d.deliver();
    check('final deliver', true);
    seen.runs++;
    const rec = d.deliveryRecord();
    seen.commits += Object.values(rec?.tasks ?? {}).filter((e: any) => e.commit).length;
    seen.adopted += Object.values(rec?.tasks ?? {}).filter((e: any) => e.adopted).length;
    if (d.currentTasks().every((t: any) => SETTLED.includes(t.state))) seen.complete++;
    for (const e of d.all('event').filter((e: any) => e.type === 'delivery_blocked'))
      seen.blocked[e.cause] = (seen.blocked[e.cause] ?? 0) + 1;
  } finally {
    d.close();
    rmSync(root, { recursive: true, force: true });
  }
}

test('delivery (randomized, real repositories): one commit per settled task with only its files, base unmoved, nothing discarded, clean when settled', async () => {
  await fc.assert(
    fc.asyncProperty(
      fc.constantFrom('branch' as const, 'pr' as const),
      fc.array(cmd, { minLength: 6, maxLength: 30 }),
      (mode, cmds) => scenario(mode, cmds)
    ),
    { numRuns: RUNS, verbose: 1 }
  );
  console.log('reached:', JSON.stringify(seen));
});
