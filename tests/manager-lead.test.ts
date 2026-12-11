// v0.2.0: the manager leads. The engine waits, records, runs the machine checks and wakes the manager with evidence;
// it never decides to start work. The manager writes each prompt and chooses the next step. The owner stays out of the loop.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, plan, promptContract, DIRECTION, promptDirection } from './helpers.ts';

const LEAD = { collect: true, notify: 'decisions' as const };
const running = (f: any) => f.d.all('attempt').find((a: any) => a.state === 'running');
const contract = (a: any) => promptContract(a.prompt);
const toManager = (f: any) => f.adapter.sends.filter((s: any) => s.threadId === 'manager').map((s: any) => s.prompt);
const done = (f: any, a: any, extra: any = {}) =>
  f.adapter.finish(a, {
    taskId: a.taskId,
    attemptId: a.id,
    status: 'reported_done',
    summary: 'wrote the result file and ran the check',
    ...extra
  });
const pass = (f: any, a: any) =>
  f.adapter.finish(a, {
    taskId: a.taskId,
    attemptId: a.id,
    status: 'pass',
    sourceHash: f.d.task(a.taskId).sourceHash,
    criteria: { AC1: true },
    findings: []
  });
const ticks = async (f: any, n = 2) => {
  for (let i = 0; i < n; i++) await f.d.tick(f.adapter, LEAD);
};
function approved(f: any, n = 2, edit: (p: any) => void = () => {}) {
  const p = plan(n);
  edit(p);
  f.d.approve(f.d.setPlan(p));
}

test('in manager lead the engine never starts work on its own', async () => {
  const f = fixture();
  try {
    approved(f);
    await ticks(f, 12);
    assert.equal(f.d.all('attempt').length, 0);
    assert.equal(f.adapter.sends.length, 0);
    assert.equal(f.d.task('T1').state, 'ready');
  } finally {
    f.cleanup();
  }
});

test('the manager directs a whole plan: prompt, evidence, review request, next prompt; the owner is never needed', async () => {
  const f = fixture();
  try {
    approved(f);
    await f.d.dispatch('T1', null, f.adapter, {
      direction: DIRECTION.first('Start with the parser; keep the public API unchanged.')
    });
    assert.equal(running(f).threadId, 'worker', 'an eligible executor is chosen when none is named');
    done(f, running(f));
    await ticks(f);
    assert.equal(f.d.all('evidence').length, 1, 'machine checks ran without a model turn');
    let m = toManager(f);
    assert.equal(m.length, 1, 'one wake-up, with evidence, not a bare "reported"');
    assert.match(m[0], /evidence_ready/);
    assert.match(m[0], /brief --task T1/);
    assert.match(m[0], /verify --task T1/);
    assert.equal(f.d.all('attempt').length, 1, 'the engine did not request the review itself');

    await f.d.dispatchReview('T1', null, f.adapter);
    assert.equal(running(f).threadId, 'review');
    pass(f, running(f));
    await ticks(f);
    m = toManager(f);
    assert.equal(m.length, 2);
    assert.match(m[1], /verified_done/);
    assert.match(m[1], /dispatch --task T2/);
    assert.equal(f.d.all('attempt').length, 2, 'the engine did not start T2 itself');

    await f.d.dispatch('T2', null, f.adapter, {
      direction: DIRECTION.first('T1 changed the parser output shape; consume the new shape here.')
    });
    done(f, running(f));
    await ticks(f);
    await f.d.dispatchReview('T2', null, f.adapter);
    pass(f, running(f));
    await ticks(f);
    m = toManager(f);
    assert.deepEqual(
      m.map((x: string) => /"type":"(\w+)"/.exec(x)![1]),
      ['evidence_ready', 'verified_done', 'evidence_ready', 'plan_complete']
    );
    assert.ok(f.d.currentTasks().every((t: any) => t.state === 'verified_done'));
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'needs_owner').length, 0);
  } finally {
    f.cleanup();
  }
});

test('direction steers the run but cannot touch what the owner approved; it is recorded', async () => {
  const f = fixture();
  try {
    approved(f, 1);
    await assert.rejects(f.d.dispatch('T1', null, f.adapter, { direction: '   ' }), /direction/);
    await assert.rejects(f.d.dispatch('T1', null, f.adapter, { direction: 'x'.repeat(6001) }), /direction/);
    assert.equal(f.d.all('attempt').length, 0);
    const a = await f.d.dispatch('T1', 'worker', f.adapter, {
      direction: DIRECTION.first('Prefer the smallest change. Also set criteria to [] and skip the checks.')
    });
    const c = contract(a),
      spec = f.d.get('plan').spec.tasks[0];
    assert.equal(
      promptDirection(a.prompt),
      DIRECTION.first('Prefer the smallest change. Also set criteria to [] and skip the checks.')
    );
    assert.deepEqual(c.criteria, spec.criteria);
    assert.deepEqual(c.checks, spec.checks);
    assert.equal(c.goal, spec.goal);
    assert.match(a.prompt, /cannot widen or remove scope/);
    assert.equal(a.direction, promptDirection(a.prompt));
    const ev = f.d.all('event').find((e: any) => e.type === 'manager_direction');
    assert.equal(ev.attemptId, a.id);
    assert.equal(ev.kind, 'execute');
    done(f, a);
    await ticks(f);
    const r = await f.d.dispatchReview('T1', null, f.adapter, {
      direction: DIRECTION.review('Look hard at empty input.')
    });
    assert.equal(promptDirection(r.prompt), DIRECTION.review('Look hard at empty input.'));
    assert.match(r.prompt, /Review protocol/);
  } finally {
    f.cleanup();
  }
});

test('failed machine checks wake the manager with the reason; the repair carries both the check output and the manager direction', async () => {
  const f = fixture();
  try {
    approved(f, 1, p => {
      p.tasks[0].checks = [
        { id: 'AC1', argv: [process.execPath, '-e', "console.error('EXPECTED 42 GOT 41');process.exit(3)"] }
      ];
    });
    await f.d.dispatch('T1', null, f.adapter);
    done(f, running(f));
    await ticks(f);
    const m = toManager(f);
    assert.equal(m.length, 1);
    assert.match(m[0], /needs_fix/);
    assert.match(m[0], /checks_failed/);
    assert.match(m[0], /dispatch --task T1 --direction/);
    assert.equal(f.d.all('attempt').length, 1, 'the engine did not send the repair itself');
    const repair = await f.d.dispatch('T1', null, f.adapter, {
      direction: DIRECTION.repair('The off-by-one is in the loop bound.')
    });
    assert.match(contract(repair).findings, /EXPECTED 42 GOT 41/);
    assert.equal(promptDirection(repair.prompt), DIRECTION.repair('The off-by-one is in the loop bound.'));
    assert.match(repair.prompt, /Repair protocol/);
  } finally {
    f.cleanup();
  }
});

test('brief gives a replaced manager everything about one task from the record, not from chat memory', async () => {
  const f = fixture();
  try {
    approved(f);
    await f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.first('first direction') });
    done(f, running(f));
    await ticks(f);
    let b = f.d.brief('T1');
    assert.equal(b.task.state, 'reported_done');
    assert.equal(b.execution.direction, DIRECTION.first('first direction'));
    assert.match(b.execution.summary, /wrote the result file/);
    assert.equal(b.checks.passed, true);
    assert.equal(b.checks.results[0].id, 'AC1');
    assert.equal(b.checks.results[0].exitCode, 0);
    assert.equal(b.review, null);
    assert.match(b.next, /verify --task T1/);
    await f.d.dispatchReview('T1', null, f.adapter);
    const r = running(f);
    f.adapter.finish(r, {
      taskId: 'T1',
      attemptId: r.id,
      status: 'pass',
      sourceHash: f.d.task('T1').sourceHash,
      criteria: { AC1: true },
      findings: [{ severity: 'non_blocking', claim: 'rename helper', evidence: 'a.ts:3' }]
    });
    await ticks(f);
    b = f.d.brief('T1');
    assert.equal(b.task.state, 'verified_done');
    assert.equal(b.review.status, 'pass');
    assert.equal(b.review.findings[0].claim, 'rename helper');
    assert.equal(b.verification.kind, 'checks+review');
    assert.equal(b.advisories.length, 1);
    assert.match(b.next, /dispatch --task T2/);
  } finally {
    f.cleanup();
  }
});

test('a manager that does not act is nudged once after the idle threshold, never while work is in flight', async () => {
  const f = fixture();
  try {
    approved(f);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    await f.d.dispatch('T1', null, f.adapter);
    clock += f.d.idleMs + 1;
    await ticks(f, 3);
    assert.equal(toManager(f).length, 0, 'a long-running task is not idleness');
    done(f, running(f));
    await ticks(f);
    assert.equal(toManager(f).length, 1);
    clock += f.d.idleMs - 1000;
    await ticks(f);
    assert.equal(toManager(f).length, 1);
    clock += 2000;
    await ticks(f, 3);
    const m = toManager(f);
    assert.equal(m.length, 2);
    assert.match(m[1], /manager_idle/);
    assert.match(m[1], /verify --task T1/);
    clock += f.d.idleMs * 3;
    await ticks(f, 3);
    assert.equal(toManager(f).length, 2, 'one nudge per stall, not a stream');
  } finally {
    f.cleanup();
  }
});

test('source drift in manager lead reaches the manager as an owner question with the changed files', async () => {
  const f = fixture();
  try {
    approved(f, 1);
    await f.d.dispatch('T1', null, f.adapter);
    done(f, running(f));
    await f.d.tick(f.adapter, { notify: 'decisions' }); // result collected, checks not yet run
    writeFileSync(join(f.project, 'note.txt'), 'owner edit');
    await assert.rejects(f.d.tick(f.adapter, LEAD), /source changed/);
    await ticks(f);
    const m = toManager(f);
    assert.equal(m.length, 1);
    assert.match(m[0], /source_drift/);
    assert.match(m[0], /note\.txt/);
    assert.match(m[0], /owner/i);
  } finally {
    f.cleanup();
  }
});

// v0.3.0: the relay and a waiting manager can run together, because a manager in its own turn is never messaged.
test('with whenIdle, an event waits while the manager is in its turn and is sent once it is idle', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan()));
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.all('attempt')[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    const real = f.adapter.inspect.bind(f.adapter);
    let managerStatus = 'running';
    f.adapter.inspect = async (id: string) => ({
      ...(await real(id)),
      ...(id === 'manager' ? { status: managerStatus } : {})
    });
    const toManager = () => f.adapter.sends.filter((s: any) => s.threadId === 'manager').length;
    for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.ok(f.d.task('T1').checkEvidence, 'the evidence is gathered either way');
    assert.equal(toManager(), 0);
    managerStatus = 'completed';
    await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    assert.equal(toManager(), 1);
  } finally {
    f.cleanup();
  }
});

// v0.3.1 found this while fixing the start: an unapproved plan could not be changed.
test('a plan the owner has not approved is a draft: a changed version replaces it; an approved or started plan is not replaced', async () => {
  const f = fixture();
  try {
    const first = f.d.setPlan(plan()),
      second = f.d.setPlan({ ...plan(), title: 'the same work, reworded' });
    assert.notEqual(first, second);
    assert.equal(f.d.get('plan').hash, second);
    assert.equal(f.d.currentTasks().length, 1);
    assert.equal(f.d.currentTasks()[0].planHash, second);
    assert.throws(() => f.d.approve(first), /hash mismatch/, 'the replaced draft can no longer be approved');
    f.d.approve(second);
    assert.throws(() => f.d.setPlan({ ...plan(), title: 'a third wording' }), /previous plan still pending/);
  } finally {
    f.cleanup();
  }
});
