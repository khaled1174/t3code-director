// Review fixes 2026-12-02: every unresolved state must have a recorded owner exit, and no stall may stay silent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, plan, approve } from './helpers.ts';
import { NotSent } from '../src/director.ts';

const done = (f: any, a: any) => f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
const pass = (f: any, a: any) =>
  f.adapter.finish(a, {
    taskId: a.taskId,
    attemptId: a.id,
    status: 'pass',
    sourceHash: f.d.task(a.taskId).sourceHash,
    criteria: { AC1: true }
  });
const running = (f: any) => f.d.all('attempt').find((a: any) => a.state === 'running');
const alerts = (f: any) =>
  f.d
    .all('inbox')
    .filter((e: any) => e.type === 'needs_owner')
    .map((e: any) => e.reason);
async function drive(f: any, ticks = 12) {
  for (let i = 0; i < ticks; i++) {
    await f.d.tick(f.adapter, { advance: true });
    const a = running(f);
    if (a) a.kind === 'execute' ? done(f, a) : pass(f, a);
  }
}

test('a transport failure that provably sent nothing is not_sent, visible, retryable and costs no run', async () => {
  const f = fixture();
  try {
    const p = plan();
    p.maxRuns = 2;
    f.d.approve(f.d.setPlan(p));
    const send = f.adapter.send.bind(f.adapter);
    f.adapter.send = async () => {
      throw new NotSent('spawn t3 ENOENT');
    };
    for (let i = 0; i < 4; i++) await f.d.tick(f.adapter, { advance: true });
    const t = f.d.task('T1');
    assert.equal(t.state, 'blocked_external');
    assert.equal(t.reason, 'transport_unavailable');
    assert.equal(t.quiescent, true);
    assert.equal(f.d.all('attempt').length, 1, 'must not create an attempt per tick');
    assert.equal(f.d.all('attempt')[0].outcome, 'not_sent');
    assert.deepEqual(alerts(f), ['transport_unavailable']);
    f.adapter.send = send;
    f.d.retry('T1');
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done', 'the failed transport must not consume the 2-run budget');
  } finally {
    f.cleanup();
  }
});

test('unknown delivery alerts the owner once after the stall threshold and resolves as not-delivered only with live proof', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    const send = f.adapter.send.bind(f.adapter);
    f.adapter.send = async () => {
      throw new Error('connection reset');
    };
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'delivery_unknown');
    assert.deepEqual(alerts(f), [], 'no alert before the threshold');
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    assert.deepEqual(alerts(f), ['delivery_unknown']);
    const a = f.d.all('attempt')[0];
    await assert.rejects(f.d.resolveAttempt(a.id, 'not-delivered', '', f.adapter), /reason/);
    const inspect = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async (id: string) => ({ ...(await inspect(id)), status: 'running' });
    await assert.rejects(f.d.resolveAttempt(a.id, 'not-delivered', 'T3 was down', f.adapter), /busy/);
    f.adapter.inspect = inspect;
    await f.d.resolveAttempt(a.id, 'not-delivered', 'T3 was down; thread shows no such message', f.adapter);
    assert.equal(f.d.task('T1').state, 'ready');
    assert.equal(f.d.get('attempt', a.id).outcome, 'not_sent');
    const ev = f.d.all('event').find((e: any) => e.type === 'owner_resolution');
    assert.equal(ev.reason, 'T3 was down; thread shows no such message');
    assert.equal(ev.verified, true);
    f.adapter.send = send;
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});

test('not-delivered is refused when the marker is actually in the thread', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.adapter.uncertain = true;
    await f.d.dispatch('T1', 'worker', f.adapter); // accepted remotely, receipt lost
    const a = f.d.all('attempt')[0];
    await assert.rejects(f.d.resolveAttempt(a.id, 'not-delivered', 'I think it never arrived', f.adapter), /delivered/);
    assert.equal(f.d.get('attempt', a.id).state, 'unknown');
    assert.equal(f.adapter.sends.filter((s: any) => s.threadId === 'worker').length, 1);
  } finally {
    f.cleanup();
  }
});

test('a superseded run resolved as finished goes to independent checks and review, never to trusted completion', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.tick(f.adapter, { advance: true });
    const a = f.d.all('attempt')[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'unknown',
      hasLiveChildren: false,
      reason: 'newer_or_missing_run'
    });
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.throws(() => f.d.retry('T1'), /unresolved/);
    await f.d.resolveAttempt(a.id, 'finished', 'I typed in the worker thread after it finished', f.adapter);
    const t = f.d.task('T1');
    assert.equal(t.state, 'reported_done');
    assert.equal(t.checkEvidence, null);
    assert.ok(t.sourceHash);
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.ok(
      f.d.all('evidence').some((e: any) => e.passed),
      'machine evidence still required'
    );
    assert.equal(f.d.get('attempt', a.id).outcome, 'owner_finished');
  } finally {
    f.cleanup();
  }
});

test('a lost review run is resolved as stopped and reviewed again; a verdict can never be asserted by the owner', async () => {
  const f = fixture();
  try {
    approve(f.d);
    for (let i = 0; i < 6 && !f.d.all('attempt').some((a: any) => a.kind === 'review'); i++) {
      await f.d.tick(f.adapter, { advance: true });
      const a = running(f);
      if (a?.kind === 'execute') done(f, a);
    }
    const r = f.d.all('attempt').find((a: any) => a.kind === 'review');
    f.adapter.observations.set(r.runId, {
      runId: r.runId,
      status: 'unknown',
      hasLiveChildren: false,
      reason: 'newer_or_missing_run'
    });
    await f.d.tick(f.adapter, { advance: true });
    await assert.rejects(f.d.resolveAttempt(r.id, 'finished', 'looked fine to me', f.adapter), /verdict/);
    await f.d.resolveAttempt(r.id, 'stopped', 'review thread was reused', f.adapter);
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.ok(f.d.task('T1').checkEvidence);
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.equal(f.d.all('attempt').filter((a: any) => a.kind === 'execute').length, 1, 'no second implementation');
    assert.equal(f.d.all('attempt').filter((a: any) => a.kind === 'review').length, 2);
  } finally {
    f.cleanup();
  }
});

test('source drift names the changed files and the owner can accept it with a reason; checks and review run again', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.tick(f.adapter, { advance: true });
    done(f, running(f));
    await f.d.tick(f.adapter, {});
    const before = f.d.task('T1').sourceHash;
    writeFileSync(join(f.project, 'note.txt'), 'owner typo fix');
    await assert.rejects(f.d.tick(f.adapter, { advance: true }), /source changed/);
    const t = f.d.task('T1');
    assert.equal(t.reason, 'source_drift');
    assert.deepEqual(f.d.all('inbox').find((e: any) => e.reason === 'source_drift').detail, ['note.txt']);
    assert.throws(() => f.d.retry('T1'), /cannot retry/);
    assert.throws(() => f.d.accept('T1', ''), /reason/);
    f.d.accept('T1', 'my own typo fix, unrelated');
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.notEqual(f.d.task('T1').sourceHash, before);
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.equal(f.d.all('event').find((e: any) => e.type === 'owner_accepted').was, 'source_drift');
  } finally {
    f.cleanup();
  }
});

test('a stuck plan can be abandoned with a reason once nothing is in flight, and a new plan continues in the same database', async () => {
  const f = fixture();
  try {
    const p = plan(2);
    p.maxRepairs = 0;
    f.d.approve(f.d.setPlan(p));
    await f.d.tick(f.adapter, { advance: true });
    assert.throws(() => f.d.abandon('give up'), /in flight|resolve/);
    const a = running(f);
    done(f, a);
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    const r = running(f);
    f.adapter.finish(r, {
      taskId: 'T1',
      attemptId: r.id,
      status: 'fail',
      sourceHash: f.d.task('T1').sourceHash,
      criteria: { AC1: false },
      findings: 'wrong'
    });
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').reason, 'repair_limit');
    assert.throws(() => f.d.setPlan({ ...plan(1), title: 'next' }), /pending/);
    f.d.abandon('repair limit reached; replanning with a narrower task');
    assert.deepEqual(
      f.d.currentTasks().map((t: any) => t.state),
      ['abandoned', 'abandoned']
    );
    assert.equal(f.d.get('control').approved, null);
    const attempts = f.d.all('attempt').length;
    const h = f.d.setPlan({ ...plan(1), title: 'next' });
    f.d.approve(h);
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.ok(f.d.all('attempt').length > attempts, 'history of the abandoned plan is kept');
    assert.equal(
      f.d.all('event').find((e: any) => e.type === 'plan_abandoned').reason,
      'repair limit reached; replanning with a narrower task'
    );
  } finally {
    f.cleanup();
  }
});

test('no eligible session is reported with per-session reasons after the stall threshold, not silently forever', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    const inspect = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async (id: string) => ({
      ...(await inspect(id)),
      model: id === 'worker' ? 'other-model' : 'approved-review'
    });
    for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { advance: true });
    assert.deepEqual(alerts(f), []);
    clock += f.d.stallMs + 1;
    for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { advance: true });
    assert.deepEqual(alerts(f), ['no_eligible_session']);
    assert.match(JSON.stringify(f.d.all('inbox')[0].detail), /worker.*model changed/);
    f.adapter.inspect = inspect;
    await drive(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});

test('an unconfirmed manager notification is resent once after the threshold, then recorded as undelivered', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    f.adapter.uncertain = true;
    f.adapter.reconcile = async () => null;
    f.d.eventOnce('e1', { type: 'needs_owner', reason: 'test' });
    await f.d.tick(f.adapter);
    await f.d.tick(f.adapter);
    assert.equal(f.adapter.sends.length, 1);
    assert.equal(f.d.get('inbox', 'e1').notification, 'unknown');
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter);
    await f.d.tick(f.adapter);
    assert.equal(f.adapter.sends.length, 2, 'one bounded resend; duplicates are idempotent by event id');
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter);
    await f.d.tick(f.adapter);
    assert.equal(f.adapter.sends.length, 2);
    assert.equal(f.d.get('inbox', 'e1').notification, 'undelivered');
    assert.ok(f.d.all('event').some((e: any) => e.type === 'notification_undelivered'));
  } finally {
    f.cleanup();
  }
});

test('exceptions-only notification suppresses routine progress but always reports plan completion', async () => {
  const f = fixture();
  try {
    approve(f.d);
    for (let i = 0; i < 12; i++) {
      await f.d.tick(f.adapter, { advance: true, notify: 'exceptions' });
      const a = running(f);
      if (a) a.kind === 'execute' ? done(f, a) : pass(f, a);
    }
    assert.equal(f.d.task('T1').state, 'verified_done');
    const toManager = f.adapter.sends.filter((s: any) => s.threadId === 'manager');
    assert.equal(toManager.length, 1);
    assert.match(toManager[0].prompt, /plan_complete/);
    assert.ok(f.d.all('inbox').some((e: any) => e.notification === 'suppressed'));
  } finally {
    f.cleanup();
  }
});

test('an idle thread without a result is waited on for the stall threshold, then becomes a resolvable owner question', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    await f.d.tick(f.adapter, { advance: true });
    const a = f.d.all('attempt')[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'unknown',
      hasLiveChildren: false,
      reason: 'idle_without_result'
    });
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'running');
    assert.deepEqual(alerts(f), []);
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').reason, 'idle_without_result');
    assert.deepEqual(alerts(f), ['idle_without_result']);
    await f.d.resolveAttempt(a.id, 'stopped', 'the run never produced anything', f.adapter);
    assert.equal(f.d.task('T1').state, 'ready');
  } finally {
    f.cleanup();
  }
});
