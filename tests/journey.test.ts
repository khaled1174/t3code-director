import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, plan } from './helpers.ts';

test('three tasks continue through independent review, one repair, restart and an executor replacement', async () => {
  const f = fixture();
  try {
    const p = plan(3);
    for (const t of p.tasks)
      t.checks = [
        {
          id: 'AC1',
          argv: [
            process.execPath,
            '-e',
            `require('node:assert').equal(require('node:fs').readFileSync('result.txt','utf8'),'${t.id}')`
          ]
        }
      ];
    f.d.approve(f.d.setPlan(p));
    let refused = false,
      replaced = false,
      reopened = false;
    for (let i = 0; i < 40; i++) {
      await f.d.tick(f.adapter, { advance: true });
      const a = f.d.status().attempts.find((a: any) => a.state === 'running');
      if (a) {
        if (a.kind === 'execute') {
          writeFileSync(join(f.project, 'result.txt'), a.taskId);
          f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
        } else {
          const fail = !refused;
          refused = true;
          if (a.taskId === 'T1' && !fail && !replaced) {
            f.d.retireSession('worker');
            f.d.registerSession({
              threadId: 'new-worker',
              projectId: 'p',
              workspace: f.project,
              role: 'executor',
              model: 'approved-model'
            });
            replaced = true;
          }
          f.adapter.finish(a, {
            taskId: a.taskId,
            attemptId: a.id,
            status: fail ? 'fail' : 'pass',
            sourceHash: f.d.task(a.taskId).sourceHash,
            criteria: { AC1: !fail },
            findings: fail ? 'Demonstrate bounded repair' : 'none'
          });
        }
      }
      if (!reopened && f.d.status().tasks[0].state === 'reported_done') {
        f.d.close();
        const { Director } = await import('../src/director.ts');
        f.d = new Director(join(f.root, 'state.sqlite'));
        reopened = true;
      }
      if (f.d.currentTasks().every((t: any) => t.state === 'verified_done')) break;
    }
    assert.deepEqual(
      f.d.currentTasks().map((t: any) => t.state),
      ['verified_done', 'verified_done', 'verified_done']
    );
    assert.equal(f.d.status().attempts.length, 8);
    assert.equal(
      f.d.status().attempts.find((a: any) => a.taskId === 'T2' && a.kind === 'execute').threadId,
      'new-worker'
    );
    assert.equal(f.d.status().tasks[0].repairs, 1);
    assert.equal(reopened, true);
    assert.equal(replaced, true);
  } finally {
    f.cleanup();
  }
});
test('a second director database does not gain another project memory or sessions', () => {
  const a = fixture(),
    b = fixture();
  try {
    a.d.setPlan(plan());
    assert.equal(b.d.status().tasks.length, 0);
    a.d.retireSession('worker');
    assert.equal(b.d.status().sessions.find((s: any) => s.threadId === 'worker').active, true);
  } finally {
    a.cleanup();
    b.cleanup();
  }
});
test('a verifier on a different checkout cannot approve the executor source', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan()));
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.status().attempts[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter);
    await f.d.runChecks('T1');
    const original = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id => ({
      ...(await original(id)),
      workspace: id === 'review' ? f.management : f.project
    });
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter), /workspace/);
    assert.notEqual(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});
