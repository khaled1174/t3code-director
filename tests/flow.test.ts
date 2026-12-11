import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, approve, plan } from './helpers.ts';

test('approval binds the exact plan and dependencies cannot be bypassed', async () => {
  const f = fixture();
  try {
    const h = f.d.setPlan(plan(2));
    await assert.rejects(f.d.dispatch('T1', 'worker', f.adapter), /approved|paused/);
    assert.throws(() => f.d.approve('wrong'), /hash/);
    f.d.approve(h);
    await assert.rejects(f.d.dispatch('T2', 'worker', f.adapter), /depend/);
    assert.equal(f.d.status().attempts.length, 0);
  } finally {
    f.cleanup();
  }
});
test('a lost receipt survives reopening and reconciles without sending the task twice', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.adapter.uncertain = true;
    await f.d.dispatch('T1', 'worker', f.adapter);
    assert.equal(f.d.status().tasks[0].state, 'delivery_unknown');
    f.d.close();
    const { Director } = await import('../src/director.ts');
    f.d = new Director(join(f.root, 'state.sqlite'));
    f.adapter.uncertain = false;
    await f.d.tick(f.adapter);
    assert.equal(f.d.status().tasks[0].state, 'running');
    assert.equal(f.adapter.sends.filter(x => x.threadId === 'worker').length, 1);
  } finally {
    f.cleanup();
  }
});
test('pause and revocation are rechecked after live inspection before any send', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.adapter.afterInspect = () => f.d.pause();
    await assert.rejects(f.d.dispatch('T1', 'worker', f.adapter), /paused/);
    assert.equal(f.adapter.sends.length, 0);
    f.adapter.afterInspect = undefined;
    f.d.resume();
    f.d.revoke();
    await assert.rejects(f.d.dispatch('T1', 'worker', f.adapter), /approved|paused/);
  } finally {
    f.cleanup();
  }
});
test('only independent checks and a different reviewer can complete work', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter);
    assert.equal(f.d.status().tasks[0].state, 'reported_done');
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter), /check/);
    await f.d.runChecks('T1');
    await assert.rejects(f.d.dispatchReview('T1', 'worker', f.adapter), /review/);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    const r = f.d.status().attempts.find((x: any) => x.kind === 'review');
    const hash = f.d.status().tasks[0].sourceHash;
    f.adapter.finish(r, { taskId: 'T1', attemptId: r.id, status: 'pass', sourceHash: hash, criteria: { AC1: true } });
    await f.d.tick(f.adapter);
    await f.d.tick(f.adapter);
    assert.equal(f.d.status().tasks[0].state, 'verified_done');
    assert.equal(f.d.status().inbox.filter((x: any) => x.attemptId === r.id).length, 1);
  } finally {
    f.cleanup();
  }
});
test('retiring a session keeps pending work and forbids an overlapping replacement writer', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    f.d.retireSession('worker');
    f.d.registerSession({
      threadId: 'replacement',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'approved-model'
    });
    await assert.rejects(f.d.dispatch('T1', 'replacement', f.adapter), /pending|running/);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, undefined, 'interrupted');
    await f.d.tick(f.adapter);
    f.d.retry('T1');
    await f.d.dispatch('T1', 'replacement', f.adapter);
    assert.equal(f.d.status().attempts.filter((x: any) => x.kind === 'execute').length, 2);
  } finally {
    f.cleanup();
  }
});
test('a completed turn with live or unknown descendants is not completed work', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    for (const children of [true, null]) {
      f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' }, 'completed', children);
      await f.d.tick(f.adapter);
      assert.equal(f.d.status().tasks[0].state, 'running');
    }
  } finally {
    f.cleanup();
  }
});
test('quota blocks externally without consuming repair attempts or inventing retry time', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'failed', hasLiveChildren: false, reason: 'quota' });
    await f.d.tick(f.adapter);
    const t = f.d.status().tasks[0];
    assert.equal(t.state, 'blocked_external');
    assert.equal(t.reason, 'quota');
    assert.equal(t.repairs, 0);
    assert.equal(t.retryAt, null);
  } finally {
    f.cleanup();
  }
});
test('source drift invalidates mechanical evidence instead of accepting a stale review', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter);
    await f.d.runChecks('T1');
    writeFileSync(join(f.project, 'changed.ts'), 'changed after checks');
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter), /source/);
    assert.notEqual(f.d.status().tasks[0].state, 'verified_done');
  } finally {
    f.cleanup();
  }
});
test('the process lease refuses a second tick even within the same process', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let release!: () => void;
    const wait = new Promise<void>(r => {
      release = r;
    });
    const original = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id => {
      await wait;
      return original(id);
    };
    const first = f.d.dispatch('T1', 'worker', f.adapter);
    await assert.rejects(f.d.tick(f.adapter), /busy/);
    release();
    await first;
  } finally {
    f.cleanup();
  }
});
