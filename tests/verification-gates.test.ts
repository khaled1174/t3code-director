// Review fixes 2026-12-02: the check must be out of reach of the change it judges, and "verified" must say how.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, plan, approve } from './helpers.ts';
import { describePlan } from '../src/director.ts';

const done = (f: any, a: any) => f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
const pass = (f: any, a: any) =>
  f.adapter.finish(a, {
    taskId: a.taskId,
    attemptId: a.id,
    status: 'pass',
    sourceHash: f.d.task(a.taskId).sourceHash,
    criteria: Object.fromEntries(f.d.task(a.taskId).criteria.map((c: string) => [c, true]))
  });
const running = (f: any) => f.d.all('attempt').find((a: any) => a.state === 'running');
const template = (a: any) =>
  JSON.parse(a.prompt.split('exact identity and format: ')[1].split('. Set each criterion')[0]);
async function drive(f: any, work: (a: any) => void = () => {}, ticks = 14) {
  for (let i = 0; i < ticks; i++) {
    await f.d.tick(f.adapter, { advance: true });
    const a = running(f);
    if (!a) continue;
    if (a.kind === 'execute') {
      work(a);
      done(f, a);
    } else pass(f, a);
  }
}
function guarded(f: any, extra: any = {}) {
  writeFileSync(
    join(f.project, 'check.js'),
    "require('node:assert').equal(require('node:fs').readFileSync('result.txt','utf8'),'done')"
  );
  const p: any = plan(1);
  p.tasks[0].checks = [{ id: 'AC1', argv: [process.execPath, 'check.js'] }];
  p.protectedPaths = ['check.js'];
  Object.assign(p, extra.plan ?? {});
  Object.assign(p.tasks[0], extra.task ?? {});
  f.d.approve(f.d.setPlan(p));
}

test('an executor that rewrites a protected check is stopped before the check can vouch for it', async () => {
  const f = fixture();
  try {
    guarded(f);
    await drive(f, () => writeFileSync(join(f.project, 'check.js'), 'process.exit(0)'));
    const t = f.d.task('T1');
    assert.equal(t.state, 'awaiting_owner');
    assert.equal(t.reason, 'protected_changed');
    assert.deepEqual(t.detail, ['check.js']);
    assert.equal(f.d.all('evidence').length, 0, 'the tampered check must not run as evidence');
    assert.equal(f.d.all('attempt').filter((a: any) => a.kind === 'review').length, 0);
    assert.throws(() => f.d.retry('T1'), /cannot retry/);
  } finally {
    f.cleanup();
  }
});

test('honest work under protected paths verifies clean, and a repair cannot reset the protected baseline', async () => {
  const f = fixture();
  try {
    guarded(f);
    let n = 0;
    await drive(f, () => {
      if (++n === 1) writeFileSync(join(f.project, 'result.txt'), 'wrong');
      else writeFileSync(join(f.project, 'check.js'), 'process.exit(0)');
    });
    assert.equal(
      f.d.task('T1').reason,
      'protected_changed',
      'second attempt tampered: baseline is from the first dispatch'
    );
    f.cleanup();
    const g = fixture();
    try {
      guarded(g);
      await drive(g, () => writeFileSync(join(g.project, 'result.txt'), 'done'));
      assert.equal(g.d.task('T1').state, 'verified_done');
      assert.equal(g.d.task('T1').verification.protected, 'clean');
    } finally {
      g.cleanup();
    }
  } finally {
    try {
      f.cleanup();
    } catch {}
  }
});

test('a task may be allowed to change a protected path, and the owner can accept a flagged change with a reason', async () => {
  const f = fixture(),
    g = fixture();
  try {
    guarded(f, { task: { allowProtected: ['check.js'] } });
    await drive(f, () => {
      writeFileSync(join(f.project, 'result.txt'), 'done');
      writeFileSync(
        join(f.project, 'check.js'),
        "require('node:assert').ok(require('node:fs').readFileSync('result.txt','utf8').startsWith('done'))"
      );
    });
    assert.equal(f.d.task('T1').state, 'verified_done');
    guarded(g);
    await drive(g, () => {
      writeFileSync(join(g.project, 'result.txt'), 'done');
      writeFileSync(
        join(g.project, 'check.js'),
        "require('node:assert').ok(require('node:fs').readFileSync('result.txt','utf8').startsWith('done'))"
      );
    });
    assert.equal(g.d.task('T1').reason, 'protected_changed');
    g.d.accept('T1', 'reviewed the diff: the check was tightened, not weakened');
    await drive(g);
    assert.equal(g.d.task('T1').state, 'verified_done');
    assert.equal(g.d.task('T1').verification.protected, 'owner-accepted');
  } finally {
    f.cleanup();
    g.cleanup();
  }
});

test('observe mode records what enforce would have blocked and stamps the task, without blocking', async () => {
  const f = fixture();
  try {
    guarded(f, { plan: { protectedMode: 'observe' } });
    await drive(f, () => writeFileSync(join(f.project, 'check.js'), 'process.exit(0)'));
    const t = f.d.task('T1');
    assert.equal(t.state, 'verified_done');
    assert.equal(t.verification.protected, 'observed-changes');
    assert.deepEqual(f.d.all('event').find((e: any) => e.type === 'protected_changed_observed').paths, ['check.js']);
  } finally {
    f.cleanup();
  }
});

test('a reviewer who returns the handed format unchanged has not passed anything', async () => {
  const f = fixture();
  try {
    approve(f.d);
    for (let i = 0; i < 8; i++) {
      await f.d.tick(f.adapter, { advance: true });
      const a = running(f);
      if (!a) continue;
      if (a.kind === 'execute') done(f, a);
      else {
        const copy = template(a);
        assert.notEqual(copy.criteria.AC1, true);
        copy.status = 'pass';
        f.adapter.finish(a, copy);
        break;
      }
    }
    await f.d.tick(f.adapter);
    assert.notEqual(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});

test('an inconclusive review costs no repair and no re-implementation; the second one asks the owner', async () => {
  const f = fixture();
  try {
    approve(f.d);
    for (let i = 0; i < 14; i++) {
      await f.d.tick(f.adapter, { advance: true });
      const a = running(f);
      if (!a) continue;
      if (a.kind === 'execute') done(f, a);
      else
        f.adapter.finish(a, {
          taskId: 'T1',
          attemptId: a.id,
          status: 'inconclusive',
          sourceHash: f.d.task('T1').sourceHash,
          criteria: { AC1: false },
          findings: 'simulator would not boot'
        });
    }
    const t = f.d.task('T1'),
      at = f.d.all('attempt');
    assert.equal(t.state, 'awaiting_owner');
    assert.equal(t.reason, 'review_inconclusive');
    assert.equal(t.repairs, 0);
    assert.equal(at.filter((a: any) => a.kind === 'execute').length, 1);
    assert.equal(at.filter((a: any) => a.kind === 'review').length, 2);
    f.d.retry('T1');
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.ok(f.d.task('T1').checkEvidence);
  } finally {
    f.cleanup();
  }
});

test('source changed while the reviewer worked is drift for the owner, not a repair charged to the executor', async () => {
  const f = fixture();
  try {
    approve(f.d);
    for (let i = 0; i < 8; i++) {
      await f.d.tick(f.adapter, { advance: true });
      const a = running(f);
      if (!a) continue;
      if (a.kind === 'execute') done(f, a);
      else {
        const h = f.d.task('T1').sourceHash;
        writeFileSync(join(f.project, 'reviewer-touch.txt'), 'x');
        f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'pass', sourceHash: h, criteria: { AC1: true } });
        break;
      }
    }
    await f.d.tick(f.adapter);
    const t = f.d.task('T1');
    assert.equal(t.reason, 'source_drift');
    assert.equal(t.repairs, 0);
    assert.deepEqual(t.detail, ['reviewer-touch.txt']);
    assert.equal(f.d.all('attempt').filter((a: any) => a.kind === 'execute').length, 1);
  } finally {
    f.cleanup();
  }
});

test('every verified task says how it was verified, and the plan summary warns before approval', async () => {
  const f = fixture();
  try {
    const p: any = plan(2);
    p.tasks[1].checks = [];
    p.tasks[1].criteria = ['UI looks right'];
    const h = f.d.setPlan(p);
    const summary = describePlan(f.d.get('plan').spec, h);
    assert.match(summary, /T2.*reviewer-only/);
    assert.match(summary, /no protectedPaths/);
    assert.ok(summary.includes(process.execPath), 'the exact argv is shown');
    f.d.approve(h);
    await drive(f, () => {}, 20);
    const [t1, t2] = f.d.currentTasks();
    assert.equal(t1.verification.kind, 'checks+review');
    assert.equal(t1.verification.machineChecks, 1);
    assert.equal(t2.verification.kind, 'review-only');
    assert.deepEqual(t2.verification.uncheckedCriteria, ['UI looks right']);
  } finally {
    f.cleanup();
  }
});

test('the executor is told which check failed and what it printed', async () => {
  const f = fixture();
  try {
    const p: any = plan(1);
    p.tasks[0].checks = [
      { id: 'AC1', argv: [process.execPath, '-e', "console.error('EXPECTED 42 GOT 41');process.exit(3)"] }
    ];
    f.d.approve(f.d.setPlan(p));
    for (let i = 0; i < 4; i++) {
      await f.d.tick(f.adapter, { advance: true });
      const a = running(f);
      if (a?.kind === 'execute' && f.d.all('attempt').length === 1) done(f, a);
    }
    const repair = f.d.all('attempt')[1];
    assert.equal(repair.kind, 'execute');
    assert.match(repair.prompt, /AC1/);
    assert.match(repair.prompt, /EXPECTED 42 GOT 41/);
    assert.match(repair.prompt, /exit=3/);
  } finally {
    f.cleanup();
  }
});

test('one check timeout is environment; a second timeout on the same task is a defect returned for repair', async () => {
  const f = fixture();
  try {
    const p: any = plan(1);
    p.tasks[0].checks = [{ id: 'AC1', timeoutMs: 150, argv: [process.execPath, '-e', 'setInterval(()=>{},50)'] }];
    f.d.approve(f.d.setPlan(p));
    await f.d.tick(f.adapter, { advance: true });
    done(f, running(f));
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').reason, 'check_environment');
    assert.equal(f.d.task('T1').repairs, 0);
    f.d.retry('T1');
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'needs_fix');
    assert.equal(f.d.task('T1').repairs, 1);
    assert.match(f.d.task('T1').findings, /TIMEOUT/);
  } finally {
    f.cleanup();
  }
});
