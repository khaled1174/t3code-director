// v0.6.2: what the second external review (of v0.6.1, 4 December 2026) could still reproduce. Twelve of the seventeen findings were
// closed; five were closed only on the path the first fix covered, and one new case appeared (the plan-wide team carried into another
// plan). Every test here fails on v0.6.1 (docs/evidence/review-fixes/review-0.6.1-red.log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, cpSync, existsSync, readFileSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director, checkOutput } from '../src/director.ts';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const last = (f: any) => {
  const s = f.adapter.sends.filter((s: any) => s.threadId !== 'manager').at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt) };
};
const done = (f: any, notify: any = 'none') => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify });
};
const ok = (c: any) => ({
  taskId: c.taskId,
  attemptId: c.attemptId,
  status: 'pass',
  sourceHash: c.sourceHash,
  criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
  findings: [] as any[]
});
/** A manager that is busy holds its notices (the relay delivers when idle). */
const busyManager = (f: any) => {
  const inspect = f.adapter.inspect.bind(f.adapter),
    m = { busy: true };
  f.adapter.inspect = async (id: string) => ({
    ...(await inspect(id)),
    ...(id === 'manager' && m.busy ? { status: 'running' } : {})
  });
  return m;
};
const complete = async (f: any, notify: any = 'decisions') => {
  await f.d.dispatch('T1', null, f.adapter);
  await done(f);
  await f.d.dispatchReview('T1', 'review', f.adapter);
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, ok(last(f).contract));
  await f.d.tick(f.adapter, { collect: true, notify, whenIdle: true });
};
const toManager = (f: any) =>
  f.adapter.sends.filter((s: any) => s.threadId === 'manager').map((s: any) => s.prompt as string);

test('9a: a notice left by a record from before 0.6.1 is attributed to its plan from what the record already holds', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const m = busyManager(f);
    await complete(f);
    const old = f.d.get('plan').hash;
    // As v0.6.0 wrote them: no planHash on any notice.
    for (const e of f.d.all('inbox')) {
      const { planHash, ...legacy } = e;
      f.d.put('inbox', e.id, legacy);
    }
    const held = f.d.all('inbox').filter((e: any) => e.notification === 'pending');
    assert.ok(held.some((e: any) => e.type === 'plan_complete'));
    assert.ok(held.every((e: any) => e.planHash === undefined));
    // An event nothing in the record can place: it is kept for a person to look at, and never sent as if it were about the plan in force.
    f.d.put('inbox', 'orphan-1', {
      id: 'orphan-1',
      type: 'needs_owner',
      reason: 'something_old',
      notification: 'pending',
      time: new Date().toISOString()
    });
    // A stop of the old plan the owner was never told about, and a notice whose delivery was never confirmed: both as v0.6.0 left them.
    // (A pause on each side of switching it on: what happened before is strictly older, what follows strictly newer, whatever the clock's grain.)
    await new Promise(r => setTimeout(r, 5));
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await new Promise(r => setTimeout(r, 5));
    const now = new Date().toISOString();
    f.d.put('inbox', `${old}:T1:x:source_drift`, {
      id: `${old}:T1:x:source_drift`,
      type: 'needs_owner',
      taskId: 'T1',
      reason: 'source_drift',
      notification: 'pending',
      time: now
    });
    f.d.put('inbox', `no-session:${old}:T1:executor:1`, {
      id: `no-session:${old}:T1:executor:1`,
      type: 'needs_owner',
      taskId: 'T1',
      reason: 'no_eligible_session',
      notification: 'unknown',
      notificationSentAt: now,
      time: now
    });
    assert.equal(f.d.owedToOwner().length, 2, 'owed while their plan is the plan in force');
    m.busy = false;
    const next = f.d.setPlan({ ...plan(1), title: 'the next plan' });
    f.d.approve(next);
    assert.deepEqual(f.d.owedToOwner(), [], 'the owner is not paged about a plan that has been replaced');
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    assert.equal(f.d.get('inbox', `${old}:T1:x:source_drift`).notification, 'superseded');
    assert.equal(
      f.d.get('inbox', `no-session:${old}:T1:executor:1`).notification,
      'superseded',
      'an unconfirmed one is not chased either'
    );
    assert.equal(f.d.task('T1').state, 'ready');
    assert.deepEqual(
      toManager(f).filter(p => p.includes('plan_complete') || p.includes('orphan-1') || p.includes('source_drift')),
      [],
      'neither reached the manager of the new plan'
    );
    for (const e of held) assert.equal(f.d.get('inbox', e.id).notification, 'superseded', e.id + ' (' + e.type + ')');
    assert.equal(f.d.get('inbox', 'orphan-1').notification, 'unattributed');
    assert.ok(f.d.all('event').some((e: any) => e.type === 'notification_unattributed' && e.eventId === 'orphan-1'));
    assert.ok(
      f.d.all('event').some((e: any) => e.type === 'notification_superseded' && e.planHash === old && e.by === next)
    );
  } finally {
    f.cleanup();
  }
  // The other side of the same rule: a legacy notice of the plan that is still in force is delivered as before.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(2)));
    const m = busyManager(g);
    await complete(g, 'all');
    for (const e of g.d.all('inbox')) {
      const { planHash, ...legacy } = e;
      g.d.put('inbox', e.id, legacy);
    }
    const held = g.d.all('inbox').filter((e: any) => e.notification === 'pending');
    assert.ok(held.length > 0);
    // With one plan on record even a notice that names nothing can only be about it.
    g.d.put('inbox', 'orphan-2', {
      id: 'orphan-2',
      type: 'needs_owner',
      reason: 'something_old',
      notification: 'pending',
      time: new Date().toISOString()
    });
    assert.equal(g.d.planOf(g.d.get('inbox', 'orphan-2')), g.d.get('plan').hash);
    m.busy = false;
    await g.d.tick(g.adapter, { notify: 'all', whenIdle: true });
    for (const e of held) assert.equal(g.d.get('inbox', e.id).notification, 'delivered', e.id);
    assert.equal(g.d.get('inbox', 'orphan-2').notification, 'delivered');
    // "The plan is complete" written while a task is open is never owed to the owner, and never sent (T2 is still ready here).
    await new Promise(r => setTimeout(r, 5));
    g.d.setOwnerNotify({ on: true }, 'نبهني');
    await new Promise(r => setTimeout(r, 5));
    const cur = g.d.get('plan').hash;
    g.d.put('inbox', `plan-complete:${cur}`, {
      id: `plan-complete:${cur}`,
      type: 'plan_complete',
      reason: null,
      planHash: cur,
      notification: 'pending',
      time: new Date().toISOString()
    });
    assert.equal(g.d.task('T2').state, 'ready');
    assert.deepEqual(
      g.d.owedToOwner().map((e: any) => e.type),
      []
    );
    await g.d.tick(g.adapter, { notify: 'all', whenIdle: true });
    assert.equal(g.d.get('inbox', `plan-complete:${cur}`).notification, 'superseded');
    // A plan amended under v0.6.0 left its notices under the hash before the additions: they are still about this plan.
    const am = g.d.prepareAmendment({ tasks: [{ id: 'T3', goal: 'more', criteria: ['AC1'], checks: [] }] });
    g.d.approve(am, { via: 'chat', said: 'ضيفها' });
    g.d.put('inbox', `${cur}:T2:x:source_drift`, {
      id: `${cur}:T2:x:source_drift`,
      type: 'needs_owner',
      taskId: 'T2',
      reason: 'source_drift',
      notification: 'pending',
      time: new Date().toISOString()
    });
    assert.equal(g.d.planOf(g.d.get('inbox', `${cur}:T2:x:source_drift`)), am, 'the same plan under its newer hash');
    await g.d.tick(g.adapter, { notify: 'all', whenIdle: true });
    assert.equal(g.d.get('inbox', `${cur}:T2:x:source_drift`).notification, 'delivered');
  } finally {
    g.cleanup();
  }
});

test('9b: adding a task to a finished plan withdraws the completion notice that had not been delivered', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    const m = busyManager(f);
    await complete(f);
    const notice = f.d.all('inbox').find((e: any) => e.type === 'plan_complete');
    assert.equal(notice.notification, 'pending');
    assert.ok(f.d.owedToOwner().some((e: any) => e.id === notice.id));
    const h = f.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'more', criteria: ['AC1'], checks: [] }] });
    f.d.approve(h, { via: 'chat', said: 'ضيفها' });
    assert.equal(f.d.get('inbox', notice.id).notification, 'superseded', 'the plan is no longer complete');
    assert.equal(
      f.d.owedToOwner().some((e: any) => e.id === notice.id),
      false,
      'and the owner is not told it is'
    );
    m.busy = false;
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    assert.equal(f.d.task('T2').state, 'ready');
    assert.deepEqual(
      toManager(f).filter(p => p.includes('plan_complete')),
      []
    );
    // When the larger plan is finished, that completion is told.
    await f.d.dispatch('T2', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T2', 'review', f.adapter);
    {
      const a = f.d.all('attempt').at(-1);
      f.adapter.finish(a, ok(last(f).contract));
    }
    await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    assert.equal(toManager(f).filter(p => p.includes('plan_complete')).length, 1);
    assert.match(toManager(f).filter(p => p.includes('plan_complete'))[0], /Your move: the plan is complete/);
  } finally {
    f.cleanup();
  }
});

test("9c: a plan approved while the manager session is being checked: the old plan's notice is not sent after the check", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const m = busyManager(f);
    await complete(f);
    const notice = f.d.all('inbox').find((e: any) => e.type === 'plan_complete');
    assert.equal(notice.notification, 'pending');
    // The relay finds the manager idle and is about to send. While T3 answers, another connection approves the next plan.
    m.busy = false;
    const inspect = f.adapter.inspect;
    let fired = false;
    f.adapter.inspect = async (id: string) => {
      const r = await inspect(id);
      if (id === 'manager' && !fired) {
        fired = true;
        f.d.approve(f.d.setPlan({ ...plan(1), title: 'the next plan' }));
      }
      return r;
    };
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    assert.equal(fired, true);
    assert.deepEqual(
      toManager(f).filter(p => p.includes(notice.id)),
      [],
      'not sent'
    );
    assert.equal(f.d.get('inbox', notice.id).notification, 'superseded');
    assert.equal(f.d.task('T1').state, 'ready');
  } finally {
    f.cleanup();
  }
});

test('8: two separate waits are two notifications to the owner; the two records of one stop are still one', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    const see = (o: any) => {
      f.adapter.observations.set(a.runId, { runId: a.runId, hasLiveChildren: false, ...o });
      return f.d.tick(f.adapter, { collect: true, notify: 'none' });
    };
    // Both questions are recorded before anything tells the owner (the relay was not running, the manager ran `collect`).
    await see({ status: 'waiting', reason: 'input_required' });
    await see({ status: 'running' });
    await see({ status: 'waiting', reason: 'input_required' });
    let owed = f.d.owedToOwner();
    assert.equal(owed.length, 2);
    f.d.markOwnerNotified(owed[0].id, 'sent');
    owed = f.d.owedToOwner();
    assert.equal(owed.length, 1, 'the second question is still owed after the first is told');
    assert.equal(f.d.get('inbox', owed[0].id).ownerNotified, undefined);
    f.d.markOwnerNotified(owed[0].id, 'sent');
    assert.equal(f.d.owedToOwner().length, 0);
    assert.deepEqual(
      f.d
        .all('inbox')
        .filter((e: any) => e.type === 'needs_owner')
        .map((e: any) => e.ownerNotified),
      ['sent', 'sent']
    );
  } finally {
    f.cleanup();
  }
  // One stop recorded in both shapes (the alert and the task event) is one notification, as since 0.5.1.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan({ ...plan(1), maxRepairs: 0 } as any));
    g.d.setOwnerNotify({ on: true }, 'نبهني');
    const t = g.d.task('T1'),
      now = new Date().toISOString();
    g.d.put('inbox', 'alert-1', {
      id: 'alert-1',
      type: 'needs_owner',
      taskId: 'T1',
      reason: 'repair_limit',
      planHash: t.planHash,
      notification: 'pending',
      time: now
    });
    g.d.put('inbox', 'state-1', {
      id: 'state-1',
      type: 'awaiting_owner',
      taskId: 'T1',
      reason: 'repair_limit',
      planHash: t.planHash,
      notification: 'pending',
      time: now
    });
    assert.equal(g.d.owedToOwner().length, 2);
    g.d.markOwnerNotified('alert-1', 'sent');
    assert.equal(g.d.owedToOwner().length, 0);
    assert.equal(g.d.get('inbox', 'state-1').ownerNotified, 'same_stop');
  } finally {
    g.cleanup();
  }
});

test("8: the coordinator's own request is one question while it stays open, whatever its item count does; a new wait after it ran is a new alert", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    let clock = Date.now();
    f.d.now = () => clock;
    // What the connector says from v0.8.0 when the coordinator itself asks: its session, and no mark (T3 adds items to its thread while one
    // request stays open: 188, 189, 190 in the live trial of 0.7.0, each counted as a new question then).
    const alerts = () =>
        f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length,
      ask = () => {
        f.adapter.observations.set(a.runId, {
          runId: a.runId,
          status: 'waiting',
          hasLiveChildren: false,
          reason: 'input_required',
          asking: ['worker'],
          questions: [{ session: 'worker' }]
        } as any);
        return f.d.tick(f.adapter, { notify: 'none' });
      };
    await ask();
    await ask();
    await ask();
    assert.equal(alerts(), 1);
    clock += 5000;
    await ask();
    clock += f.d.stallMs;
    await ask();
    await ask();
    assert.equal(alerts(), 1, 'the same open request, looked at over a minute: one alert');
    assert.equal(f.d.get('attempt', a.id).waits, 1);
    assert.deepEqual(f.d.get('attempt', a.id).asked, { worker: null });
    // Seen running in between, then asking again: a new question, told.
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'running', hasLiveChildren: false });
    await f.d.tick(f.adapter, { notify: 'none' });
    await ask();
    await ask();
    assert.equal(alerts(), 2);
    assert.equal(f.d.owedToOwner().length, 2, 'to the owner too');
  } finally {
    f.cleanup();
  }
  // A session that works alone (no sub-agent in this run) keeps its item count as its mark (lead, v0.8.0): "which file?" at 63 items, the
  // owner answers, and it at once asks "which format?" at 66, before the next look. The record never saw it running. Still its own alert.
  const s = fixture();
  try {
    s.d.approve(s.d.setPlan(plan(1)));
    s.d.setOwnerNotify({ on: true }, 'نبهني');
    await s.d.dispatch('T1', null, s.adapter);
    const a = s.d.all('attempt').at(-1);
    let clock = Date.now();
    s.d.now = () => clock;
    const alerts = () =>
        s.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length,
      ask = (mark: number) => {
        s.adapter.observations.set(a.runId, {
          runId: a.runId,
          status: 'waiting',
          hasLiveChildren: false,
          reason: 'input_required',
          asking: ['worker'],
          questions: [{ session: 'worker', mark }]
        } as any);
        return s.d.tick(s.adapter, { notify: 'none' });
      };
    await ask(63);
    await ask(63);
    await ask(63);
    assert.equal(alerts(), 1);
    await ask(66);
    assert.equal(alerts(), 2, 'the second question is told');
    await ask(66);
    await ask(66);
    assert.equal(alerts(), 2, 'and told once');
    clock += 5000;
    await ask(70);
    assert.equal(alerts(), 2, 'a third within the minute waits');
    clock += s.d.stallMs;
    await ask(70);
    assert.equal(alerts(), 3);
    await ask(70);
    assert.equal(alerts(), 3);
  } finally {
    s.cleanup();
  }
  // What T3 0.1.13 was seen to give at an open question (capture 02): a count of open requests, no id for the request, and the thread's item count.
  const g = fixture();
  try {
    const cap = JSON.parse(
        readFileSync(join(root, 'tests', 'fixtures', 't3-0.1.13', '02-worker-awaiting-answer.json'), 'utf8')
      ),
      b = g.d.binding();
    assert.equal(cap.thread.pendingRequestCount, 1);
    assert.equal(cap.thread.itemCount, 63);
    assert.deepEqual(
      Object.keys(cap.thread).filter(k => /request/i.test(k) && !/pull/i.test(k)),
      ['pendingRequestCount'],
      'the only field about a request is its count: no id to build on'
    );
    const t3 = new CliAdapter(g.d, {
      call: async args => {
        if (args[1] === 'list') {
          if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
          throw new Error('No T3 Code project matches');
        }
        const n = Number(args[args.indexOf('--messages') + 1]);
        return {
          ...cap,
          thread: {
            ...cap.thread,
            threadId: 'worker',
            projectId: 'p',
            link: 't3-thread://v2/env/worker',
            model: 'approved-model'
          },
          messages: n ? cap.messages.slice(-n) : []
        };
      }
    });
    const o = await t3.observe('worker', cap.thread.activeRunId);
    assert.equal(o.status, 'waiting');
    assert.deepEqual(
      o.questions,
      [{ session: 'worker', mark: 63 }],
      'a session working alone is marked by its own item count'
    );
    assert.equal((o as any).waitMark, undefined);
  } finally {
    g.cleanup();
  }
});

test('8, command line: watch tells the owner about both questions', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md'),
      log = join(l.root, 'told.log'),
      tell = join(l.root, 'tell.sh');
    writeFileSync(
      tell,
      `#!/bin/sh\nprintf '%s\\n' "$DIRECTOR_NOTIFY_KIND $DIRECTOR_NOTIFY_TASK" >> ${JSON.stringify(log)}\n`,
      { mode: 0o755 }
    );
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    writeFileSync(dir, DIRECTION.first());
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    assert.equal(l.director('notify', '--on', '--command', JSON.stringify([tell]), '--owner-said', 'نبهني').status, 0);
    assert.equal(l.faulty({ FAKE_T3_QUESTION: '1' }, 'dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T1').status, 0); // first question recorded
    l.write(w => {
      w.threads.W.pendingRequestCount = 0;
    });
    assert.equal(l.director('collect', '--task', 'T1').status, 0); // answered: running again
    l.write(w => {
      w.threads.W.pendingRequestCount = 1;
    });
    assert.equal(l.director('collect', '--task', 'T1').status, 0); // second question
    const d = new Director(join(l.mgr, 'instance', 'state.sqlite'), { readOnly: true });
    try {
      assert.equal(d.owedToOwner().length, 2, 'both are owed before the relay runs');
    } finally {
      d.close();
    }
    assert.equal(l.director('watch', '--ticks', '1').status, 0);
    assert.deepEqual(
      readFileSync(log, 'utf8').trim().split('\n'),
      ['needs_owner T1', 'needs_owner T1'],
      "the owner's command ran once for each wait"
    );
  } finally {
    l.cleanup();
  }
});

test('10: a command on a finished plan restarts the relay while its completion notice is still unsettled', async () => {
  const l = lab();
  let pid: number | null = null;
  const relayOf = () => {
    try {
      const r = JSON.parse(readFileSync(join(l.mgr, 'instance', 'relay.json'), 'utf8'));
      process.kill(r.pid, 0);
      return r.pid as number;
    } catch {
      return null;
    }
  };
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }] }
        ]
      })
    );
    writeFileSync(dir, DIRECTION.first());
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    for (const c of [
      ['dispatch', '--task', 'T1', '--direction-file', dir],
      ['collect', '--task', 'T1'],
      ['verify', '--task', 'T1']
    ])
      assert.equal(l.director(...c).status, 0);
    // The relay finishes the review, cannot send the completion notice, and its process ends (here: one cycle).
    assert.equal(l.faulty({ FAKE_T3_REFUSE_SEND: '1' }, 'watch', '--relay', '--ticks', '1').status, 0);
    assert.equal(relayOf(), null);
    const state = join(l.mgr, 'instance', 'state.sqlite');
    let d = new Director(state, { readOnly: true });
    try {
      assert.ok(d.currentTasks().every((t: any) => t.state === 'verified_done'));
      assert.equal(d.all('inbox').find((e: any) => e.type === 'plan_complete').notification, 'unknown');
    } finally {
      d.close();
    }
    // The command meant for carrying on: the relay is back although every task is done, because the notice is not settled.
    const r = l.live('resume');
    assert.equal(r.status, 0, r.stderr);
    pid = relayOf();
    assert.ok(pid, 'resume started the relay again');
    assert.match(l.live('watch', '--stop').stdout, /stopped/);
    pid = null;
    for (let i = 0; i < 50 && relayOf(); i++) await new Promise(r => setTimeout(r, 100));
    assert.equal(relayOf(), null, 'the stopped relay is gone');
    // With nothing owed, a finished plan starts no relay.
    d = new Director(state);
    try {
      for (const e of d.all('inbox')) d.put('inbox', e.id, { ...e, notification: 'delivered' });
    } finally {
      d.close();
    }
    assert.equal(l.live('resume').status, 0);
    assert.equal(relayOf(), null);
  } finally {
    if (pid)
      try {
        process.kill(pid, 'SIGTERM');
      } catch {}
    l.cleanup();
  }
});

test('14: a record with no home on file (manual init before 0.6.1) is placed by its binding, or the owner is asked where it belongs', () => {
  const l = lab();
  const legacy = (state: string, managerDir: string) => {
    mkdirSync(dirname(state), { recursive: true });
    mkdirSync(managerDir, { recursive: true });
    const d = new Director(state);
    try {
      d.bind({
        environmentId: 'env-1',
        projectId: 'p-app',
        root: l.project,
        manager: { threadId: 'M', projectId: 'p-manager', workspace: managerDir },
        sessions: [
          { threadId: 'W', projectId: 'p-app', workspace: l.project, role: 'executor', model: 'claude-opus-5-5' },
          { threadId: 'R', projectId: 'p-app', workspace: l.project, role: 'reviewer', model: 'gpt-6.2-sol' }
        ]
      } as any);
      assert.equal(d.home(), null);
    } finally {
      d.close();
    }
  };
  try {
    // Kept inside the manager session's folder: that is where it was made. It works, and the first command that writes records the home.
    const inside = join(l.mgr, 'instance', 'state.sqlite');
    legacy(inside, l.mgr);
    let r = l.run(bin, 'status', '--json', '--state', inside);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(l.run(bin, 'pause', '--state', inside).status, 0);
    let d = new Director(inside, { readOnly: true });
    try {
      assert.equal(d.home(), join(l.mgr, 'instance'));
      assert.ok(d.all('event').some((e: any) => e.type === 'home_recorded'));
    } finally {
      d.close();
    }
    // The same record, never opened by 0.6.2, copied to another folder: nothing ties it to the manager's folder, so it is not taken for the original.
    const other = join(l.root, 'elsewhere', 'state.sqlite');
    legacy(other, join(l.root, 'manager-b'));
    const twin = join(l.root, 'copy-of-elsewhere');
    cpSync(dirname(other), twin, { recursive: true });
    for (const s of [join(twin, 'state.sqlite'), other]) {
      r = l.run(bin, 'status', '--json', '--state', s);
      assert.equal(r.status, 1, s);
      assert.match(r.stderr, /has no home folder on record/);
      assert.match(r.stderr, /rehome --reason/);
    }
    // The owner says which one is the record; from then on a copy of it is refused like any other.
    assert.equal(
      l.run(bin, 'rehome', '--reason', 'this is the original, made by init in 0.6.0', '--state', other).status,
      0
    );
    assert.equal(l.run(bin, 'status', '--json', '--state', other).status, 0);
    const twin2 = join(l.root, 'copy-2');
    cpSync(dirname(other), twin2, { recursive: true });
    r = l.run(bin, 'status', '--json', '--state', join(twin2, 'state.sqlite'));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /A copied manager folder is not a new manager/);
  } finally {
    l.cleanup();
  }
});

test('16: a warning on stderr does not hide the reason on stdout, in the repair prompt or in the brief', async () => {
  const f = fixture();
  try {
    const script =
      'console.error("(node:1) Warning: something unrelated");for(let i=0;i<4000;i++)console.log("ok "+i+" "+"x".repeat(40));console.log("FAILED: the real reason");process.exitCode=1';
    f.d.approve(
      f.d.setPlan({
        ...plan(1),
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['AC1'], checks: [{ id: 'AC1', argv: [process.execPath, '-e', script] }] }
        ]
      } as any)
    );
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    const t = f.d.task('T1');
    assert.equal(t.state, 'needs_fix');
    assert.match(t.findings, /FAILED: the real reason/, 'the reason reaches the executor');
    assert.match(t.findings, /Warning: something unrelated/);
    assert.match(t.findings, /stdout \(end\):/);
    assert.match(t.findings, /stderr \(end\):/);
    assert.ok(t.findings.length <= 6000);
    // (The brief has 900 characters: on a machine where every Node process adds its own warning to stderr, the end of stderr may be that
    // warning and not this one. What must hold is that the reason is there and that stderr has its own part.)
    // (v0.7.0: the end of stderr may also be cut in the middle of a line, so the part may start with a space: it must have text, not a first letter.)
    const out = f.d.brief('T1').checks.results[0].output;
    assert.match(out, /FAILED: the real reason/, "and the manager's brief");
    assert.match(out, /^stdout \(end\):/);
    assert.ok(out.length <= 900);
    const errPart = out.split('\nstderr (end):\n');
    assert.equal(errPart.length, 2, 'stderr has its own part');
    assert.ok(errPart[1].trim().length > 0, 'and it has text');
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(last(f).prompt, /FAILED: the real reason/, 'the repair prompt as sent');
  } finally {
    f.cleanup();
  }
  // One stream only is shown as it was, without headings. Checked on the function itself: on a machine where every Node process prints
  // a warning (the reviewer's did), no check run through the supervisor has an empty stderr, and a test must not depend on that.
  assert.equal(checkOutput({ stdout: 'only stdout: wrong\n', stderr: '' }, 1500), 'only stdout: wrong');
  assert.equal(checkOutput({ stdout: '', stderr: 'only stderr\n' }, 1500), 'only stderr');
  assert.equal(checkOutput({ stdout: 'a'.repeat(5000), stderr: '' }, 1500).length, 1500);
  assert.equal(checkOutput({}, 1500), '');
  const both = checkOutput({ stdout: 'o'.repeat(5000) + '\nREASON', stderr: 'e'.repeat(5000) + '\nWARN' }, 1500);
  assert.ok(both.length <= 1500);
  assert.match(both, /^stdout \(end\):\n/);
  assert.match(both, /REASON\nstderr \(end\):\n/);
  assert.match(both, /WARN$/);
  assert.ok(
    both.split('stderr (end):')[0].length > both.split('stderr (end):')[1].length * 2,
    'stdout gets the larger share'
  );
  assert.equal(
    checkOutput({ stdout: 'reason', stderr: 'w' }, 1500),
    'stdout (end):\nreason\nstderr (end):\nw',
    'a short warning takes only the room it needs'
  );
});

test('team: who works is chosen for a plan. Another plan starts with no team; a new version of a draft and added tasks keep it', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam(
      { subagents: { text: 'FIRST plan helpers' }, coordinator: 'Claude Sonnet 5.5 high', reviewer: 'Codex high' },
      'للخطة الأولى'
    );
    f.d.abandon('cancelled');
    const h = f.d.setPlan({ ...plan(1), title: 'an independent plan' });
    assert.deepEqual(f.d.team(), { tasks: {} }, 'nothing is carried from a previous plan');
    const ev = f.d.all('event').filter((e: any) => e.type === 'team_not_carried_over');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].by, h);
    assert.equal(ev[0].team.subagents.text, 'FIRST plan helpers');
    assert.equal(ev[0].team.coordinator, 'Claude Sonnet 5.5 high');
    f.d.approve(h);
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team, undefined);
    assert.match(last(f).prompt, /Implement only this task/);
  } finally {
    f.cleanup();
  }
  // The manager asks who works BEFORE it plans. A choice recorded with no plan in progress is for the plan that comes next, and stays.
  const k = fixture();
  try {
    k.d.setTeam({ subagents: { text: 'chosen before the first plan' } }, 'قبل أول خطة');
    k.d.approve(k.d.setPlan(plan(1)));
    assert.equal(k.d.team().subagents!.text, 'chosen before the first plan');
    k.d.abandon('cancelled');
    k.d.setTeam({ subagents: { text: 'chosen for the second plan' }, reviewer: 'Codex high' }, 'للخطة الثانية');
    const h = k.d.setPlan({ ...plan(1), title: 'second' });
    assert.equal(k.d.team().subagents!.text, 'chosen for the second plan');
    assert.equal(k.d.team().reviewer, 'Codex high');
    // (v0.6.3: the first plan's team is set aside, on record, at the moment the owner chooses for the second: once.)
    assert.equal(k.d.all('event').filter((e: any) => e.type === 'team_not_carried_over').length, 1);
    k.d.approve(h);
    await k.d.dispatch('T1', null, k.adapter);
    assert.equal(last(k).contract.team.how, 'chosen for the second plan');
    // Said during that plan, it is that plan's: the third plan does not inherit it.
    k.d.setTeam({ subagents: { text: 'changed mid-plan' } }, 'غيّر الوكلاء');
    await done(k);
    k.d.abandon('cancelled');
    k.d.setPlan({ ...plan(1), title: 'third' });
    assert.deepEqual(k.d.team(), { tasks: {} });
    assert.equal('chosenFor' in k.d.team(), false, 'the bookkeeping is not part of what the manager reads');
  } finally {
    k.cleanup();
  }
  // A record from before 0.6.2 does not say which plan its team was chosen for. With a previous plan on record it is not assumed.
  const o = fixture();
  try {
    o.d.approve(o.d.setPlan(plan(1)));
    o.d.abandon('cancelled');
    o.d.put('team', 'main', { subagents: { text: 'from an older version' }, tasks: {} });
    o.d.setPlan({ ...plan(1), title: 'next' });
    assert.deepEqual(o.d.team(), { tasks: {} });
    assert.equal(o.d.all('event').filter((e: any) => e.type === 'team_not_carried_over').length, 1);
  } finally {
    o.cleanup();
  }
  const g = fixture();
  try {
    g.d.setPlan(plan(1));
    g.d.setTeam({ subagents: { text: 'draft team' } }, 'للمسودة');
    g.d.setPlan({ ...plan(2), title: 'second draft' });
    assert.equal(g.d.team().subagents!.text, 'draft team', 'a new version of the draft is the same planning');
    g.d.approve(g.d.get('plan').hash);
    await g.d.dispatch('T1', null, g.adapter);
    await done(g);
    const a = await (async () => {
      await g.d.dispatchReview('T1', 'review', g.adapter);
      const x = g.d.all('attempt').at(-1);
      g.adapter.finish(x, ok(last(g).contract));
      await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    })();
    void a;
    const am = g.d.prepareAmendment({ tasks: [{ id: 'T9', goal: 'more', criteria: ['AC1'], checks: [] }] });
    g.d.approve(am, { via: 'chat', said: 'ضيفها' });
    assert.equal(g.d.team().subagents!.text, 'draft team', 'added tasks are the same plan');
  } finally {
    g.cleanup();
  }
});

test('team, command line: plan says what was not carried over, so the manager asks instead of assuming', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      mk = (title: string) =>
        writeFileSync(
          file,
          JSON.stringify({
            title,
            readiness: { summary: 'nothing needed', items: [] },
            allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
            tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
          })
        );
    mk('first');
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    assert.equal(
      l.director('team', '--subagents', 'Codex gpt-6.2-sol at high effort', '--owner-said', 'الوكلاء كوديكس').status,
      0
    );
    assert.equal(l.director('abandon', '--reason', 'cancelled').status, 0);
    mk('second');
    const r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      r.stderr,
      /NOTE: the team the owner chose for the previous plan does not apply to this one \(sub-agents: Codex gpt-6\.2-sol at high effort\)/
    );
    assert.match(r.stderr, /ask the owner who works on this plan/);
    assert.equal(JSON.parse(l.director('team').stdout).team.subagents, undefined);
    const readme = readFileSync(join(root, 'docs', 'GUIDE.md'), 'utf8');
    assert.match(
      readme,
      /No default and no choice carries over from an earlier plan/,
      'what the guide has always said'
    );
    assert.match(
      readFileSync(join(root, 'templates', 'manager', 'guides', 'team.md'), 'utf8'),
      /Who works is chosen per plan/
    ); // v0.13.0: its guide
  } finally {
    l.cleanup();
  }
});
