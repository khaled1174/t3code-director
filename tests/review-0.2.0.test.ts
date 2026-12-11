// Four cases found by an independent review of v0.2.0, reproduced first and then fixed (v0.2.1).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, approve } from './helpers.ts';

const running = (f: any) => f.d.all('attempt').find((a: any) => a.state === 'running');
const done = (f: any, a: any) => f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
const alerts = (f: any) =>
  f.d
    .all('inbox')
    .filter((e: any) => e.type === 'needs_owner')
    .map((e: any) => e.reason);
/** A scripted `t3`: one worker thread whose history can be longer than what one read returns. */
function scripted(
  f: any,
  world: { history: any[]; runCount: number; status?: string; activeRunId?: string | null; latestRunId?: string | null }
) {
  const b = f.d.binding();
  return new CliAdapter(f.d, {
    call: async args => {
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        if (args[3] === b.manager.workspace)
          return [
            { threadId: 'manager', projectId: 'm' },
            { threadId: 'manager2', projectId: 'm' }
          ];
        throw new Error('No T3 Code project matches');
      }
      const id = args[2],
        n = Number(args[args.indexOf('--messages') + 1]);
      const base = {
        link: `t3-thread://v2/env/${id}`,
        worktreePath: null,
        archived: false,
        pendingBackgroundTasks: [],
        model: 'approved-model'
      };
      if (id === 'manager' || id === 'manager2')
        return {
          thread: { ...base, threadId: id, projectId: 'm', status: 'completed', activeRunId: null, latestRunId: null },
          messages: []
        };
      if (id === 'intruder')
        return {
          thread: { ...base, threadId: id, projectId: 'm', status: 'completed', activeRunId: null, latestRunId: null },
          messages: []
        };
      return {
        thread: {
          ...base,
          threadId: 'worker',
          projectId: 'p',
          status: world.status ?? 'completed',
          activeRunId: world.activeRunId ?? null,
          latestRunId: world.latestRunId ?? null,
          runCount: world.runCount
        },
        messages: n ? world.history.slice(-n) : []
      };
    }
  });
}

// ---- 1. A delivered task whose marker has scrolled out of the readable history must not become "proven not delivered".
test('absence is proven only by an unchanged run count or a history that reaches back before the send; otherwise it is unknown', async () => {
  const f = fixture();
  try {
    const marker = '[DIRECTOR:h:T1:a1]',
      ours = { role: 'user', runId: 'r5', text: marker + '\nwork' },
      earlier = { role: 'assistant', runId: 'r4', text: 'the run before the send' };
    const noise = (n: number) =>
      Array.from({ length: n }, (_, i) => ({ role: 'assistant', runId: 'r5', text: 'step ' + i }));
    const at = (history: any[], runCount: number, before?: any) =>
      scripted(f, { history, runCount }).absence('worker', marker, before);
    assert.equal(
      await at([earlier, ours, ...noise(600)], 5, { runCount: 4, latestRunId: 'r4' }),
      'unknown',
      'delivered, but beyond what one read returns: not provable either way'
    );
    assert.equal(await at([earlier, ours, ...noise(50)], 5, { runCount: 4, latestRunId: 'r4' }), 'delivered');
    assert.equal(
      await at([earlier, ...noise(600)], 4, { runCount: 4, latestRunId: 'r4' }),
      'absent',
      'no run has started since the send'
    );
    assert.equal(
      await at([earlier, ...noise(50)], 5, { runCount: 4, latestRunId: 'r4' }),
      'absent',
      'a run started, but the history read reaches back before the send and the marker is not in it'
    );
    assert.equal(
      await at(noise(3), 5, undefined),
      'unknown',
      'a short history is not proof: without an anchor nothing says the read was complete'
    );
    assert.equal(await at(noise(3), 5, { runCount: 6 }), 'unknown', 'a run count that went backwards proves nothing');
  } finally {
    f.cleanup();
  }
});

test('the owner cannot record "not delivered" as verified when T3 cannot prove it, and no second copy of the task is sent', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.adapter.uncertain = true;
    await f.d.dispatch('T1', 'worker', f.adapter); // accepted by T3, receipt lost
    f.adapter.uncertain = false;
    f.adapter.reconcile = async () => null;
    f.adapter.absence = async () => 'unknown'; // marker is beyond the readable history
    const a = f.d.all('attempt')[0];
    await assert.rejects(f.d.resolveAttempt(a.id, 'not-delivered', 'I do not see it', f.adapter), /cannot prove/);
    assert.equal(f.d.get('attempt', a.id).state, 'unknown');
    assert.equal(f.d.task('T1').state, 'delivery_unknown');
    await assert.rejects(f.d.dispatch('T1', 'worker', f.adapter), /pending|running/);
    assert.equal(f.adapter.sends.filter((s: any) => s.threadId === 'worker').length, 1, 'the task was not sent twice');
    await f.d.resolveAttempt(a.id, 'not-delivered', 'I read the whole thread in T3 myself', f.adapter, {
      unverified: true
    });
    const ev = f.d.all('event').find((e: any) => e.type === 'owner_resolution');
    assert.equal(ev.verified, false);
    assert.equal(ev.basis, 'owner', "the owner's decision is not recorded as the platform's proof");
  } finally {
    f.cleanup();
  }
});

test('"not delivered" is verified when T3 proves it, and an adapter that cannot prove absence is never assumed to', async () => {
  const f = fixture(),
    g = fixture();
  try {
    approve(f.d);
    f.adapter.send = async () => {
      throw new Error('connection reset');
    };
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.all('attempt')[0];
    await f.d.resolveAttempt(a.id, 'not-delivered', 'T3 was down', f.adapter);
    const ev = f.d.all('event').find((e: any) => e.type === 'owner_resolution');
    assert.equal(ev.verified, true);
    assert.equal(ev.basis, 'platform');
    approve(g.d);
    g.adapter.send = async () => {
      throw new Error('connection reset');
    };
    g.adapter.absence = undefined;
    await g.d.dispatch('T1', 'worker', g.adapter);
    await assert.rejects(
      g.d.resolveAttempt(g.d.all('attempt')[0].id, 'not-delivered', 'T3 was down', g.adapter),
      /cannot prove/
    );
  } finally {
    f.cleanup();
    g.cleanup();
  }
});

// ---- 2. A platform status the adapter does not know must not leave a task "running" silently.
test('a run that T3 reports as error or rolled back is terminal, not running', async () => {
  const f = fixture();
  try {
    for (const [status, expected] of [
      ['error', 'failed'],
      ['errored', 'failed'],
      ['rolled_back', 'interrupted']
    ] as const)
      assert.equal(
        (await scripted(f, { history: [], runCount: 1, status, latestRunId: 'r1' }).observe('worker', 'r1')).status,
        expected,
        status
      );
  } finally {
    f.cleanup();
  }
});

test('an unrecognized status that persists past the stall threshold becomes a resolvable owner question', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    await f.d.tick(f.adapter, { advance: true });
    const a = f.d.all('attempt')[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'running',
      hasLiveChildren: false,
      platformStatus: 'hibernating'
    });
    await f.d.tick(f.adapter, { advance: true });
    assert.deepEqual(alerts(f), []);
    assert.equal(f.d.task('T1').state, 'running');
    clock += f.d.stallMs * 5;
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    assert.deepEqual(alerts(f), ['unrecognized_status']);
    assert.equal(f.d.task('T1').reason, 'unrecognized_status');
    assert.equal(f.d.task('T1').detail, 'hibernating');
    await f.d.resolveAttempt(a.id, 'stopped', 'the session is dead in T3', f.adapter);
    assert.equal(f.d.task('T1').state, 'ready');
  } finally {
    f.cleanup();
  }
});

test('a status that recovers before the threshold raises nothing', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    await f.d.tick(f.adapter, { advance: true });
    const a = f.d.all('attempt')[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'running',
      hasLiveChildren: false,
      platformStatus: 'warming'
    });
    await f.d.tick(f.adapter, {});
    clock += f.d.stallMs / 2;
    done(f, running(f));
    await f.d.tick(f.adapter, {});
    assert.deepEqual(alerts(f), []);
    assert.equal(f.d.task('T1').state, 'reported_done');
  } finally {
    f.cleanup();
  }
});

// ---- 3. Replacing the manager session: the project is fixed, the session is not.
test('a replacement manager session is checked against the management project, not the target project', async () => {
  const f = fixture();
  try {
    const b = f.d.binding(),
      a = scripted(f, { history: [], runCount: 0 });
    const live = await a.readExpected(
      'manager2',
      { ...b.manager, threadId: 'manager2', environmentId: b.environmentId },
      0
    );
    assert.equal(live.workspace, b.manager.workspace);
    await assert.rejects(
      a.readExpected('intruder', { ...b.manager, threadId: 'intruder', environmentId: b.environmentId }, 0),
      /unavailable|not a verified/,
      'a thread T3 does not list in the management project is still refused'
    );
    f.d.setManager('manager2');
    assert.equal((await a.inspect('manager2')).projectId, 'm');
  } finally {
    f.cleanup();
  }
});

// ---- 4. Protection covers what is added under a protected path, not only what was there.
function guardedDir(f: any, task: any = {}) {
  mkdirSync(join(f.project, 'checks'));
  writeFileSync(join(f.project, 'checks', 'check.js'), 'process.exit(0)');
  const p: any = plan(1);
  p.tasks[0].checks = [{ id: 'AC1', argv: [process.execPath, 'checks/check.js'] }];
  p.protectedPaths = ['checks'];
  Object.assign(p.tasks[0], task);
  f.d.approve(f.d.setPlan(p));
}
test('a file added under a protected path stops the task before any check runs', async () => {
  const f = fixture();
  try {
    guardedDir(f);
    await f.d.tick(f.adapter, { advance: true });
    writeFileSync(join(f.project, 'checks', 'setup-override.js'), '// loaded by the check runner');
    done(f, running(f));
    await f.d.tick(f.adapter, { advance: true });
    const t = f.d.task('T1');
    assert.equal(t.state, 'awaiting_owner');
    assert.equal(t.reason, 'protected_changed');
    assert.deepEqual(t.detail, ['checks/setup-override.js']);
    assert.equal(f.d.all('evidence').length, 0);
    f.d.accept('T1', 'reviewed: a harmless helper');
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.all('evidence').length, 1, 'after the owner accepts, the added file is part of the baseline');
  } finally {
    f.cleanup();
  }
});
test('a task that is meant to add a check declares it, and work outside protected paths is unaffected', async () => {
  const f = fixture();
  try {
    guardedDir(f, { allowProtected: ['checks/new-case.js'] });
    await f.d.tick(f.adapter, { advance: true });
    writeFileSync(join(f.project, 'checks', 'new-case.js'), '// the task was to add this');
    writeFileSync(join(f.project, 'feature.js'), '// ordinary work');
    done(f, running(f));
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.equal(f.d.all('evidence').length, 1);
  } finally {
    f.cleanup();
  }
});
