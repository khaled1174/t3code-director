// v0.13.2 (docs/PLAN-0.13.2.md, A to D; docs/DESIGN-0.13.2.md): no stop outlives its cause. A a delivery stop whose cause the owner removed
// is cleared with a task open also when the reading says "delivered"; the remedy table (every stop, every remedy, every state of the work) is
// generated below, one test per row; a stop that stays for its cause with other facts is told with the new facts; a next try is promised only
// where a step makes it. B the run account counts only runs an agent will be asked to make (the run table, generated below); a shortage is an
// episode with its own notice; the same exits under both leads. C refresh writes only what changes, checks writability, writes beside and
// renames; the install reads exit codes and a machine-readable answer. D brief names every unreadable sub-session; two skill texts. Each
// finding was reproduced red on an untouched 0.13.1 (docs/evidence/v0.13.2/01-red-*.log). Every delivery test asserts the outside world where
// nothing may be written: the engine's own trace of every command (no git push, gh pr create or gh pr edit), the remote branch and each request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync, spawn } from 'node:child_process';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  readdirSync,
  lstatSync,
  readlinkSync,
  renameSync,
  chmodSync,
  statSync,
  existsSync
} from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab, bin } from './cli-lab.ts';
import { fixture, plan, DIRECTION } from './helpers.ts';
import { Director } from '../src/director.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const text = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const CLI = join(ROOT, 'src', 'cli.ts');
const cli = (state: string, ...x: string[]) =>
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', CLI, ...x, '--state', state], {
    encoding: 'utf8',
    env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
  });
const FURNISHED = '.director-furnished.json',
  OLD = 'tests/fixtures/agents-0.12.5.md';
const INSTALL = () => {
  const n = readdirSync(join(ROOT, 'docs', 'install')).find(n => /^install-.*\.sh$/.test(n))!;
  return {
    name: n,
    path: join(ROOT, 'docs', 'install', n),
    sh: readFileSync(join(ROOT, 'docs', 'install', n), 'utf8')
  };
};

// ------------------------------------------------------------------ the delivery lab, as tests/v0.13.1.test.ts drives it
const lab2 = () => import('./delivery-lab.ts');
async function settle(L: any, x: any, id: string, files: Record<string, string> = { [`${id}.txt`]: id }) {
  await L.sendWork(x, id, files);
  await x.d.tick(x.adapter, L.opts);
  await L.sendReview(x, id, true);
  await x.d.tick(x.adapter, L.opts);
}
const PR = (n: number) => `https://github.com/acme/demo/pull/${n}`;
/** A pull-request plan of one task, verified, pushed, and its request #1 opened by the director (to main). */
async function opened(L: any, x = L.labFixture()) {
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
  await settle(L, x, 'T1');
  const rec = x.d.deliveryRecord();
  assert.equal(rec.pr.url, PR(1));
  assert.equal(L.remoteSha(x.root, rec.branch), rec.head);
  return x;
}
const amend = (L: any, x: any, tasks: [string, string[]][]) =>
  x.d.approve(x.d.prepareAmendment({ tasks: tasks.map(([id, dep]) => L.task(id, dep)) }));
/** A task added and held: its send is stopped by the standing stop, and it waits as delivery_blocked. */
async function held(L: any, x: any, id: string, dep: string | null) {
  amend(L, x, [[id, dep ? [dep] : []]]);
  await heldSend(L, x, id);
}
const heldSend = async (L: any, x: any, id: string) => {
  await assert.rejects(L.sendWork(x, id, { [`${id}.txt`]: id }), /delivery is blocked/);
  assert.equal(x.d.task(id).reason, 'delivery_blocked');
};
const heldReview = async (L: any, x: any, id: string) => {
  await assert.rejects(L.sendReview(x, id, true), /delivery is blocked/);
  assert.equal(x.d.task(id).reason, 'delivery_blocked');
};
const world = (L: any, x: any) =>
  JSON.stringify({
    branch: L.remoteSha(x.root, x.d.deliveryRecord().branch),
    main: L.remoteSha(x.root, 'main'),
    prs: L.prs(x.root).map((p: any) => [p.number, p.head, p.base, p.state, sha(p.body)])
  });
/** Every command the engine ran during `fn`, from its own trace; `writes` keeps the ones that write to the remote. */
async function traced(fn: () => Promise<unknown>): Promise<{ all: string[][]; writes: string[] }> {
  const G: any = await import('../src/delivery.ts'),
    all: string[][] = [];
  G.setGitTrace((a: string[]) => {
    all.push(a);
  });
  try {
    await fn();
  } finally {
    G.setGitTrace(null);
  }
  return {
    all,
    writes: all
      .filter(
        a =>
          (a[0] === 'git' && a.includes('push')) ||
          (a[0] === 'gh' && a[1] === 'pr' && ['create', 'edit'].includes(a[2]))
      )
      .map(a => a.slice(0, 3).join(' '))
  };
}
/** The owner's deliver with a task open: nothing is written anywhere; the stop it leaves (null when none) and the held task's state. */
async function deliverOpen(L: any, x: any, id: string) {
  const before = world(L, x);
  let st: any;
  const t = await traced(async () => {
    st = await x.d.deliver();
  });
  assert.deepEqual(t.writes, [], 'a task open: nothing written');
  assert.equal(world(L, x), before, 'the remote and the requests as they were');
  return { st, t, task: x.d.task(id) };
}
/** The CLI's three readings of one record: report, deliver and deliver --status, with their exit codes. */
function three(x: any) {
  x.d.close();
  try {
    return {
      report: cli(x.state, 'report'),
      deliver: cli(x.state, 'deliver'),
      status: cli(x.state, 'deliver', '--status')
    };
  } finally {
    x.d = new Director(x.state);
  }
}

// ================================================================== A.1: a reading that says "delivered" clears the stop, with a task open
// The review: a request at the wrong base was retargeted to the plan's base and merged at the last commit the engine verified. With a task
// open the engine read it, recorded that the delivery was made, and kept the stop: `verify` refused, report said both "merged" and "stopped".
test("A1: pr_base with a task open, the request retargeted and merged at the engine's head: deliver clears the stop and the held send goes out; report, deliver and deliver --status agree", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    await x.d.deliver();
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'pr_base');
    await held(L, x, 'T2', 'T1');
    L.setBase(x.root, 1, 'main');
    L.mergePr(x.root, 1);
    const r = await deliverOpen(L, x, 'T2');
    assert.equal(r.st.prDelivered, true, "the reading: merged into main, holding the engine's head");
    assert.equal(r.st.blocked, null, `delivered: the stop is gone (${JSON.stringify(r.st.blocked)?.slice(0, 200)})`);
    assert.equal(x.d.task('T2').reason, null, 'T2 given back');
    const c = three(x);
    assert.equal(c.deliver.status, 0, c.deliver.stdout);
    assert.equal(c.status.status, 0);
    assert.equal(c.report.status, 0);
    assert.doesNotMatch(c.report.stdout, /التسليم متوقف/, 'the report says one thing');
    assert.match(c.report.stdout, /مدموج في main/);
    const n = x.adapter.sends.length;
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    assert.equal(x.adapter.sends.length, n + 1, 'the held send goes out');
  } finally {
    x.cleanup();
  }
});
test("A1: pr_closed with a task reported, the request reopened and merged at the engine's head: deliver clears the stop and the held review goes out", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    amend(L, x, [['T2', ['T1']]]);
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.task('T2').state, 'reported_done');
    L.closePr(x.root, 1);
    assert.equal((await x.d.deliver()).blocked?.cause, 'pr_closed');
    await heldReview(L, x, 'T2');
    L.reopenPr(x.root, 1);
    L.mergePr(x.root, 1);
    const r = await deliverOpen(L, x, 'T2');
    assert.equal(r.st.blocked, null, 'delivered: the stop is gone');
    assert.equal(x.d.task('T2').state, 'reported_done');
    const n = x.adapter.sends.length;
    await L.sendReview(x, 'T2', true);
    assert.equal(x.adapter.sends.length, n + 1, 'the held review goes out');
  } finally {
    x.cleanup();
  }
});
// A guard: pr_merged with work still to come stays (0.13.1 kept it, and keeps it).
test('A1 (guard): pr_merged, with work still to come, stays through a reading with a task open', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.mergePr(x.root, 1);
    amend(L, x, [['T2', ['T1']]]);
    await settle(L, x, 'T2');
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'pr_merged');
    await held(L, x, 'T3', 'T2');
    const r = await deliverOpen(L, x, 'T3');
    assert.equal(r.st.blocked?.cause, 'pr_merged');
    assert.equal(x.d.task('T3').reason, 'delivery_blocked');
  } finally {
    x.cleanup();
  }
});

// ================================================================== A.4: the same cause with other facts is told as it is now
test('A4: with a task open, a stop that stays for its cause but whose facts changed is rewritten from this reading; the same facts are not written again', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    await x.d.deliver();
    const first = x.d.deliveryRecord().blocked;
    assert.equal(first.cause, 'pr_base');
    assert.match(first.detail[0], /targets staging/);
    await held(L, x, 'T2', 'T1');
    L.setBase(x.root, 1, 'release-candidate');
    const r = await deliverOpen(L, x, 'T2');
    assert.equal(r.st.blocked?.cause, 'pr_base');
    assert.match(r.st.blocked.detail[0], /targets release-candidate/, 'the sentence says the base as read now');
    assert.doesNotMatch(r.st.blocked.detail[0], /staging/);
    assert.equal(x.d.task('T2').reason, 'delivery_blocked', 'still held: the cause stands');
    const events = () => x.d.all('event').filter((e: any) => e.type === 'delivery_blocked').length,
      n = events(),
      rec = JSON.stringify(x.d.deliveryRecord().blocked);
    const again = await deliverOpen(L, x, 'T2');
    assert.equal(events(), n, 'the same facts are not written again');
    assert.equal(JSON.stringify(again.st.blocked), rec);
    const c = three(x);
    assert.match(c.report.stdout, /release-candidate/);
    assert.doesNotMatch(c.report.stdout, /targets staging/);
  } finally {
    x.cleanup();
  }
});

// ================================================================== A.5: a next try is shown only while a step will make it
test('A5: a description owed after a failed reading: past the time shown, the next relay step reads (or nothing was promised)', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    let clock = Date.now();
    x.d.now = () => clock;
    amend(L, x, [['T2', ['T1']]]);
    L.authFail(x.root, true);
    L.refuseViews(x.root, 1000, 'exit1');
    await settle(L, x, 'T2');
    const st = x.d.deliveryStatus(),
      next = st.owed?.nextTry ?? st.prBodyBehind?.nextTry;
    assert.equal(st.blocked, null);
    assert.ok(next, `a next try is promised: ${JSON.stringify(st.owed)}`);
    for (let i = 0; i < 2; i++) {
      clock = Date.parse(next) + 1000 + i * 1000;
      const t = await traced(() => x.d.tick(x.adapter, L.opts)),
        now = x.d.deliveryStatus(),
        shown = now.owed?.nextTry ?? now.prBodyBehind?.nextTry;
      assert.ok(
        t.all.some(a => a[0] === 'gh' && a[1] === 'pr' && a[2] === 'list') || !shown || Date.parse(shown) > clock,
        `cycle ${i + 1}: past ${next}, nothing read and ${shown} still shown`
      );
    }
  } finally {
    x.cleanup();
  }
});

// ================================================================== B: the run account
const finishRun = (f: any, over: any = {}) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', ...over });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const contractOf = (f: any) => {
  const l = String(f.adapter.sends.at(-1).prompt).split('\n');
  return JSON.parse(l[l.indexOf('<task>') + 1]);
};
const review = (f: any, status: 'pass' | 'fail' | 'inconclusive') => {
  const a = f.d.all('attempt').at(-1),
    c = contractOf(f);
  f.adapter.finish(
    a,
    status === 'pass'
      ? {
          taskId: a.taskId,
          attemptId: a.id,
          status,
          sourceHash: c.sourceHash,
          criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
          findings: []
        }
      : status === 'fail'
        ? {
            taskId: a.taskId,
            attemptId: a.id,
            status,
            sourceHash: c.sourceHash,
            criteria: { AC1: false },
            findings: [
              { severity: 'blocking', criterion: 'AC1', claim: 'wrong', evidence: 'a.js:1', challenge: 'ran it' }
            ]
          }
        : {
            taskId: a.taskId,
            attemptId: a.id,
            status,
            sourceHash: c.sourceHash,
            criteria: { AC1: false },
            findings: 'could not verify'
          }
  );
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const viaCli = (f: any, ...args: string[]) => {
  f.d.close();
  try {
    return cli(join(f.root, 'state.sqlite'), ...args);
  } finally {
    f.d = new Director(join(f.root, 'state.sqlite'));
  }
};
const free = (n: number, over: any = {}) => ({
  ...plan(n),
  tasks: plan(n).tasks.map((t: any) => ({ ...t, dependsOn: [], ...over }))
});

// B.1, the review: a local checker crashed on a task verified by its checks alone; report said no run was left and abandoning the plan was the
// exit; with the checker back the task finished without another run.
test('B1: a task verified by its checks alone, stopped at its checks, needs no run: no shortage, and with the checker back it finishes on its checks', async () => {
  const f = fixture();
  try {
    const checker = join(f.root, 'checker.sh');
    f.d.approve(
      f.d.setPlan({
        ...plan(1),
        maxRuns: 1,
        tasks: [{ ...plan(1).tasks[0], review: 'checks', checks: [{ id: 'AC1', argv: [checker] }] }]
      })
    );
    await f.d.dispatch('T1', null, f.adapter);
    await finishRun(f);
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.equal(f.d.task('T1').reason, 'check_environment');
    assert.equal(f.d.task('T1').resumePhase, 'checks');
    assert.deepEqual(f.d.runs(), { max: 1, used: 1, left: 0, needed: 0, short: false }, 'its checks are not a run');
    const r = viaCli(f, 'report');
    assert.doesNotMatch(r.stdout, /لا يكفي/, `no shortage in the report:\n${r.stdout}`);
    writeFileSync(checker, '#!/bin/sh\nexit 0\n', { mode: 0o755 });
    f.d.retry('T1');
    await f.d.runChecks('T1', f.adapter);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.equal(f.d.runs()!.used, 1, 'no other run');
  } finally {
    f.cleanup();
  }
});
// B.1, the review: two runs left, three "needed", the start held, and both tasks finished in two runs. A task verified by its checks alone,
// stopped at its execution, needs one run (its execution), not two.
test('B1: two tasks verified by their checks alone, one stopped at its execution: two runs left, two needed, nothing held, both finish in two', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...free(2, { review: 'checks' }), maxRuns: 3 }));
    await f.d.dispatch('T1', null, f.adapter);
    {
      const a = f.d.all('attempt').at(-1);
      f.adapter.finish(a, null, 'failed');
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    }
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.equal(f.d.task('T1').resumePhase, 'execute');
    assert.deepEqual(f.d.runs(), { max: 3, used: 1, left: 2, needed: 2, short: false });
    assert.equal(f.d.runsHeld(), false, 'nothing held');
    f.d.retry('T1');
    await f.d.dispatch('T1', null, f.adapter);
    await finishRun(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    await f.d.dispatch('T2', null, f.adapter);
    await finishRun(f);
    assert.equal(f.d.task('T2').state, 'verified_done');
    assert.equal(f.d.runs()!.used, 3);
  } finally {
    f.cleanup();
  }
});

// B.2: with no run left and a step that spends none still to do, the report says that step, not "abandon".
test("B2: no run left, a task's checks still to run again: the report and the decision name that step before any exit", async () => {
  const f = fixture();
  try {
    const checker = join(f.root, 'checker.sh');
    f.d.approve(
      f.d.setPlan({
        ...free(2),
        maxRuns: 3,
        tasks: [{ ...free(2).tasks[0], review: 'checks', checks: [{ id: 'AC1', argv: [checker] }] }, free(2).tasks[1]]
      })
    );
    await f.d.dispatch('T1', null, f.adapter);
    await finishRun(f);
    assert.equal(f.d.task('T1').reason, 'check_environment');
    for (const id of ['spent-1', 'spent-2'])
      f.d.put('attempt', id, {
        id,
        planHash: f.d.get('plan').hash,
        taskId: 'T2',
        kind: 'execute',
        threadId: 'worker',
        state: 'terminal',
        outcome: 'failed'
      });
    const runs = f.d.runs()!;
    assert.equal(runs.left, 0);
    assert.equal(runs.short, true, 'T2 still needs its runs');
    const r = viaCli(f, 'report');
    assert.match(
      r.stdout,
      /خطوة لا تصرف تشغيلًا[^\n]*retry --task T1/,
      `the report names the step that spends no run:\n${r.stdout}`
    );
    assert.ok(
      r.stdout.indexOf('retry --task T1') < r.stdout.indexOf('abandon --reason'),
      `before the exits:\n${r.stdout}`
    );
    assert.match(f.d.runsSaid(), /a step that spends no run is still to do: `\.\/director retry --task T1`/);
    assert.match(f.d.brief('T1').next, /retry --task T1/);
  } finally {
    f.cleanup();
  }
});
// B.3, the review: after a shortage that ended (the owner accepted a task) and a second that began (an inconclusive review), the engine waited
// again and gave no second notice.
async function untilQuiet(f: any, act: () => Promise<void> | void) {
  for (let i = 0; i < 12; i++) {
    const n = f.d.all('attempt').length;
    await f.d.tick(f.adapter, { advance: true, notify: 'exceptions' });
    if (f.d.all('attempt').length === n) return;
    await act();
  }
}
test('B3: a shortage is an episode: one that ended and one that began again each tell the owner once', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...free(3), maxRuns: 7 }));
    f.d.setOwnerNotify({ on: true, argv: ['true'] }, 'tell me');
    const tick = () => f.d.tick(f.adapter, { advance: true, notify: 'exceptions' });
    await tick();
    await finishRun(f);
    await tick();
    assert.ok(f.d.task('T1').checkEvidence);
    await tick();
    await review(f, 'fail');
    assert.equal(f.d.task('T1').state, 'needs_fix');
    assert.deepEqual(f.d.runs(), { max: 7, used: 2, left: 5, needed: 6, short: true });
    for (let i = 0; i < 3; i++) await tick();
    const notices = () => f.d.all('inbox').filter((e: any) => e.reason === 'runs_short');
    assert.equal(notices().length, 1, 'the first episode, told once');
    assert.equal(f.d.owedToOwner().filter((e: any) => e.reason === 'runs_short').length, 1);
    for (const e of f.d.owedToOwner()) f.d.markOwnerNotified(e.id, 'sent');
    f.d.accept('T1', 'take it as it is');
    assert.equal(f.d.runs()!.short, false, 'the shortage ended');
    await tick();
    assert.equal(f.d.task('T2').state, 'running', 'the engine sends again');
    await finishRun(f);
    await tick();
    await tick();
    await review(f, 'inconclusive');
    await tick();
    await review(f, 'inconclusive');
    assert.equal(f.d.task('T2').reason, 'review_inconclusive');
    assert.equal(f.d.runs()!.short, true, 'a second shortage');
    assert.ok(f.d.runs()!.left > 0);
    for (let i = 0; i < 3; i++) await tick();
    assert.equal(notices().length, 2, 'the second episode noted itself');
    assert.equal(
      f.d.owedToOwner().filter((e: any) => e.reason === 'runs_short').length,
      1,
      'and the owner is told of it once'
    );
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'runs_short_held').length, 2);
  } finally {
    f.cleanup();
  }
});
// B.3, the review: a notice already queued reached the notify command saying the plan was waiting after the owner had recorded spend.
test('B3: a notice whose episode ended is not sent, and that is recorded', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...plan(2), maxRuns: 4 }));
    f.d.setOwnerNotify({ on: true, argv: ['true'] }, 'tell me');
    await f.d.dispatch('T1', null, f.adapter);
    await finishRun(f);
    f.d.put('attempt', 'spent-earlier', {
      id: 'spent-earlier',
      planHash: f.d.get('plan').hash,
      taskId: 'T1',
      kind: 'execute',
      threadId: 'worker',
      state: 'terminal',
      outcome: 'failed'
    });
    assert.equal(f.d.runsHeld(), true);
    await f.d.tick(f.adapter, { advance: true, notify: 'exceptions' });
    const queued = f.d.owedToOwner().filter((e: any) => e.reason === 'runs_short');
    assert.equal(queued.length, 1, 'queued');
    f.d.spend('spend what is left');
    assert.deepEqual(
      f.d.owedToOwner().filter((e: any) => e.reason === 'runs_short'),
      [],
      'not handed to the notify command'
    );
    assert.equal(f.d.get('inbox', queued[0].id).ownerNotified, 'ended', 'recorded: its episode ended');
  } finally {
    f.cleanup();
  }
});

// B.4, the review: with the last run spent on a review that failed with a blocking finding, accept stayed possible under the manager's lead and
// not under the engine's, which moved the task to run_limit at once.
test("B4: the last run spent on a failed review: accept is offered and taken under the engine's lead as under the manager's", async () => {
  for (const lead of ['manager', 'manager who sends anyway', 'engine']) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan({ ...plan(1), maxRuns: 2 }));
      await f.d.dispatch('T1', null, f.adapter);
      await finishRun(f);
      await f.d.dispatchReview('T1', 'review', f.adapter);
      await review(f, 'fail');
      assert.equal(f.d.runs()!.left, 0);
      assert.match(f.d.brief('T1').next, /\.\/director accept --task T1/, `${lead}: accept is the move offered`);
      if (lead === 'engine') {
        await f.d
          .tick(f.adapter, { advance: true, notify: 'none' })
          .catch((e: any) => assert.match(e.message, /run limit exhausted/));
        assert.equal(f.d.task('T1').reason, 'run_limit', "the engine's lead meets the limit");
      }
      if (lead === 'manager who sends anyway')
        await assert.rejects(
          f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.repair() }),
          /run limit exhausted/
        );
      const r = viaCli(f, 'report');
      assert.match(r.stdout, /accept --task T1/, `${lead}: the report offers accept\n${r.stdout}`);
      assert.equal(f.d.accept('T1', 'good enough'), 'findings', `${lead}: accept is taken`);
      assert.equal(f.d.task('T1').state, 'accepted');
    } finally {
      f.cleanup();
    }
  }
});

// ================================================================== C: refresh and the install
/** Every file under a folder with its bytes' hash and mode (the record's own folder left out). */
function tree(dir: string, skip = ['instance']): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n),
        r = relative(dir, p);
      if (skip.includes(r)) continue;
      const s = lstatSync(p);
      if (s.isSymbolicLink()) out[r] = `link to ${readlinkSync(p)}`;
      else if (s.isDirectory()) {
        out[r + '/'] = 'folder';
        walk(p);
      } else out[r] = `${sha(readFileSync(p))}:${(s.mode & 0o777).toString(8)}`;
    }
  };
  walk(dir);
  return out;
}
/** The same, with each file's time: what a refresh that touches nothing leaves as it was. */
function times(dir: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const k of Object.keys(tree(dir))) {
    const s = lstatSync(join(dir, k));
    out[k] = `${s.mtimeMs}:${(s.mode & 0o777).toString(8)}`;
  }
  return out;
}
function as0125(mgr: string) {
  const oldAgents = text(OLD),
    oldRun = text('tests/fixtures/director-run-0.12.5.md'),
    recFile = join(mgr, FURNISHED),
    rec = JSON.parse(readFileSync(recFile, 'utf8'));
  writeFileSync(join(mgr, 'AGENTS.md'), oldAgents);
  writeFileSync(join(mgr, 'CLAUDE.md'), oldAgents);
  writeFileSync(join(mgr, '.claude/skills/director-run/SKILL.md'), oldRun);
  rmSync(join(mgr, 'guides'), { recursive: true, force: true });
  for (const k of Object.keys(rec)) if (k.startsWith('guides/')) delete rec[k];
  Object.assign(rec, {
    'AGENTS.md': sha(oldAgents),
    'CLAUDE.md': sha(oldAgents),
    '.claude/skills/director-run/SKILL.md': sha(oldRun)
  });
  writeFileSync(recFile, JSON.stringify(rec, null, 1) + '\n');
}
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

// C.1, the review: on a manager already current, refresh --check said nothing was to be written and refresh rewrote identical files (new
// times) and failed on an identical read-only one.
test('C1: on a current manager refresh touches nothing (times and modes as they were), twice; an identical read-only file is left as it is', async () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    chmodSync(join(l.mgr, 'AGENTS.md'), 0o444);
    const before = times(l.mgr);
    await pause(30);
    const c = l.director('refresh', '--check');
    assert.equal(c.status, 0);
    assert.match(c.stdout, /nothing to write/);
    for (let i = 0; i < 2; i++) {
      const r = l.director('refresh');
      assert.equal(r.status, 0, `refresh ${i + 1}: ${r.stderr}`);
      assert.deepEqual(times(l.mgr), before, `refresh ${i + 1} wrote nothing`);
      await pause(30);
    }
  } finally {
    chmodSync(join(l.mgr, 'AGENTS.md'), 0o644);
    l.cleanup();
  }
});
// C.2, the review: a read-only instruction file passed refresh --check; refresh then wrote two guides, a skill and a copy of the owner's edit,
// failed, and left the old index.
test('C2: a read-only file that must change is a conflict: refresh --check names it with what to do, and refresh writes nothing', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    writeFileSync(join(l.mgr, 'tool-docs.md'), "the owner's edit\n");
    chmodSync(join(l.mgr, 'AGENTS.md'), 0o444);
    const before = tree(l.mgr),
      c = l.director('refresh', '--check');
    assert.equal(c.status, 1, `the check refuses:\n${c.stdout}`);
    assert.match(c.stdout, /- AGENTS\.md: [^\n]*cannot be written/);
    assert.match(c.stdout, /chmod u\+w/);
    const r = l.director('refresh');
    assert.notEqual(r.status, 0);
    assert.match(r.stderr, /- AGENTS\.md: [^\n]*cannot be written/);
    assert.deepEqual(tree(l.mgr), before, "nothing was written: no guide, no skill, no copy of the owner's edit");
  } finally {
    try {
      chmodSync(join(l.mgr, 'AGENTS.md'), 0o644);
    } catch {}
    l.cleanup();
  }
});
// C.3: each write is made beside its target and renamed into place; when a write fails before the renames begin, what was written beside is
// removed and no target has changed.
test('C3: a write that fails before the renames begin leaves every target as it was and nothing beside it', async () => {
  const F: any = await import('../src/furnish.ts'),
    l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    writeFileSync(join(l.mgr, 'README.md'), 'an older readme\n');
    const before = tree(l.mgr);
    const writer = {
      mkdir: (p: string) => mkdirSync(p, { recursive: true }),
      write: (p: string, d: any) => {
        if (/README\.md/.test(relative(l.mgr, p))) throw new Error('ENOSPC: no space left on device');
        writeFileSync(p, d);
      },
      rename: (a: string, b: string) => renameSync(a, b),
      chmod: (p: string, m: number) => chmodSync(p, m),
      remove: (p: string) => rmSync(p, { force: true })
    };
    assert.throws(() => F.furnish(l.mgr, ROOT, writer), /ENOSPC/);
    const after = tree(l.mgr);
    for (const k of Object.keys(after)) if (!(k in before)) assert.ok(k.endsWith('/'), `${k} left behind`);
    for (const [k, v] of Object.entries(before)) assert.equal(after[k], v, `${k} changed`);
  } finally {
    l.cleanup();
  }
});
test('C3: a file replaced by refresh keeps its mode; the command gets 0755; nothing is left beside any file', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    chmodSync(join(l.mgr, 'AGENTS.md'), 0o600);
    writeFileSync(join(l.mgr, 'director'), '#!/bin/sh\nexit 9\n');
    chmodSync(join(l.mgr, 'director'), 0o700);
    const r = cli(join(l.mgr, 'instance', 'state.sqlite'), 'refresh');
    assert.equal(r.status, 0, r.stderr); // by path: this ./director no longer runs
    assert.equal(readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'), text('templates/manager/AGENTS.md'));
    assert.equal(statSync(join(l.mgr, 'AGENTS.md')).mode & 0o777, 0o600, "the owner's mode kept");
    assert.equal(statSync(join(l.mgr, 'director')).mode & 0o777, 0o755);
    assert.deepEqual(
      Object.keys(tree(l.mgr)).filter(k => k.includes('.refresh-')),
      [],
      'no file left beside'
    );
  } finally {
    l.cleanup();
  }
});
// C.4: the install decides from exit codes and an answer made to be read by a program.
test('C4: refresh --check --json answers on standard output for a program: conflicts and changes; a Node warning on standard error changes nothing', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    const state = join(l.mgr, 'instance', 'state.sqlite'),
      node = spawnSync(
        process.execPath,
        ['--experimental-strip-types', CLI, 'refresh', '--check', '--json', '--state', state],
        { encoding: 'utf8', env: { ...process.env, NODE_OPTIONS: '--trace-warnings' } }
      );
    assert.equal(node.status, 0, node.stderr);
    const j = JSON.parse(node.stdout);
    assert.deepEqual(j.conflicts, []);
    assert.ok(
      j.changes.some((c: string) => c.startsWith('replace AGENTS.md')),
      JSON.stringify(j)
    );
    assert.equal(l.director('refresh').status, 0);
    const again = JSON.parse(
      spawnSync(
        process.execPath,
        ['--experimental-strip-types', '--no-warnings', CLI, 'refresh', '--check', '--json', '--state', state],
        { encoding: 'utf8' }
      ).stdout
    );
    assert.deepEqual(again, { conflicts: [], changes: [] });
  } finally {
    l.cleanup();
  }
});
test("C4: the install reads the check by its exit code and its JSON, never the text after 2>&1, and runs the package's own refresh by path", () => {
  const { sh } = INSTALL();
  assert.doesNotMatch(sh, /"\$RC:\$OUT"/, 'no decision from the exit code and the text joined');
  assert.doesNotMatch(sh, /refresh --check[^\n]*2>&1/, 'standard error is never parsed');
  assert.match(sh, /refresh --check --json/);
  assert.match(
    sh,
    /node --experimental-strip-types --no-warnings "\$PKG\/src\/cli\.ts" refresh --state "\$M\/instance\/state\.sqlite"/
  );
  assert.doesNotMatch(
    sh,
    /\(cd "\$M" && \.\/director refresh\)/,
    "not through the folder's ./director, which refresh restores"
  );
});
// C.4, the review: the install said NOT DONE when a warning of Node came before the check's sentence, though every file matched. The
// install's own `check` function, taken from the script and run with a `node` that prints a warning first.
test("C4: the install's check function, with a node that prints a warning first: a current manager is whole, one with a read-only file to change is in conflict", () => {
  const a = lab(),
    b = lab(),
    { sh } = INSTALL(),
    from = sh.indexOf('CHECKED=""\ncheck() {'),
    to = sh.indexOf('\n}\n', from) + 3;
  try {
    assert.ok(from > 0 && to > from, 'the function is in the script');
    for (const l of [a, b]) assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(b.mgr);
    chmodSync(join(b.mgr, 'AGENTS.md'), 0o444);
    const wrap = join(a.root, 'wrap');
    mkdirSync(wrap);
    writeFileSync(
      join(wrap, 'node'),
      `#!/bin/sh\necho "(node:4242) [DEP0040] DeprecationWarning: The punycode module is deprecated." >&2\nexec ${process.execPath} "$@"\n`,
      { mode: 0o755 }
    );
    const run = (m: string) =>
      spawnSync(
        'bash',
        [
          '-c',
          `set -euo pipefail\nsay() { printf '%s\\n' "$*"; }\nHERE="${a.root}"; STAMP=t\n${sh.slice(from, to)}\ncheck "${CLI}" "${m}"\necho "CHECKED=$CHECKED"`
        ],
        { encoding: 'utf8', env: { ...process.env, PATH: `${wrap}:${process.env.PATH}` } }
      );
    const ra = run(a.mgr);
    assert.match(ra.stdout, /CHECKED=whole$/m, ra.stdout + ra.stderr);
    assert.match(ra.stdout, /DeprecationWarning/, 'the warning is shown, not read');
    const rb = run(b.mgr);
    assert.match(rb.stdout, /CHECKED=conflicts$/m, rb.stdout + rb.stderr);
    assert.match(rb.stdout, /in the way: AGENTS\.md: read-only/);
  } finally {
    try {
      chmodSync(join(b.mgr, 'AGENTS.md'), 0o644);
    } catch {}
    a.cleanup();
    b.cleanup();
  }
});
// C.4, the review: with the manager's ./director no longer executable, the install, the package updated, could not run it to repair it.
test("C4: a ./director without its execute bit: the package's own refresh, run by path, restores it, mode included", () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    chmodSync(join(l.mgr, 'director'), 0o644);
    const state = join(l.mgr, 'instance', 'state.sqlite'),
      c = JSON.parse(cli(state, 'refresh', '--check', '--json').stdout);
    assert.ok(
      c.changes.some((x: string) => /director/.test(x)),
      `the check sees the mode: ${JSON.stringify(c)}`
    );
    const r = cli(state, 'refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(statSync(join(l.mgr, 'director')).mode & 0o777, 0o755);
    assert.deepEqual(JSON.parse(cli(state, 'refresh', '--check', '--json').stdout), { conflicts: [], changes: [] });
  } finally {
    l.cleanup();
  }
});
// C.4: a read-only instruction file among two managers: the check before the package is touched names it, and the install stops there.
test('C4: two managers, one with a read-only instruction file that must change: the pre-check fails for that one only, and the install stops before the package is touched', () => {
  const a = lab(),
    b = lab();
  try {
    for (const l of [a, b]) {
      assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
      as0125(l.mgr);
    }
    chmodSync(join(b.mgr, 'CLAUDE.md'), 0o444);
    const ca = cli(join(a.mgr, 'instance', 'state.sqlite'), 'refresh', '--check', '--json'),
      cb = cli(join(b.mgr, 'instance', 'state.sqlite'), 'refresh', '--check', '--json');
    assert.equal(ca.status, 0);
    assert.equal(cb.status, 1);
    assert.ok(
      JSON.parse(cb.stdout).conflicts.some((c: string) => c.startsWith('CLAUDE.md:')),
      cb.stdout
    );
    const { sh } = INSTALL(),
      pre = sh.indexOf('check "$S/src/cli.ts" "$M"'),
      step4 = sh.indexOf('== 4.');
    assert.ok(
      pre > sh.indexOf('npm test FAILED on the copy') && pre < step4,
      "the check runs after the copy's tests and before step 4 (which holds the records and patches the package)"
    );
    assert.match(
      sh.slice(pre, step4),
      /case "\$CHECKED" in whole\|changes\) ;; \*\) BAD="\$BAD \$M";; esac/,
      'a conflict (or no answer) marks the manager'
    );
    assert.match(sh.slice(pre, step4), /stop "a refresh by \$TARGET could not be whole/);
  } finally {
    try {
      chmodSync(join(b.mgr, 'CLAUDE.md'), 0o644);
    } catch {}
    a.cleanup();
    b.cleanup();
  }
});
// C.5, the review: the install said the next command restarts the watch it stopped; report and brief ran and it stayed stopped.
test('C5: the install names the commands that start the relay again and says report and brief do not; when it stops a watch it says how to start it again', () => {
  const { sh } = INSTALL();
  assert.doesNotMatch(sh, /the next \.\/director command starts the relay again/, 'not true of report and brief');
  assert.match(sh, /\.\/director collect/);
  assert.match(sh, /report and brief do not start it/);
  assert.match(sh, /if this install does not finish[^\n]*start it again/i);
});
test('C5: when the install stops a watch it says at once how to start it again, as it ran; that command, run, starts a watch', async () => {
  const { sh } = INSTALL(),
    l = lab();
  try {
    assert.ok(
      sh.includes(
        'if [ "$KIND" = "watch" ]; then say "$M: a watch (pid $PID) is stopped now. If this install does not finish, start it again yourself, as it ran: $(watch_again "$M" "$OPTS")"'
      ),
      'said at the moment it is stopped'
    );
    const fn = sh.slice(sh.indexOf('watch_again() {'), sh.indexOf('\n', sh.indexOf('watch_again() {'))),
      line = sh.split('\n').find(x => x.includes('OPTS="${ARGS#* watch}"'))!;
    const kind = line.trim().replace(/^KIND="relay"; /, '');
    const opts = spawnSync(
      'bash',
      [
        '-c',
        `ARGS="node --experimental-strip-types /pkg/src/cli.ts watch --lead engine --interval 1 --state /m/instance/state.sqlite"; KIND=relay; OPTS=""; ${kind}\nprintf '%s|%s' "$KIND" "$OPTS"`
      ],
      { encoding: 'utf8' }
    );
    assert.equal(opts.stdout, 'watch| --lead engine --interval 1', 'the options it ran with, from ps -o args=');
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    const a = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R');
    assert.equal(a.status, 0, a.stderr);
    const cmd = spawnSync('bash', ['-c', `${fn}\nwatch_again "$1" " --interval 1"`, 'x', l.mgr], {
      encoding: 'utf8'
    }).stdout;
    assert.equal(cmd, `(cd '${l.mgr}' && ./director watch --interval 1)`);
    const child = spawn('bash', ['-c', cmd], {
      env: { ...process.env, T3_BIN: join(l.root, 't3'), FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
      stdio: 'ignore'
    });
    let pid: number | null = null;
    for (let i = 0; i < 100 && !pid; i++) {
      await pause(100);
      try {
        const p = JSON.parse(readFileSync(join(l.mgr, 'instance', 'relay.json'), 'utf8')).pid;
        process.kill(p, 0);
        pid = p;
      } catch {}
    }
    assert.ok(pid, 'the printed command starts a watch (its pid in relay.json, alive)');
    process.kill(pid!, 'SIGTERM');
    child.kill();
  } finally {
    l.cleanup();
  }
});
test('C5: collect, the command the install names, starts the relay; report and brief do not; report says whether it runs', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const state = join(f.root, 'state.sqlite');
    f.d.close();
    const run = (...a: string[]) =>
      spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', CLI, ...a, '--state', state], {
        encoding: 'utf8',
        env: { ...process.env, DIRECTOR_NO_RELAY: '', DIRECTOR_RELAY_INTERVAL: '1', T3_BIN: '/bin/false' }
      });
    const relay = () => {
      try {
        const p = JSON.parse(readFileSync(join(f.root, 'relay.json'), 'utf8')).pid;
        process.kill(p, 0);
        return p;
      } catch {
        return null;
      }
    };
    for (const c of [['report'], ['brief', '--task', 'T1']]) {
      run(...c);
      assert.equal(relay(), null, `${c[0]} does not start it`);
    }
    assert.match(run('report').stdout, /المتابعة التلقائية: متوقفة/);
    run('collect');
    const pid = relay();
    assert.ok(pid, 'collect starts it');
    assert.match(run('report').stdout, /المتابعة التلقائية: تعمل/);
    process.kill(pid!, 'SIGTERM');
    f.d = new Director(state);
  } finally {
    f.cleanup();
  }
});

// ================================================================== D: smaller things
// D.1, the review: seven sub-sessions unreadable, five named, "two more", nowhere to see the two.
test('D1: seven unreadable sub-sessions: the report names five and points to brief, and brief names all seven', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'seven helpers' } }, 'سبعة');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    let clock = Date.now();
    f.d.now = () => clock;
    const kids = Array.from({ length: 7 }, (_, i) => `sub-agent session kid-${i + 1} could not be read`);
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'completed',
      hasLiveChildren: false,
      result: { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: [] },
      subagentsUnknown: kids
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').reason, 'subagents_unknown');
    const r = viaCli(f, 'report');
    assert.match(r.stdout, /و2 أخرى ← \.\/director brief --task T1/, r.stdout);
    const b = JSON.parse(viaCli(f, 'brief', '--task', 'T1').stdout),
      named = [...(b.task.detail ?? [])].join('\n');
    for (const k of kids) assert.ok(named.includes(k), `${k} in brief: ${named}`);
    await f.d.resolveAttempt(a.id, 'finished', 'I looked: all seven are done', f.adapter);
    const u = JSON.parse(viaCli(f, 'brief', '--task', 'T1').stdout).resolutions.flatMap(
      (x: any) => x.unreadSubagents ?? []
    );
    assert.equal(u.length, 7, `the resolution names all seven: ${JSON.stringify(u)}`);
  } finally {
    f.cleanup();
  }
});
// D.2: the verify skill and the run skill say what 0.13.1's other texts say about a task verified by its checks alone.
test('D2: the verify skill and the run skill say a task verified by its checks alone is verified when its checks pass and no review is asked for it', () => {
  const verify = text('skills/director-verify/SKILL.md'),
    run = text('skills/director-run/SKILL.md');
  for (const [name, s] of [
    ['verify', verify],
    ['run', run]
  ] as const) {
    assert.match(s, /verified by its checks alone \(`"review": "checks"`\)/, `${name}: names the case`);
    assert.match(s, /no review is (asked|requested) for it/, `${name}: no review`);
  }
  assert.match(verify, /checks only/, 'verify: the account names it');
  assert.doesNotMatch(verify, /as stamped \(machine checks \+ review, or review-only\)/, 'verify: not only two kinds');
});
/** docs/evidence/v0.13.2/sentences.md: | # | Was | Now | File | Why |, fragments in « », separated by " ‖ ". */
test('D2: every sentence this version adds or changes in a skill or guide is listed in sentences.md, and its present wording is in the file named (and the replaced wording is not)', () => {
  const rows = text('docs/evidence/v0.13.2/sentences.md')
    .split('\n')
    .filter(l => /^\| \d+ \|/.test(l))
    .map(l => l.split(' | ').map(c => c.replace(/^\| |\|$/g, '').trim()));
  assert.ok(rows.length >= 4, `${rows.length} rows`);
  const frags = (c: string) => [...c.matchAll(/«([^»]+)»/g)].map(m => m[1]);
  for (const [n, was, now, file] of rows) {
    const body = text(file.replace(/`/g, '')).replace(/\s+/g, ' ');
    for (const f of frags(now)) assert.ok(body.includes(f.replace(/\s+/g, ' ')), `row ${n}: «${f}» in ${file}`);
    if (/\(replaced\)/.test(was))
      for (const f of frags(was))
        assert.ok(!body.includes(f.replace(/\s+/g, ' ')), `row ${n}: the replaced «${f}» is gone from ${file}`);
  }
});

// ================================================================== A.2: the remedy table (docs/DESIGN-0.13.2.md), one test per row
// Every delivery stop, by every remedy that removes its cause, by the state of the work: a task reported and waiting for its review
// (`review`), a task ready to send (`send`), no task open (`none`). For each row: after the remedy and one ./director deliver, no stop stands
// (or only the stop the new world calls for, named in `after`), the held send goes out exactly once, and with a task open the command log
// shows no push, create or edit. A row that cannot arise is skipped with its reason, so that it is counted and seen, not forgotten.
type State = 'review' | 'send' | 'none';
type Made = { x: any; id: string | null };
const BR = (x: any) => x.d.deliveryRecord().branch as string;
/** A stop that a reading proves, made in each state of the work. `later`: verified work past the request's head (committed, not pushed). */
const CAUSE: Record<string, (L: any, x: any) => void> = {
  pr_base: (L, x) => L.setBase(x.root, 1, 'staging'),
  pr_closed: (L, x) => L.closePr(x.root, 1),
  pr_merged: (L, x) => L.mergePr(x.root, 1),
  pr_branch: (L, x) => L.foreignPush(x.root, BR(x)),
  pr_unverified: (L, x) => L.oldGh(x.root, true),
  push_destination: (L, x) => {
    L.otherRepo(x.root, 'other/demo');
    L.setPushUrls(x, ['git@github.com:other/demo.git']);
  },
  gh_unavailable: (L, x) => {
    L.authFail(x.root, true);
    L.refuseViews(x.root, 1000, 'exit1');
  }
};
async function readingStop(L: any, stop: string, state: State, later: boolean): Promise<Made> {
  const x = await opened(L),
    more = later || stop === 'pr_merged' || stop === 'push_destination';
  CAUSE[stop](L, x);
  if (state === 'review') {
    amend(
      L,
      x,
      more
        ? [
            ['T2', ['T1']],
            ['T3', ['T2']]
          ]
        : [['T2', ['T1']]]
    );
    if (more) await settle(L, x, 'T2');
    const id = more ? 'T3' : 'T2';
    await L.sendWork(x, id, { [`${id}.txt`]: id });
    await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.task(id).state, 'reported_done');
    await x.d.deliver();
    await heldReview(L, x, id);
    return { x, id };
  }
  if (more) {
    amend(L, x, [['T2', ['T1']]]);
    await settle(L, x, 'T2');
  } else await x.d.deliver();
  if (state === 'none') return { x, id: null };
  const id = more ? 'T3' : 'T2';
  await held(L, x, id, more ? 'T2' : 'T1');
  return { x, id };
}
const lockOf = (x: any) => join(x.project, '.git', 'refs', 'heads', `${x.d.deliveryPreflight().branch}.lock`);
const prPlan = (L: any, x: any, ids: [string, string[]][]) =>
  x.d.approve(
    x.d.setPlan(
      L.spec(
        'to main',
        ids.map(([id, dep]) => L.task(id, dep)),
        { mode: 'pr', base: 'main' }
      )
    )
  );
/** A stop of the engine's own side (Git here, a push or a create refused), made in each state of the work: T1 then T2 for `send` and `review`. */
async function localStop(
  L: any,
  state: State,
  before: (x: any) => void,
  files: Record<string, string> | null,
  after: (x: any) => void | Promise<void>
): Promise<Made> {
  const x = L.labFixture();
  prPlan(
    L,
    x,
    state === 'none'
      ? [['T1', []]]
      : [
          ['T1', []],
          ['T2', ['T1']]
        ]
  );
  before(x);
  await settle(L, x, 'T1', files ?? { 'T1.txt': 'T1' });
  if (state === 'review') {
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    await x.d.tick(x.adapter, L.opts);
  }
  await after(x);
  if (state === 'send') {
    if (!x.d.deliveryRecord().blocked) await x.d.deliver();
    await heldSend(L, x, 'T2');
    return { x, id: 'T2' };
  }
  if (state === 'review') {
    await heldReview(L, x, 'T2');
    return { x, id: 'T2' };
  }
  if (!x.d.deliveryRecord().blocked) await x.d.deliver();
  return { x, id: null };
}
const noop = () => {};
const remoteRefuses = (x: any) => {
  const h = join(x.bare, 'hooks', 'pre-receive');
  writeFileSync(h, '#!/bin/sh\necho refused by the remote >&2\nexit 1\n');
  chmodSync(h, 0o755);
};
const postCommit = (x: any) => {
  const h = join(x.project, '.git', 'hooks', 'post-commit');
  writeFileSync(h, '#!/bin/sh\necho changed > hooked.txt\n');
  chmodSync(h, 0o755);
};
type Row = {
  stop: string;
  remedy: string;
  state: State;
  na?: string;
  after?: string;
  make?: (L: any) => Promise<Made>;
  fix?: (L: any, x: any) => void;
};
const NA_FIRST =
  'raised only at the first send, before the branch exists: no task has been reported and none has settled';
const NA_COMMIT =
  "raised when a settled task is committed; that happens in the step where it settles, so the next task's send is the one held (no task can be reported while it stands)";
const NA_COMPLETION =
  'raised only at completion (a push or a create), when no task is open; a task added after it is held at its send';
const NA_OBSERVE =
  'never raised with a task open (a failed reading proves nothing); it stands only from completion, and then the next send is held';
const NA_OPEN = 'cannot stand while a task of its plan is open: abandon closes every open task';
const ROWS: Row[] = [];
const gh = (
  stop: string,
  remedy: string,
  fix: (L: any, x: any) => void,
  o: { later?: boolean; na?: Partial<Record<State, string>>; afterNone?: string } = {}
) => {
  for (const state of ['review', 'send', 'none'] as State[])
    ROWS.push({
      stop,
      remedy,
      state,
      na: o.na?.[state],
      after: state === 'none' ? o.afterNone : undefined,
      make: L => readingStop(L, stop, state, !!o.later),
      fix
    });
};
const another = (L: any, x: any) => {
  for (const p of L.prs(x.root)) if (p.state === 'OPEN' && p.head === BR(x)) L.closePr(x.root, p.number);
  L.plantPr(x.root, BR(x), 'main');
};
gh('pr_base', "retarget to the plan's base", (L, x) => L.setBase(x.root, 1, 'main'));
gh('pr_base', "retarget, then merge at the engine's head", (L, x) => {
  L.setBase(x.root, 1, 'main');
  L.mergePr(x.root, 1);
});
gh(
  'pr_base',
  'retarget, then merge, with later work',
  (L, x) => {
    L.setBase(x.root, 1, 'main');
    L.mergePr(x.root, 1);
  },
  { later: true, afterNone: 'pr_merged' }
);
gh('pr_base', 'another request from the branch', another);
gh('pr_closed', 'reopen', (L, x) => L.reopenPr(x.root, 1));
gh('pr_closed', "reopen, then merge at the engine's head", (L, x) => {
  L.reopenPr(x.root, 1);
  L.mergePr(x.root, 1);
});
gh(
  'pr_closed',
  'reopen, then merge, with later work',
  (L, x) => {
    L.reopenPr(x.root, 1);
    L.mergePr(x.root, 1);
  },
  { later: true, afterNone: 'pr_merged' }
);
gh('pr_closed', 'another request from the branch', another);
gh('pr_merged', 'another request from the branch', another, {
  na: {
    review:
      'raised only at completion (a merge with later work is read as "merged" with a task open, which is no stop): the task added after it is held at its send'
  }
});
gh('pr_branch', 'put the branch back', (L, x) => L.forceBranch(x.root, BR(x), x.d.deliveryRecord().push.head));
gh('pr_unverified', 'a current gh', (L, x) => L.oldGh(x.root, false));
gh('push_destination', 'the push destination put right', (L, x) => L.setPushUrls(x, []));
gh(
  'gh_unavailable',
  'gh signed in',
  (L, x) => {
    L.authFail(x.root, false);
    L.refuseViews(x.root, 0);
  },
  { na: { review: NA_OBSERVE } }
);
const local = (
  stop: string,
  remedy: string,
  rows: Partial<Record<State, ((L: any) => Promise<Made>) | string>>,
  fix: (L: any, x: any) => void
) => {
  for (const state of ['review', 'send', 'none'] as State[]) {
    const r = rows[state];
    ROWS.push({ stop, remedy, state, ...(typeof r === 'string' ? { na: r } : { make: r }), fix });
  }
};
local(
  'preflight',
  'a clean tree',
  {
    review: NA_FIRST,
    none: NA_FIRST,
    send: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      L.put(x, { 'stray.txt': 'x' });
      await heldSend(L, x, 'T1');
      return { x, id: 'T1' };
    }
  },
  (L, x) => L.put(x, { 'stray.txt': null })
);
local(
  'branch_failed',
  'what made git switch -c fail, removed',
  {
    review: NA_FIRST,
    none: NA_FIRST,
    send: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      mkdirSync(dirname(lockOf(x)), { recursive: true });
      writeFileSync(lockOf(x), '');
      await heldSend(L, x, 'T1');
      return { x, id: 'T1' };
    }
  },
  (L, x) => rmSync(lockOf(x))
);
local(
  'head_moved',
  'the branch put back',
  Object.fromEntries(
    (['review', 'send', 'none'] as State[]).map(s => [
      s,
      (L: any) =>
        localStop(L, s, noop, null, x => {
          L.sh(x.project, 'switch', '-q', 'main');
        })
    ])
  ),
  (L, x) => L.sh(x.project, 'switch', '-q', x.d.deliveryRecord().branch)
);
local(
  'commit_failed',
  'the hook fixed',
  {
    review: NA_COMMIT,
    send: L => localStop(L, 'send', x => L.hook(x, true), null, noop),
    none: L => localStop(L, 'none', x => L.hook(x, true), null, noop)
  },
  (L, x) => L.hook(x, null)
);
local(
  'secret',
  'the file moved out',
  {
    review: NA_COMMIT,
    send: L => localStop(L, 'send', noop, { 'T1.txt': 'T1', '.env': 'TOKEN=1\n' }, noop),
    none: L => localStop(L, 'none', noop, { 'T1.txt': 'T1', '.env': 'TOKEN=1\n' }, noop)
  },
  (L, x) => L.put(x, { '.env': null })
);
local(
  'hook_changed_files',
  'the files the hook left, settled',
  {
    review: NA_COMMIT,
    send: L => localStop(L, 'send', postCommit, null, noop),
    none: L => localStop(L, 'none', postCommit, null, noop)
  },
  (L, x) => {
    rmSync(join(x.project, '.git', 'hooks', 'post-commit'));
    L.put(x, { 'hooked.txt': null });
  }
);
local(
  'unattributed',
  'the files no task owns, moved',
  {
    review: 'the files in the tree belong to the task reported (its work is not settled yet), so none is unattributed',
    send: L => localStop(L, 'send', noop, null, x => L.put(x, { 'stray.txt': 'x' })),
    none: L => localStop(L, 'none', noop, null, x => L.put(x, { 'stray.txt': 'x' }))
  },
  (L, x) => L.put(x, { 'stray.txt': null })
);
local(
  'error',
  'its cause gone',
  {
    review: L =>
      localStop(L, 'review', noop, null, async x => {
        x.d.publish = () => {
          throw new Error('the disk is full');
        };
        await x.d.deliver();
      }),
    send: L =>
      localStop(
        L,
        'send',
        x => {
          x.d.commitTask = () => {
            throw new Error('the disk is full');
          };
        },
        null,
        noop
      ),
    none: L =>
      localStop(
        L,
        'none',
        x => {
          x.d.commitTask = () => {
            throw new Error('the disk is full');
          };
        },
        null,
        noop
      )
  },
  (L, x) => {
    delete x.d.commitTask;
    delete x.d.publish;
  }
);
local(
  'push_failed',
  'the remote accepts',
  {
    review: NA_COMPLETION,
    send: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      remoteRefuses(x);
      await settle(L, x, 'T1');
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    none: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      remoteRefuses(x);
      await settle(L, x, 'T1');
      return { x, id: null };
    }
  },
  (L, x) => rmSync(join(x.bare, 'hooks', 'pre-receive'))
);
local(
  'pr_failed',
  'GitHub accepts',
  {
    review: NA_COMPLETION,
    send: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      L.refuseCreates(x.root, 1);
      await settle(L, x, 'T1');
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    none: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      L.refuseCreates(x.root, 1);
      await settle(L, x, 'T1');
      return { x, id: null };
    }
  },
  noop
);
local(
  'abandoned_work',
  "the abandoned task's files moved",
  {
    review: NA_OPEN,
    send: NA_OPEN,
    none: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      await settle(L, x, 'T1');
      await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
      await x.d.tick(x.adapter, L.opts);
      x.d.abandon('the owner stops here');
      await x.d.deliver();
      return { x, id: null };
    }
  },
  (L, x) => L.put(x, { 'T2.txt': null })
);
export const REMEDY_ROWS = ROWS.map(r => ({
  stop: r.stop,
  remedy: r.remedy,
  state: r.state,
  na: r.na ?? null,
  after: r.after ?? null
}));
ROWS.forEach((r, i) =>
  test(
    `R${String(i + 1).padStart(2, '0')} remedy table: ${r.stop} × ${r.remedy} × ${r.state === 'review' ? 'a task reported, its review held' : r.state === 'send' ? 'a task ready, its send held' : 'no task open'}`,
    r.na ? { skip: `does not arise: ${r.na}` } : {},
    async () => {
      const L = await lab2(),
        { x, id } = await r.make!(L);
      try {
        assert.equal(x.d.deliveryRecord().blocked?.cause, r.stop, `the stop is ${r.stop}`);
        if (id) assert.equal(x.d.task(id).reason, 'delivery_blocked', `${id} is held`);
        r.fix!(L, x);
        if (!id) {
          const st = await x.d.deliver();
          assert.equal(
            st.blocked?.cause ?? null,
            r.after ?? null,
            `after the remedy: ${JSON.stringify(st.blocked)?.slice(0, 300)}`
          );
          return;
        }
        const o = await deliverOpen(L, x, id);
        assert.equal(
          o.st.blocked?.cause ?? null,
          null,
          `after the remedy, with ${id} open: ${JSON.stringify(o.st.blocked)?.slice(0, 300)}`
        );
        assert.notEqual(x.d.task(id).reason, 'delivery_blocked', `${id} given back`);
        const kind = r.state === 'review' ? 'review' : 'execute',
          mine = () => x.d.all('attempt').filter((a: any) => a.taskId === id && a.kind === kind).length,
          n = x.adapter.sends.length;
        if (kind === 'review') await L.sendReview(x, id, true);
        else await L.sendWork(x, id, { [`${id}.txt`]: id });
        assert.equal(x.adapter.sends.length, n + 1, 'the held send goes out');
        await x.d.tick(x.adapter, L.opts);
        assert.equal(mine(), 1, 'exactly once');
        assert.equal(
          x.d.all('event').filter((e: any) => e.type === 'delivery_released' && e.tasks.includes(id)).length,
          1,
          'given back once'
        );
      } finally {
        x.cleanup();
      }
    }
  )
);

// ================================================================== B.1: the run table (docs/DESIGN-0.13.2.md), one test per row
// The runs an agent will still be asked to make for one task, by its state, where it resumes, and how it is verified: `review` (a review
// run follows its checks) or `checks` (verified by its checks alone). The record is made as the engine leaves it in that state.
type RunRow = {
  state: string;
  reason?: string;
  resume?: string;
  flying?: 'execute' | 'review';
  held?: string;
  evidence?: boolean;
  review: number;
  checks: number | string;
};
const RUN_ROWS: RunRow[] = [
  { state: 'ready', review: 2, checks: 1 },
  { state: 'needs_fix', review: 2, checks: 1 },
  { state: 'delivery_unknown', flying: 'execute', review: 1, checks: 0 },
  {
    state: 'delivery_unknown',
    flying: 'review',
    review: 0,
    checks: 'a task verified by its checks alone is never sent to a reviewer'
  },
  { state: 'running', flying: 'execute', review: 1, checks: 0 },
  { state: 'verifying', flying: 'review', review: 0, checks: 'never sent to a reviewer' },
  { state: 'blocked_external', reason: 'input_required', flying: 'execute', review: 1, checks: 0 },
  {
    state: 'blocked_external',
    reason: 'input_required',
    flying: 'review',
    review: 0,
    checks: 'never sent to a reviewer'
  },
  { state: 'reported_done', review: 1, checks: 0 },
  { state: 'reported_done', evidence: true, review: 1, checks: 'its checks passed make it verified at once' },
  { state: 'blocked_external', reason: 'invalid_or_failed_result', resume: 'execute', review: 2, checks: 1 },
  { state: 'blocked_external', reason: 'transport_unavailable', resume: 'execute', review: 2, checks: 1 },
  { state: 'blocked_external', reason: 'quota', resume: 'execute', review: 2, checks: 1 },
  { state: 'blocked_external', reason: 'team_unavailable', review: 2, checks: 1 },
  {
    state: 'blocked_external',
    reason: 'transport_unavailable',
    resume: 'review',
    review: 1,
    checks: 'never sent to a reviewer'
  },
  {
    state: 'blocked_external',
    reason: 'invalid_or_failed_result',
    resume: 'review',
    review: 1,
    checks: 'never sent to a reviewer'
  },
  { state: 'blocked_external', reason: 'check_environment', resume: 'checks', review: 1, checks: 0 },
  { state: 'blocked_external', reason: 'check_interrupted', resume: 'checks', review: 1, checks: 0 },
  { state: 'awaiting_owner', reason: 'source_drift', resume: 'checks', review: 1, checks: 0 },
  { state: 'awaiting_owner', reason: 'protected_changed', resume: 'checks', review: 1, checks: 0 },
  { state: 'awaiting_owner', reason: 'git_changed', resume: 'checks', review: 1, checks: 0 },
  {
    state: 'awaiting_owner',
    reason: 'review_inconclusive',
    resume: 'review',
    review: 1,
    checks: 'never sent to a reviewer'
  },
  { state: 'awaiting_owner', reason: 'repair_limit', review: 0, checks: 0 },
  { state: 'awaiting_owner', reason: 'run_limit', resume: 'execute', review: 0, checks: 0 },
  { state: 'awaiting_owner', reason: 'delivery_blocked', held: 'ready', review: 2, checks: 1 },
  { state: 'awaiting_owner', reason: 'delivery_blocked', held: 'needs_fix', review: 2, checks: 1 },
  { state: 'awaiting_owner', reason: 'delivery_blocked', held: 'reported_done', review: 1, checks: 0 },
  { state: 'verified_done', review: 0, checks: 0 },
  { state: 'accepted', review: 0, checks: "accept takes a reviewer's finding, which such a task never has" },
  { state: 'abandoned', review: 0, checks: 0 }
];
export const RUN_TABLE = RUN_ROWS;
for (const [i, r] of RUN_ROWS.entries())
  for (const mode of ['review', 'checks'] as const) {
    const want = r[mode],
      name = `${r.state}${r.reason ? `/${r.reason}` : ''}${r.held ? ` (held: ${r.held})` : ''}${r.resume ? `, resumes at ${r.resume}` : ''}${r.flying ? `, its ${r.flying} in flight` : ''}${r.evidence ? ', checks passed' : ''}`;
    test(
      `B${String(i + 1).padStart(2, '0')}${mode === 'review' ? 'r' : 'c'} run table: ${name}, verified by ${mode === 'review' ? 'checks and a review' : 'its checks alone'}: ${typeof want === 'number' ? `${want} run${want === 1 ? '' : 's'}` : 'does not arise'}`,
      typeof want === 'string' ? { skip: `does not arise: ${want}` } : {},
      () => {
        const f = fixture();
        try {
          f.d.approve(
            f.d.setPlan({
              ...plan(1),
              tasks: [{ ...plan(1).tasks[0], ...(mode === 'checks' ? { review: 'checks' } : {}) }]
            })
          );
          const t = f.d.task('T1'),
            h = f.d.get('plan').hash;
          if (r.flying)
            f.d.put('attempt', 'flying', {
              id: 'flying',
              planHash: h,
              taskId: 'T1',
              kind: r.flying,
              threadId: r.flying === 'execute' ? 'worker' : 'review',
              state: 'running',
              runId: 'run-x',
              marker: 'm',
              createdAt: new Date().toISOString()
            });
          f.d.saveTask({
            ...t,
            state: r.state,
            reason: r.reason ?? null,
            ...(r.resume ? { resumePhase: r.resume } : {}),
            quiescent: !r.flying,
            ...(r.evidence ? { checkEvidence: 'e1' } : {}),
            ...(r.held
              ? { deliveryHeld: { state: r.held, reason: null, detail: null, detailMore: 0, quiescent: true } }
              : {})
          });
          assert.equal(f.d.runs()!.needed, want, `${name}: runs an agent will be asked to make`);
        } finally {
          f.cleanup();
        }
      }
    );
  }

// ================================================================== second verification by the lead
// Two of seven mutants of the lead's survived the build's tests. The second test below kills one; the other mutant is equivalent, and the
// first test below states what it seemed to break.

// A.2, the other side of row R72: `deliver` clears `abandoned_work` only when the tree it read is clean. With the abandoned task's files
// still there the stop stands, whatever is run; with one of two files moved it still stands; with the tree clean it is cleared. (The
// table has the remedy; this is its absence.)
test('A2 (lead): abandoned_work stands while any of the abandoned work is still in the tree; deliver clears it only when the tree is clean', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    prPlan(L, x, [
      ['T1', []],
      ['T2', ['T1']]
    ]);
    await settle(L, x, 'T1');
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2', 'more.txt': 'more' });
    await x.d.tick(x.adapter, L.opts);
    x.d.abandon('the owner stops here');
    await x.d.deliver();
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'abandoned_work');
    for (let i = 0; i < 2; i++) {
      const st = await x.d.deliver();
      assert.equal(st.blocked?.cause, 'abandoned_work', 'the work is still there: the stop stands');
    }
    L.put(x, { 'T2.txt': null });
    assert.equal((await x.d.deliver()).blocked?.cause, 'abandoned_work', 'one file of two moved: it still stands');
    assert.ok(
      !x.d.all('event').some((e: any) => e.type === 'delivery_unblocked' && e.was === 'abandoned_work'),
      'nothing recorded as cleared'
    );
    L.put(x, { 'more.txt': null });
    assert.equal((await x.d.deliver()).blocked, null, 'the tree is clean: cleared');
  } finally {
    x.cleanup();
  }
});

// B.2, the other step that spends no run: a task that reported and whose machine checks have not run yet (collect runs them). With no run
// left, the decision names `collect` for it before any exit, as it names `retry` for a task stopped at its checks.
test('B2 (lead): no run left and a report whose checks have not run: collect is named as the step that spends no run, before the exits', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...free(2), maxRuns: 3 }));
    const hash = f.d.get('plan').hash;
    f.d.saveTask({ ...f.d.task('T1'), state: 'reported_done', reason: null, checkEvidence: null });
    for (const id of ['spent-1', 'spent-2', 'spent-3'])
      f.d.put('attempt', id, {
        id,
        planHash: hash,
        taskId: 'T2',
        kind: 'execute',
        threadId: 'worker',
        state: 'terminal',
        outcome: 'failed'
      });
    assert.equal(f.d.runs()!.left, 0);
    const step = f.d.freeStep();
    assert.equal(step?.id, 'T1');
    assert.equal(step?.cmd, './director collect --task T1');
    const said = f.d.runsSaid();
    assert.match(said, /a step that spends no run is still to do: `\.\/director collect --task T1`/);
    assert.ok(said.indexOf('collect --task T1') < said.indexOf('abandon --reason'), said);
    // Once its checks have run, that step is no longer offered.
    f.d.saveTask({ ...f.d.task('T1'), checkEvidence: { ok: true } });
    assert.equal(f.d.freeStep(), null);
  } finally {
    f.cleanup();
  }
});
