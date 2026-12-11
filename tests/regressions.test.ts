import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, approve, plan } from './helpers.ts';

async function reviewed(f: ReturnType<typeof fixture>) {
  approve(f.d);
  await f.d.dispatch('T1', 'worker', f.adapter);
  let a = f.d.status().attempts[0];
  f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
  await f.d.tick(f.adapter);
  await f.d.runChecks('T1');
  await f.d.dispatchReview('T1', 'review', f.adapter);
  return f.d.status().attempts.find((a: any) => a.kind === 'review');
}
test('pausing before a review result arrives prevents acceptance until explicit resume', async () => {
  const f = fixture();
  try {
    const a = await reviewed(f);
    f.d.pause();
    f.adapter.finish(a, {
      taskId: 'T1',
      attemptId: a.id,
      status: 'pass',
      sourceHash: f.d.task('T1').sourceHash,
      criteria: { AC1: true }
    });
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').state, 'verifying');
    f.d.resume();
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});
test('quota during review retries the review phase without implementing the task again', async () => {
  const f = fixture();
  try {
    const a = await reviewed(f);
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'failed', hasLiveChildren: false, reason: 'quota' });
    await f.d.tick(f.adapter);
    f.d.retry('T1');
    assert.equal(f.d.task('T1').state, 'reported_done');
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.status().attempts.filter((a: any) => a.kind === 'execute').length, 1);
    assert.equal(f.d.status().attempts.filter((a: any) => a.kind === 'review').length, 2);
  } finally {
    f.cleanup();
  }
});
test('invalid model authorization cannot be accepted as a substring allowlist', () => {
  const f = fixture();
  try {
    const p: any = plan();
    p.allowedModels = 'approved-model-other';
    assert.throws(() => f.d.setPlan(p), /model/);
  } finally {
    f.cleanup();
  }
});
test('repair exhaustion requests owner attention without launching another provider run', async () => {
  const f = fixture();
  try {
    const p = plan();
    p.maxRepairs = 0;
    f.d.approve(f.d.setPlan(p));
    await f.d.dispatch('T1', 'worker', f.adapter);
    let a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter);
    await f.d.runChecks('T1');
    await f.d.dispatchReview('T1', 'review', f.adapter);
    a = f.d.status().attempts.find((x: any) => x.kind === 'review');
    f.adapter.finish(a, {
      taskId: 'T1',
      attemptId: a.id,
      status: 'fail',
      sourceHash: f.d.task('T1').sourceHash,
      criteria: { AC1: false },
      findings: 'the result is wrong'
    });
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').state, 'awaiting_owner');
    const n = f.d.status().attempts.length;
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.status().attempts.length, n);
  } finally {
    f.cleanup();
  }
});
test('a completed plan hash cannot reset its tasks or run them again', async () => {
  const f = fixture();
  try {
    const a = await reviewed(f);
    f.adapter.finish(a, {
      taskId: 'T1',
      attemptId: a.id,
      status: 'pass',
      sourceHash: f.d.task('T1').sourceHash,
      criteria: { AC1: true }
    });
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.throws(() => f.d.setPlan(plan()), /already|existing|replay/);
    assert.equal(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});
test('explicit review rejects a byte-identical different authorized checkout', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter);
    await f.d.runChecks('T1');
    f.d.authorizeWorkspace(f.management);
    f.d.retireSession('review');
    f.d.registerSession({
      threadId: 'copy-review',
      projectId: 'p',
      workspace: f.management,
      role: 'reviewer',
      model: 'approved-review'
    });
    const original = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id => ({
      ...(await original(id)),
      workspace: id === 'copy-review' ? f.management : f.project,
      model: id === 'copy-review' ? 'approved-review' : 'approved-model'
    });
    await assert.rejects(f.d.dispatchReview('T1', 'copy-review', f.adapter), /workspace|source/);
  } finally {
    f.cleanup();
  }
});
test('an independent later task already in progress is verified before an earlier ready task', async () => {
  const f = fixture();
  try {
    const p = plan(2);
    p.tasks[1].dependsOn = [];
    f.d.approve(f.d.setPlan(p));
    await f.d.dispatch('T2', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T2', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter);
    await f.d.tick(f.adapter, { advance: true });
    assert.ok(f.d.task('T2').checkEvidence);
    assert.equal(f.d.task('T1').state, 'ready');
  } finally {
    f.cleanup();
  }
});
test('pausing in manager inspection prevents an obsolete notification send', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    const original = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id => {
      const x = await original(id);
      if (id === 'manager') f.d.pause();
      return x;
    };
    await f.d.tick(f.adapter);
    assert.equal(f.adapter.sends.filter(s => s.threadId === 'manager').length, 0);
  } finally {
    f.cleanup();
  }
});
test('superseded or unavailable remote run becomes visible unresolved work, not guessed completion', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    f.adapter.observe = async (_id, runId) => ({
      runId,
      status: 'unknown',
      hasLiveChildren: null,
      reason: 'newer_or_missing_run'
    });
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.equal(f.d.task('T1').quiescent, false);
    assert.throws(() => f.d.retry('T1'), /unresolved/);
  } finally {
    f.cleanup();
  }
});
