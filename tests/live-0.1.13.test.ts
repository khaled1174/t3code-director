// The adapter against what T3 Code 0.1.13 really printed during the first live run (tests/fixtures/t3-0.1.13).
// Earlier tests fed the adapter what we believed T3 prints. These feed it what T3 printed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CliAdapter, environmentOf } from '../src/t3.ts';
import { fixture, approve, promptContract } from './helpers.ts';

const dir = join(import.meta.dirname, 'fixtures', 't3-0.1.13'),
  load = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
const RUN = 'run:thread:mcp%3A45965de0-4704-46fe-ac1d-b3cce3bdba83:ordinal:2',
  ATTEMPT = '37626e72-f4c1-4e69-9545-0646e1dccc1d';
const MARKER = '[DIRECTOR:c8cc02ab452768728e49ac78da9668844b010a6991f27f9f76d566ab35e1f355:T1:' + ATTEMPT + ']';
/** Replays captured `thread show` output. Only identity is rewritten to the test binding; every state field is T3's own. */
function replay(f: any, current: () => any) {
  const b = f.d.binding();
  return new CliAdapter(f.d, {
    call: async args => {
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      const x = current(),
        n = Number(args[args.indexOf('--messages') + 1]);
      return {
        ...x,
        thread: {
          ...x.thread,
          threadId: 'worker',
          projectId: 'p',
          link: 't3-thread://v2/env/worker',
          model: 'approved-model'
        },
        messages: n ? x.messages.slice(-n) : []
      };
    }
  });
}
const alerts = (f: any) =>
  f.d
    .all('inbox')
    .filter((e: any) => e.type === 'needs_owner')
    .map((e: any) => e.reason);

test('T3 0.1.13: the four moments of a run are each read for what they are', async () => {
  const f = fixture();
  try {
    const at = (name: string, run = RUN) => replay(f, () => load(name)).observe('worker', run);
    assert.equal((await at('01-worker-running.json')).status, 'running');
    const asking = await at('02-worker-awaiting-answer.json');
    assert.equal(
      asking.status,
      'waiting',
      'an open question card: status says running, pendingRequestCount says otherwise'
    );
    assert.equal(asking.reason, 'input_required');
    const done = await at('03-completed.json');
    assert.equal(done.status, 'completed');
    assert.deepEqual([done.result.taskId, done.result.attemptId, done.result.status], ['T1', ATTEMPT, 'reported_done']);
    assert.equal((await at('04-failed.json', load('04-failed.json').thread.latestRunId)).status, 'failed');
    const manager = load('05-manager-blocked-on-thread-wait.json');
    assert.equal(manager.thread.blockedOnThreadWait, true);
    assert.equal(
      (await at('05-manager-blocked-on-thread-wait.json', manager.thread.activeRunId)).status,
      'running',
      'waiting on a thread is work in progress, not a question for the owner'
    );
    // Not captured live, derived from file 05: a thread that waits on another thread and also has a question open is asking.
    const both = replay(f, () => ({ ...manager, thread: { ...manager.thread, pendingRequestCount: 1 } }));
    assert.equal((await both.observe('worker', manager.thread.activeRunId)).status, 'waiting');
  } finally {
    f.cleanup();
  }
});

test('T3 0.1.13: ids, links, run counts and markers have the shape the adapter relies on', async () => {
  const f = fixture();
  try {
    for (const name of [
      '01-worker-running.json',
      '02-worker-awaiting-answer.json',
      '03-completed.json',
      '04-failed.json',
      '05-manager-blocked-on-thread-wait.json'
    ]) {
      const t = load(name).thread;
      assert.equal(
        environmentOf(t.link, t.threadId),
        '13019e83-f17c-45b5-9df6-07ccb071ec02',
        `${name}: environment from a hosted, percent-encoded link`
      );
      assert.equal(
        Number(String(t.latestRunId).split(':ordinal:')[1]),
        t.runCount,
        `${name}: runCount is the ordinal of the latest run, so an unchanged count means no new run`
      );
    }
    const a = replay(f, () => load('02-worker-awaiting-answer.json'));
    assert.deepEqual(
      await a.reconcile('worker', MARKER),
      { threadId: 'worker', runId: RUN },
      'the prompt carries the run it started'
    );
    assert.equal(await a.absence('worker', MARKER, { runCount: 1 }), 'delivered');
    assert.equal(
      await a.absence('worker', MARKER.replace(ATTEMPT, 'never-sent'), { runCount: 2 }),
      'absent',
      'run count unchanged since the send'
    );
    assert.equal(
      await a.absence('worker', MARKER.replace(ATTEMPT, 'never-sent'), {
        runCount: 1,
        latestRunId: 'run:thread:mcp%3A45965de0-4704-46fe-ac1d-b3cce3bdba83:ordinal:1'
      }),
      'absent',
      'history read back to the run before the send'
    );
    const inspected = await a.inspect('worker');
    assert.equal(inspected.runCount, 2);
    assert.equal(inspected.latestRunId, RUN);
    for (const w of load('06-thread-wait-timeouts.json'))
      assert.deepEqual(
        [w.output.structuredContent.status, w.output.structuredContent.timedOut],
        ['running', true],
        't3_thread_wait returns on its timeout while a question is open, without saying so'
      );
  } finally {
    f.cleanup();
  }
});

test('T3 0.1.13 replayed through the engine: working, question open, answered, done; one alert and no second send', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let moment = '03-completed.json',
      id = '',
      sends = 0,
      clock = Date.parse('2026-12-02T16:12:34Z');
    f.d.now = () => clock;
    const idle = () => {
      const x = load('03-completed.json');
      return {
        ...x,
        thread: {
          ...x.thread,
          latestRunId: 'run:thread:mcp%3A45965de0-4704-46fe-ac1d-b3cce3bdba83:ordinal:1',
          runCount: 1
        },
        messages: x.messages.slice(0, 2)
      };
    };
    // The engine made its own attempt id; the captured answer names the live run's. That one identity is mapped, nothing else.
    const real = replay(f, () => (id ? JSON.parse(JSON.stringify(load(moment)).replaceAll(ATTEMPT, id)) : idle())),
      t3 = Object.create(real);
    t3.send = async (_thread: string, prompt: string) => {
      sends++;
      id = promptContract(prompt).attemptId;
      moment = '01-worker-running.json';
      return { threadId: 'worker', runId: RUN };
    };
    const tick = async () => {
      clock += f.d.stallMs;
      await f.d.tick(t3, { collect: true, notify: 'none' });
      return f.d.task('T1');
    };
    await f.d.dispatch('T1', 'worker', t3);
    assert.deepEqual(f.d.all('attempt')[0].before, {
      runCount: 1,
      latestRunId: 'run:thread:mcp%3A45965de0-4704-46fe-ac1d-b3cce3bdba83:ordinal:1'
    });
    assert.equal((await tick()).state, 'running');
    moment = '02-worker-awaiting-answer.json'; // the question card opens; the live run sat here for an hour
    for (let i = 0; i < 4; i++) {
      const t = await tick();
      assert.equal(t.state, 'blocked_external');
      assert.equal(t.reason, 'input_required');
    }
    assert.deepEqual(alerts(f), ['input_required']);
    moment = '03-completed.json'; // the owner picked value.txt in T3
    const t = await tick();
    assert.equal(t.state, 'reported_done');
    assert.equal(t.reason, null);
    assert.ok(t.checkEvidence, 'and the machine check ran');
    assert.equal(sends, 1);
    assert.deepEqual(alerts(f), ['input_required']);
  } finally {
    f.cleanup();
  }
});
