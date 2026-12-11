// v0.4.3: the coordinator session of 3 December 2026 as T3 Code 0.1.13 printed it after three plans' worth of delegation
// (fixture 11: eleven runs). It holds both ways a delegation ended that day: the coordinator waiting inside its turn
// (Project Director 0.4.1, on the manager's direction) and the coordinator naming the sub-agent thread, ending its turn and
// reporting when T3 woke it (0.4.2). Until now the second way was tested on moments cut from one capture; this is the capture.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CliAdapter, extractResult } from '../src/t3.ts';
import { fixture, approve, promptContract } from './helpers.ts';

const dir = join(import.meta.dirname, 'fixtures', 't3-0.1.13'),
  load = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
const LIVE = load('11-coordinator-eleven-runs.json'),
  CHILD = load('08-subagent-finished.json');
const ord = (r: unknown) => Number(String(r ?? '').split(':ordinal:')[1]),
  run = (n: number) => LIVE.thread.latestRunId.replace(/:ordinal:\d+$/, `:ordinal:${n}`);
const copy = (x: any) => JSON.parse(JSON.stringify(x));
/**
 * The capture as the record sees it for the attempt of this test: the captured attempt id becomes the test's, and so does the whole marker
 * of its dispatch message (plan hash, task, attempt). From v0.8.0 only the attempt's own marker proves that a run's history was read whole.
 */
const as = (f: any, text: string, captured: string, id: string) =>
  text
    .replace(new RegExp(`\\[DIRECTOR:[0-9a-f]{64}:T\\d+:${captured}\\]`, 'g'), f.d.get('attempt', id)?.marker ?? '$&')
    .replaceAll(captured, id);
const NAMED = /^[ \t]*DELEGATED-THREAD:[ \t]*(\S+)[ \t]*$/m;
/** The session as it was when run `n` was the latest: later messages removed, nothing else changed. */
function upTo(n: number, change: (x: any) => void = () => {}) {
  const x = copy(LIVE);
  x.messages = x.messages.filter((m: any) => ord(m.runId) <= n);
  x.thread = { ...x.thread, latestRunId: run(n), runCount: n, activeRunId: null };
  change(x);
  return x;
}
function replay(f: any, current: () => any, child: (id: string) => any = () => null, log: string[][] = []) {
  const b = f.d.binding();
  return new CliAdapter(f.d, {
    call: async args => {
      log.push(args);
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      const n = Number(args[args.indexOf('--messages') + 1]);
      if (args[2] !== 'worker') {
        const c = child(args[2]);
        if (!c) throw new Error('thread not found');
        return {
          ...c,
          thread: { ...c.thread, threadId: args[2], parentThreadId: 'worker', projectId: 'p' },
          messages: []
        };
      }
      const x = current();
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

test('T3 0.1.13 live: eleven runs, and the three T3 started by itself are exactly the three with no user message', () => {
  assert.equal(LIVE.thread.runCount, 11);
  assert.equal(LIVE.thread.activeRunId, null);
  assert.equal(LIVE.thread.pendingRequestCount, 0);
  const runs = Array.from({ length: 11 }, (_, i) => i + 1),
    of = (n: number) => LIVE.messages.filter((m: any) => ord(m.runId) === n);
  const prompted = runs.filter(n => of(n).some((m: any) => m.role === 'user')),
    answered = runs.filter(n => of(n).some((m: any) => m.role === 'assistant' && extractResult(m.text)));
  assert.deepEqual(prompted, [1, 3, 4, 5, 6, 7, 8, 10], 'every run the director sent starts with its message');
  assert.deepEqual(
    runs.filter(n => !prompted.includes(n)),
    [2, 9, 11],
    'the wake runs'
  );
  for (const wake of [2, 9, 11]) {
    assert.ok(answered.includes(wake), `run ${wake} carries the report`);
    assert.ok(!answered.includes(wake - 1), `and run ${wake - 1}, which the director sent, ended without one`);
  }
  // Every user message is a director dispatch, and each report answers the dispatch of its own run or of the run before a wake.
  for (const m of LIVE.messages.filter((m: any) => m.role === 'user'))
    assert.match(m.text, /^\[DIRECTOR:[0-9a-f]{64}:T\d:[0-9a-f-]{36}\]\n/);
  for (const n of answered) {
    const sent = of(prompted.includes(n) ? n : n - 1).find((m: any) => m.role === 'user').text,
      result = of(n)
        .map((m: any) => extractResult(m.text))
        .filter(Boolean)
        .pop();
    assert.ok(
      sent.startsWith(`[DIRECTOR:${sent.slice(10, 74)}:${result.taskId}:${result.attemptId}]`),
      `run ${n} answers its own attempt`
    );
  }
  // Waiting inside the turn (0.4.1, runs 3 and 4): sent and reported in one run. Run 4's report is not valid JSON (quotes left
  // unescaped inside its summary), so it is not among the answered; run 5 is the same report again after the manager's retry.
  assert.ok(prompted.includes(3) && answered.includes(3));
  assert.ok(prompted.includes(4) && !answered.includes(4) && answered.includes(5));
  assert.throws(() => JSON.parse(of(4).at(-1).text), /Expected ',' or '}'/);
  assert.match(of(4).at(-1).text, /^\{"taskId":"T2","attemptId":"b6a0e18f-/);
  // Named and woken (0.4.2, runs 8 and 10): one line, by itself.
  const named = runs.filter(n => of(n).some((m: any) => m.role === 'assistant' && NAMED.test(m.text)));
  assert.deepEqual(named, [8, 10], 'the coordinator wrote the line in both runs it was asked to');
  for (const n of named)
    assert.match(
      NAMED.exec(of(n).find((m: any) => NAMED.test(m.text)).text)![1],
      /^thread:delegated-task:command%3Amcp%3A[0-9a-f-]{36}%3Adelegate-task%3A[0-9a-f-]{36}$/
    );
});

test('T3 0.1.13 live: the last task, sent in run 10 and answered in run 11, is read as one finished attempt', async () => {
  const f = fixture();
  try {
    const log: string[][] = [],
      o = await replay(
        f,
        () => LIVE,
        () => null,
        log
      ).observe('worker', run(10));
    assert.equal(o.status, 'completed');
    assert.deepEqual(
      [o.result.taskId, o.result.attemptId, o.result.status],
      ['T1', 'ea82c292-1ba8-465c-a71f-e706574f6536', 'reported_done']
    );
    assert.equal(o.resultRunId, run(11));
    const kid = NAMED.exec(LIVE.messages.find((m: any) => ord(m.runId) === 10 && NAMED.test(m.text)).text)![1];
    assert.ok(
      log.some(a => a[1] === 'show' && a[2] === kid),
      'and the record looked at the sub-agent thread the coordinator named'
    );
  } finally {
    f.cleanup();
  }
});

test('T3 0.1.13 live: the repair of the task before it, run 8 then run 9, as the record saw it that evening', async () => {
  const f = fixture();
  try {
    const o = await replay(f, () => upTo(9)).observe('worker', run(8));
    assert.equal(o.status, 'completed');
    assert.equal(o.result.attemptId, '5b60f220-95b4-48b6-978e-ec3b12d0bf53');
    assert.equal(o.resultRunId, run(9));
  } finally {
    f.cleanup();
  }
});

test('T3 0.1.13 live: a coordinator that waited inside its turn reports in the run it was sent, and nothing is continued', async () => {
  const f = fixture();
  try {
    const o = await replay(f, () => upTo(3)).observe('worker', run(3));
    assert.equal(o.status, 'completed');
    assert.equal(o.result.attemptId, 'f58e7019-ee2c-46fc-9148-6e186fd008d9');
    assert.equal(o.resultRunId, undefined);
    assert.equal(o.unreadableReport, undefined);
    // Run 4: the turn is over and a report was written, but it cannot be read. That is said, so nobody mistakes it for a silence.
    const bad = await replay(f, () => upTo(4)).observe('worker', run(4));
    assert.equal(bad.status, 'completed');
    assert.equal(bad.result, undefined);
    assert.equal(bad.unreadableReport, true);
    // A turn that ended with prose only is a different thing.
    const silent = await replay(f, () =>
      upTo(10, x => {
        x.thread.status = 'completed';
      })
    ).observe('worker', run(10));
    assert.equal(silent.result, undefined);
    assert.equal(silent.unreadableReport, undefined);
  } finally {
    f.cleanup();
  }
});

test('a continuation never crosses the next dispatch: an older run is not answered by what came after a new message', async () => {
  const f = fixture();
  try {
    // Run 8 was answered in run 9. Seen from the end of the day, run 10 is a new dispatch: nothing after it belongs to run 8.
    const late = await replay(f, () => LIVE).observe('worker', run(8));
    assert.equal(late.status, 'unknown');
    assert.equal(late.reason, 'newer_or_missing_run');
    // Run 7 was answered in run 7. With run 8 sent after it, the same holds.
    const older = await replay(f, () => upTo(8)).observe('worker', run(7));
    assert.equal(older.reason, 'newer_or_missing_run');
  } finally {
    f.cleanup();
  }
});

test('cut from the live capture: after the DELEGATED-THREAD line and before the wake, the named sub-agent decides what the record says', async () => {
  const gap = () => upTo(10); // the dispatch and the coordinator's line; T3 has not started run 11
  const kid = (change: (c: any) => void) => () => {
    const c = copy(CHILD);
    change(c);
    return c;
  };
  const cases: [string, (c: any) => void, string, string | undefined][] = [
    [
      'working',
      c => {
        c.thread.status = 'running';
        c.thread.activeRunId = c.thread.latestRunId;
      },
      'running',
      'delegated_work'
    ],
    [
      'asking',
      c => {
        c.thread.status = 'running';
        c.thread.activeRunId = c.thread.latestRunId;
        c.thread.pendingRequestCount = 1;
      },
      'waiting',
      'input_required'
    ],
    ['finished', () => {}, 'completed', undefined]
  ];
  for (const [name, change, status, reason] of cases) {
    const f = fixture();
    try {
      const o = await replay(f, gap, kid(change)).observe('worker', run(10));
      assert.equal(o.status, status, name);
      assert.equal(o.reason, reason, name);
      assert.equal(o.result, undefined);
      if (name === 'asking')
        assert.match(o.detail![0], /^sub-agent session thread:delegated-task:.* is waiting for the owner$/);
    } finally {
      f.cleanup();
    }
  }
});

test('the live day replayed through the engine: send, the coordinator names its sub-agent and ends its turn, T3 wakes it, the report is taken', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.setTeam(
      {
        subagents: {
          text: 'Claude Sonnet 5.5, high, one at a time',
          target: { providerInstanceId: 'claudeAgent', model: 'claude-sonnet-5-5', options: { effort: 'high' } }
        }
      },
      'نفس الفريق'
    );
    const ATTEMPT = 'ea82c292-1ba8-465c-a71f-e706574f6536';
    let at: () => any = () => upTo(9),
      kidWorking = true,
      id = '',
      sends = 0,
      clock = Date.parse('2026-12-03T15:57:04Z');
    f.d.now = () => clock;
    const child = () => {
      const c = copy(CHILD);
      if (kidWorking) {
        c.thread.status = 'running';
        c.thread.activeRunId = c.thread.latestRunId;
      }
      return c;
    };
    const real = replay(f, () => (id ? JSON.parse(as(f, JSON.stringify(at()), ATTEMPT, id)) : at()), child),
      t3 = Object.create(real);
    // Only the dispatch message exists when T3 acknowledges the send.
    t3.send = async (_thread: string, prompt: string) => {
      sends++;
      id = promptContract(prompt).attemptId;
      at = () =>
        upTo(10, x => {
          x.thread.status = 'running';
          x.thread.activeRunId = run(10);
          x.messages = x.messages.filter((m: any) => ord(m.runId) < 10 || m.role === 'user');
        });
      return { threadId: 'worker', runId: run(10) };
    };
    const tick = async () => {
      clock += 6000;
      await f.d.tick(t3, { collect: true, notify: 'none' });
      return f.d.task('T1');
    };
    await f.d.dispatch('T1', 'worker', t3);
    assert.equal((await tick()).state, 'running');
    at = () =>
      upTo(10, x => {
        x.thread.status = 'completed';
      }); // the line is written and the turn is over; the sub-agent works
    for (let i = 0; i < 12; i++)
      assert.equal(
        (await tick()).state,
        'running',
        'well past the stall threshold: a sub-agent the record can see working is not a silence'
      );
    kidWorking = false;
    at = () => LIVE;
    (real as any).kidCheck.clear(); // the sub-agent finished, T3 woke the coordinator, the report is in run 11 (the adapter's five-second memory of the sub-agent is real time, the test's clock is not)
    const t = await tick();
    assert.equal(t.state, 'reported_done');
    assert.ok(t.checkEvidence);
    assert.deepEqual(alerts(f), []);
    assert.equal(sends, 1);
    assert.equal(f.d.all('attempt').find((a: any) => a.id === id).resultRunId, run(11));
  } finally {
    f.cleanup();
  }
});

test("the live unreadable report: a coordinator that wrote a broken report is the manager's to retry, at once, and the owner is not called", async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.setTeam({ subagents: { text: 'one sub-agent' } }, 'وكيل واحد');
    const ATTEMPT = 'b6a0e18f-cca6-4e5c-be3c-68abde5b0dad';
    let at: () => any = () => upTo(3),
      id = '',
      sends = 0,
      clock = Date.parse('2026-12-03T14:31:28Z');
    f.d.now = () => clock;
    const real = replay(f, () =>
        id
          ? JSON.parse(as(f, JSON.stringify(at()), ATTEMPT, id).replaceAll('"taskId\\":\\"T2', '"taskId\\":\\"T1'))
          : at()
      ),
      t3 = Object.create(real);
    t3.send = async (_thread: string, prompt: string) => {
      sends++;
      id = promptContract(prompt).attemptId;
      return { threadId: 'worker', runId: run(4) };
    };
    await f.d.dispatch('T1', 'worker', t3);
    at = () => upTo(4);
    clock += 6000;
    await f.d.tick(t3, { collect: true, notify: 'none' });
    const t = f.d.task('T1');
    assert.deepEqual(
      [t.state, t.reason, t.quiescent],
      ['blocked_external', 'invalid_or_failed_result', true],
      'as in 0.4.1: stopped where the manager may retry'
    );
    assert.deepEqual(alerts(f), [], 'no patience timer, and no alert for the owner');
    f.d.retry('T1');
    assert.equal(f.d.task('T1').state, 'ready');
    assert.equal(sends, 1);
  } finally {
    f.cleanup();
  }
});
