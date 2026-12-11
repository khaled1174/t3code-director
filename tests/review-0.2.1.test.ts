// Three cases found by an independent review of v0.2.1 against T3 0.1.13, reproduced first and then fixed (v0.2.2).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CliAdapter, environmentOf } from '../src/t3.ts';
import { fixture, approve, promptContract } from './helpers.ts';

const alerts = (f: any) =>
  f.d
    .all('inbox')
    .filter((e: any) => e.type === 'needs_owner')
    .map((e: any) => e.reason);
/** A scripted `t3` with one worker thread; `thread` overrides what `thread show` reports, `reads` records how much was asked for. */
function scripted(f: any, world: { history?: any[]; thread?: any; reads?: number[]; tooLargeAbove?: number }) {
  const b = f.d.binding();
  return new CliAdapter(f.d, {
    call: async args => {
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      const n = Number(args[args.indexOf('--messages') + 1]);
      world.reads?.push(n);
      if (world.tooLargeAbove && n > world.tooLargeAbove) throw new Error('T3 response too large');
      return {
        thread: {
          threadId: 'worker',
          projectId: 'p',
          link: 't3-thread://v2/env/worker',
          worktreePath: null,
          archived: false,
          pendingBackgroundTasks: [],
          model: 'approved-model',
          status: 'completed',
          activeRunId: null,
          latestRunId: null,
          runCount: 1,
          ...world.thread
        },
        messages: n ? (world.history ?? []).slice(-n) : []
      };
    }
  });
}

// ---- 1. A run that is waiting for the user is not "running", even while T3 still lists it as the active run.
test('an active run whose thread is waiting for the user is reported as waiting, not running', async () => {
  const f = fixture();
  try {
    const at = (thread: any) =>
      scripted(f, { thread: { activeRunId: 'r1', latestRunId: 'r1', ...thread } }).observe('worker', 'r1');
    assert.equal((await at({ status: 'waiting' })).status, 'waiting');
    assert.equal((await at({ status: 'waiting' })).reason, 'input_required');
    assert.equal((await at({ status: 'running' })).status, 'running');
    // Waiting on a thread it started itself (a subagent) is work in progress, not a question for the owner.
    assert.equal((await at({ status: 'waiting', blockedOnThreadWait: true })).status, 'running');
  } finally {
    f.cleanup();
  }
});

test('a task waiting for the user raises one alert, shows as waiting in the record, and carries on when answered', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let clock = Date.parse('2026-12-02T00:00:00Z');
    f.d.now = () => clock;
    await f.d.tick(f.adapter, { advance: true });
    const a = f.d.all('attempt')[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required'
    });
    for (let i = 0; i < 5; i++) {
      clock += f.d.stallMs;
      await f.d.tick(f.adapter, { advance: true });
    }
    assert.deepEqual(alerts(f), ['input_required'], 'exactly one alert, however long it waits');
    let t = f.d.task('T1');
    assert.equal(t.state, 'blocked_external');
    assert.equal(t.reason, 'input_required');
    assert.equal(f.d.get('attempt', a.id).state, 'running', 'the run itself is still open');
    assert.equal(
      f.adapter.sends.filter((s: any) => s.threadId === 'worker').length,
      1,
      'nothing is sent again while it waits'
    );
    // The owner answers in T3: the run continues, and the record follows it without anyone touching the engine.
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'running', hasLiveChildren: false });
    await f.d.tick(f.adapter, { advance: true });
    t = f.d.task('T1');
    assert.equal(t.state, 'running');
    assert.equal(t.reason, null);
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.deepEqual(alerts(f), ['input_required']);
  } finally {
    f.cleanup();
  }
});

// ---- 2. Hosted links percent-encode the thread id; the environment must still be found, and nothing else loosened.
test('the environment is read from a link whose thread id is percent-encoded', () => {
  assert.equal(environmentOf('https://app.example/threads/env-1/mcp%3A0199-ab', 'mcp:0199-ab'), 'env-1');
  assert.equal(
    environmentOf('[Coordinator](https://app.example/threads/env%2D1/mcp%3A0199-ab?tab=chat)', 'mcp:0199-ab'),
    'env-1'
  );
  assert.equal(
    environmentOf('t3-thread://v2/env-1/mcp:0199-ab', 'mcp:0199-ab'),
    'env-1',
    'the unencoded form still works'
  );
  assert.equal(
    environmentOf('https://app.example/threads/env-1/mcp%3Aother', 'mcp:0199-ab'),
    null,
    'a link to another thread is not accepted'
  );
  assert.equal(
    environmentOf('https://app.example/threads/env-1/mcp%ZZbroken', 'mcp%ZZbroken'),
    'env-1',
    'a segment that is not valid encoding is compared as written'
  );
  assert.equal(environmentOf('mcp%3A0199-ab', 'mcp:0199-ab'), null, 'a bare id carries no environment');
});
test('a session with an encoded id is accepted in its own environment and still refused in another', async () => {
  const f = fixture();
  try {
    const b = f.d.binding(),
      expected = { threadId: 'mcp:w', projectId: 'p', workspace: b.root, environmentId: 'env' };
    const adapter = (link: string) =>
      new CliAdapter(f.d, {
        call: async args =>
          args[1] === 'list'
            ? args[3] === b.root
              ? [{ threadId: 'mcp:w', projectId: 'p' }]
              : (() => {
                  throw new Error('No T3 Code project matches');
                })()
            : {
                thread: {
                  threadId: 'mcp:w',
                  projectId: 'p',
                  link,
                  worktreePath: null,
                  archived: false,
                  pendingBackgroundTasks: [],
                  status: 'completed'
                },
                messages: []
              }
      });
    assert.equal(
      (await adapter('https://app.example/threads/env/mcp%3Aw').readExpected('mcp:w', expected, 0)).environmentId,
      'env'
    );
    await assert.rejects(
      adapter('https://app.example/threads/other-env/mcp%3Aw').readExpected('mcp:w', expected, 0),
      /environment unavailable or changed/
    );
  } finally {
    f.cleanup();
  }
});

// ---- 3. Whatever can prove a task was delivered must also be able to pick its run up.
const marker = '[DIRECTOR:h:T1:a1]',
  ours = { role: 'user', runId: 'r7', text: marker + '\nwork' };
const noise = (n: number) =>
  Array.from({ length: n }, (_, i) => ({ role: 'assistant', runId: 'r7', text: 'step ' + i }));
test('the receipt search and the absence proof look at the same history', async () => {
  const f = fixture();
  try {
    for (const depth of [10, 150, 390]) {
      // messages after the prompt: inside 100, between 100 and 400, near the end of 400
      const a = scripted(f, { history: [...noise(50), ours, ...noise(depth)] });
      assert.deepEqual(
        await a.reconcile('worker', marker),
        { threadId: 'worker', runId: 'r7' },
        `receipt found ${depth} messages back`
      );
      assert.equal(await a.absence('worker', marker, { runCount: 0 }), 'delivered');
    }
    const beyond = scripted(f, { history: [ours, ...noise(600)] });
    assert.equal(await beyond.reconcile('worker', marker), null);
    assert.equal(
      await beyond.absence('worker', marker, { runCount: 0 }),
      'unknown',
      'beyond what is read, both say so'
    );
  } finally {
    f.cleanup();
  }
});
test('the common case still costs one small read, and a thread too large to read deeper is "not found", not a crash', async () => {
  const f = fixture();
  try {
    const reads: number[] = [];
    await scripted(f, { history: [...noise(20), ours, ...noise(5)], reads }).reconcile('worker', marker);
    assert.deepEqual(reads, [100], 'found in the first read: no deeper read');
    const big = scripted(f, { history: [...noise(50), ours, ...noise(150)], tooLargeAbove: 100 });
    assert.equal(await big.reconcile('worker', marker), null);
    assert.equal(await big.absence('worker', marker, { runCount: 0 }), 'unknown');
  } finally {
    f.cleanup();
  }
});
test('a delivered task whose receipt was lost is picked up by the next tick even when the prompt is more than 100 messages back', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const sends: any[] = [];
    let world: any = { history: [], thread: {} };
    const real = scripted(f, world),
      lossy = Object.create(real);
    lossy.send = async (threadId: string, prompt: string, m: string) => {
      sends.push(m);
      const c = promptContract(prompt);
      world.history = [
        { role: 'user', runId: 'r1', text: prompt },
        ...Array.from({ length: 180 }, (_, i) => ({ role: 'assistant', runId: 'r1', text: 'progress ' + i })),
        {
          role: 'assistant',
          runId: 'r1',
          text: JSON.stringify({ taskId: c.taskId, attemptId: c.attemptId, status: 'reported_done', summary: 'done' })
        }
      ];
      world.thread = { latestRunId: 'r1', runCount: 2 };
      throw new Error('socket closed before the reply');
    };
    await f.d.dispatch('T1', 'worker', lossy);
    assert.equal(f.d.task('T1').state, 'delivery_unknown');
    await f.d.tick(lossy, { notify: 'none' });
    await f.d.tick(lossy, { notify: 'none' });
    assert.equal(f.d.task('T1').state, 'reported_done', 'the engine found the run and collected its result');
    assert.equal(sends.length, 1);
    assert.deepEqual(alerts(f), []);
  } finally {
    f.cleanup();
  }
});
