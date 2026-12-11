// v0.4.2: what the first live delegation showed (3 December 2026, T3 Code 0.1.13, fixtures 07-10).
// A coordinator handed its task to a sub-agent with T3's delegate_task. T3 answered "Completion wakes this thread ... end your
// turn", the coordinator ended its run, and when the sub-agent finished T3 started a second run in which the coordinator
// reviewed, ran the checks and reported. The record followed the first run only: it raised a false "waiting for the owner"
// alert in the gap, then stopped on newer_or_missing_run and the owner had to resolve a task that had gone well.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { CliAdapter } from '../src/t3.ts';
import { fixture, approve, promptContract } from './helpers.ts';

const dir = join(import.meta.dirname, 'fixtures', 't3-0.1.13'),
  load = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8'));
const LIVE = load('07-coordinator-reported-in-wake-run.json'),
  CHILD = load('08-subagent-finished.json');
const RUN1 = LIVE.messages[0].runId,
  RUN2 = LIVE.thread.latestRunId,
  ATTEMPT = '6e47dc54-205d-499c-ae44-926eeef996d0',
  KID = CHILD.thread.threadId;
const copy = (x: any) => JSON.parse(JSON.stringify(x));
/**
 * The capture as the record sees it for the attempt of this test: the captured attempt id becomes the test's, and so does the whole marker
 * of its dispatch message (plan hash, task, attempt). From v0.8.0 only the attempt's own marker proves that a run's history was read whole.
 */
const as = (f: any, text: string, captured: string, id: string) =>
  text
    .replace(new RegExp(`\\[DIRECTOR:[0-9a-f]{64}:T\\d+:${captured}\\]`, 'g'), f.d.get('attempt', id)?.marker ?? '$&')
    .replaceAll(captured, id);
/** The coordinator thread at an earlier moment of the same story, cut from the live capture. Only what T3 would not yet have is removed. */
function moment(kind: 'gap' | 'woken' | 'done', change: (x: any) => void = () => {}) {
  const x = copy(LIVE);
  if (kind === 'gap') {
    x.thread = { ...x.thread, latestRunId: RUN1, activeRunId: null, runCount: 1 };
    x.messages = x.messages.filter((m: any) => m.runId === RUN1);
  }
  if (kind === 'woken') {
    x.thread = { ...x.thread, status: 'running', activeRunId: RUN2 };
    x.messages = x.messages.slice(0, -1);
  }
  change(x);
  return x;
}
/** Replays captured output for the coordinator and, by its real id, for the sub-agent. Only identity is mapped to the test binding. */
function replay(f: any, current: () => any, child: () => any = () => null, log: string[][] = []) {
  const b = f.d.binding();
  // The captured report is from 3 December (v0.4.1), before a delegating run was asked to list the sessions it used. It is replayed as a
  // v0.6.4 coordinator writes it: the same report with that list (the sub-agent of the capture where the test replays one, else none).
  const listed = (x: any) => ({
    ...x,
    messages: x.messages.map((m: any) =>
      m.role === 'assistant' && typeof m.text === 'string'
        ? {
            ...m,
            text: m.text.replace(
              /"status":"reported_done","summary":"One sub-agent/,
              `"status":"reported_done","subagents":${JSON.stringify(child() ? [child().thread.threadId] : [])},"summary":"One sub-agent`
            )
          }
        : m
    )
  });
  return new CliAdapter(f.d, {
    call: async args => {
      log.push(args);
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      const n = Number(args[args.indexOf('--messages') + 1]);
      if (args[2] !== 'worker') {
        const c = child();
        if (!c || args[2] !== c.thread.threadId) throw new Error('thread not found');
        return {
          ...c,
          thread: {
            ...c.thread,
            parentThreadId: c.thread.parentThreadId === LIVE.thread.threadId ? 'worker' : c.thread.parentThreadId,
            projectId: 'p'
          },
          messages: n ? c.messages.slice(-n) : []
        };
      }
      const x = listed(current());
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
const named = (x: any) => {
  x.messages.splice(2, 0, { role: 'assistant', runId: RUN1, text: `Delegated.\nDELEGATED-THREAD: ${KID}` });
};

test('T3 0.1.13 live: the report a coordinator writes after its sub-agent wakes it is the answer to the run the record followed', async () => {
  const f = fixture();
  try {
    assert.equal(LIVE.thread.runCount, 2);
    assert.equal(LIVE.thread.activeRunId, null);
    assert.notEqual(RUN1, RUN2);
    assert.deepEqual(
      LIVE.messages.map((m: any) => [m.role, m.runId === RUN1 ? 1 : 2]),
      [
        ['user', 1],
        ['assistant', 1],
        ['assistant', 1],
        ['assistant', 2],
        ['assistant', 2]
      ],
      'T3 started the second run itself: it has no user message'
    );
    const o = await replay(f, () => LIVE).observe('worker', RUN1);
    assert.equal(o.status, 'completed');
    assert.equal(o.runId, RUN1, 'still the observation of the run that was followed');
    assert.deepEqual([o.result.taskId, o.result.attemptId, o.result.status], ['T1', ATTEMPT, 'reported_done']);
    assert.equal(o.resultRunId, RUN2, 'and it says which run carried the answer');
  } finally {
    f.cleanup();
  }
});

test('T3 0.1.13 live: a sub-agent is a thread T3 shows by id and does not list', () => {
  const t = CHILD.thread;
  assert.equal(t.parentThreadId, LIVE.thread.threadId);
  assert.equal(t.relationshipToParent, 'subagent');
  assert.equal(t.projectId, LIVE.thread.projectId);
  assert.match(t.threadId, /^thread:delegated-task:/);
  assert.equal(t.status, 'completed');
  assert.equal(t.pendingRequestCount, 0);
  const listed = load('09-thread-list-omits-subagents.json').map((x: any) => x.threadId);
  assert.ok(listed.includes(LIVE.thread.threadId));
  assert.ok(
    !listed.includes(t.threadId),
    '`t3 thread list --project` does not include it: the record cannot find sub-agents by listing'
  );
  const call = readFileSync(join(dir, '10-delegate-task-call-and-schemas.txt'), 'utf8');
  assert.match(call, /mode:\s+"async"/);
  assert.match(call, /Completion wakes this thread\. Do not wait on it or poll it\./);
  assert.match(call, /Mode 'wait' only\. At most 45 s/);
});

// The moments between were not captured: the relay saw them, nobody saved them. They are cut from the live capture and say so.
test('derived from the live capture: between the coordinator ending its turn and T3 waking it, nobody is waiting for the owner', async () => {
  const f = fixture();
  try {
    // T3 calls this state something the adapter used to read as "asking". With no request open, it is not a question.
    for (const status of ['waiting', 'awaiting_input', 'requires_action']) {
      const o = await replay(f, () =>
        moment('gap', x => {
          x.thread.status = status;
          x.thread.pendingRequestCount = 0;
        })
      ).observe('worker', RUN1);
      assert.equal(o.status, 'running', `status "${status}" with pendingRequestCount 0`);
      assert.equal(o.reason, 'delegated_work');
    }
    // A request really open is still a question, whatever the status says.
    const asking = await replay(f, () =>
      moment('gap', x => {
        x.thread.status = 'waiting';
        x.thread.pendingRequestCount = 1;
      })
    ).observe('worker', RUN1);
    assert.equal(asking.status, 'waiting');
    assert.equal(asking.reason, 'input_required');
    // A T3 that does not report the count at all: the status is the only signal there is, as before.
    const older = await replay(f, () =>
      moment('gap', x => {
        x.thread.status = 'waiting';
        delete x.thread.pendingRequestCount;
      })
    ).observe('worker', RUN1);
    assert.equal(older.status, 'waiting');
  } finally {
    f.cleanup();
  }
});

test('derived from the live capture: the wake run is followed while it works, and a question in it still reaches the owner', async () => {
  const f = fixture();
  try {
    const working = await replay(f, () => moment('woken')).observe('worker', RUN1);
    assert.equal(working.status, 'running');
    assert.equal(working.runId, RUN1);
    const asking = await replay(f, () =>
      moment('woken', x => {
        x.thread.pendingRequestCount = 1;
      })
    ).observe('worker', RUN1);
    assert.equal(asking.status, 'waiting');
    assert.equal(asking.reason, 'input_required');
    // A T3 that reports no request count: while a run is active, a waiting-like status is the only sign of a question, as before.
    const older = await replay(f, () =>
      moment('woken', x => {
        x.thread.status = 'waiting';
        delete x.thread.pendingRequestCount;
      })
    ).observe('worker', RUN1);
    assert.equal(older.status, 'waiting');
    assert.equal(older.reason, 'input_required');
    const blocked = await replay(f, () =>
      moment('woken', x => {
        x.thread.status = 'waiting';
        delete x.thread.pendingRequestCount;
        x.thread.blockedOnThreadWait = true;
      })
    ).observe('worker', RUN1);
    assert.equal(blocked.status, 'running', 'and waiting on another thread is still work');
    // T3 names an active run that is neither the followed run nor a continuation of it: nothing is concluded.
    const odd = await replay(f, () =>
      moment('gap', x => {
        x.thread.status = 'running';
        x.thread.activeRunId = RUN1.replace(/:ordinal:1$/, ':ordinal:9');
      })
    ).observe('worker', RUN1);
    assert.equal(odd.status, 'unknown');
    assert.equal(odd.reason, 'newer_or_missing_run');
  } finally {
    f.cleanup();
  }
});

test('a newer run that somebody started by writing in the session is not a continuation: the owner still decides', async () => {
  const f = fixture();
  try {
    const typed = (x: any) => {
      x.messages.splice(3, 0, { role: 'user', runId: RUN2, text: 'actually, also rename the function' });
    };
    for (const kind of ['done', 'woken'] as const) {
      const o = await replay(f, () => moment(kind, typed)).observe('worker', RUN1);
      assert.equal(o.status, 'unknown');
      assert.equal(o.reason, 'newer_or_missing_run', kind);
    }
    // A user message with no run id after the followed run started is treated the same way.
    const queued = await replay(f, () =>
      moment('done', x => {
        x.messages.splice(3, 0, { role: 'user', text: 'hello?' });
      })
    ).observe('worker', RUN1);
    assert.equal(queued.reason, 'newer_or_missing_run');
    // A latest run that is not a later run of this thread proves nothing.
    for (const latest of [
      RUN1.replace(/:ordinal:1$/, ':ordinal:0'),
      'run:thread:someone-else:ordinal:2',
      'garbled',
      null
    ]) {
      const o = await replay(f, () =>
        moment('done', x => {
          x.thread.latestRunId = latest;
        })
      ).observe('worker', RUN1);
      assert.equal(o.status, 'unknown', String(latest));
      assert.equal(o.reason, 'newer_or_missing_run');
    }
    // The followed run is not in what T3 returned (long history): read deeper once; still not there, nothing is concluded.
    const log: string[][] = [];
    const cut = await replay(
      f,
      () =>
        moment('done', x => {
          x.messages = x.messages.filter((m: any) => m.runId !== RUN1);
        }),
      () => null,
      log
    ).observe('worker', RUN1);
    assert.equal(cut.reason, 'newer_or_missing_run');
    assert.deepEqual(
      log.filter(a => a[1] === 'show' && a[2] === 'worker').map(a => a[a.indexOf('--messages') + 1]),
      ['100', '400']
    );
  } finally {
    f.cleanup();
  }
});

test('the coordinator names the sub-agent thread, so the record can see it: working, asking, or not its own', async () => {
  const f = fixture();
  try {
    const kid = (change: (c: any) => void) => () => {
      const c = copy(CHILD);
      change(c);
      return c;
    };
    const gap = () =>
      moment('gap', x => {
        x.thread.status = 'completed';
        named(x);
      });
    // The sub-agent is working: the task is running, with no guess about what T3 calls the parent meanwhile.
    const working = await replay(
      f,
      gap,
      kid(c => {
        c.thread.status = 'running';
        c.thread.activeRunId = c.thread.latestRunId;
      })
    ).observe('worker', RUN1);
    assert.equal(working.status, 'running');
    assert.equal(working.reason, 'delegated_work');
    assert.equal(working.hasLiveChildren, true);
    // The sub-agent stopped on a question: that is the owner's, and the alert names the session.
    const f2 = fixture();
    try {
      const asking = await replay(
        f2,
        gap,
        kid(c => {
          c.thread.status = 'running';
          c.thread.activeRunId = c.thread.latestRunId;
          c.thread.pendingRequestCount = 1;
        })
      ).observe('worker', RUN1);
      assert.equal(asking.status, 'waiting');
      assert.equal(asking.reason, 'input_required');
      assert.ok(
        asking.detail?.[0].includes(KID) && /Add median to columnStats/.test(asking.detail[0]),
        'the sub-agent session, by id and title'
      );
    } finally {
      f2.cleanup();
    }
    // A thread id that is not this coordinator's sub-agent (mistyped, or someone else's) tells the record nothing.
    const f3 = fixture();
    try {
      const foreign = await replay(
        f3,
        gap,
        kid(c => {
          c.thread.parentThreadId = 'another-thread';
          c.thread.activeRunId = c.thread.latestRunId;
          c.thread.pendingRequestCount = 1;
        })
      ).observe('worker', RUN1);
      assert.equal(foreign.status, 'completed');
      assert.equal(foreign.result, undefined);
      const missing = await replay(f3, gap, () => null).observe('worker', RUN1);
      assert.equal(missing.status, 'completed', 'a sub-agent T3 cannot show is not assumed to be working');
    } finally {
      f3.cleanup();
    }
    // The sub-agent has finished and T3 has not woken the coordinator yet: nothing is live, and there is no result.
    const f4 = fixture();
    try {
      const done = await replay(f4, gap, () => CHILD).observe('worker', RUN1);
      assert.equal(done.status, 'completed');
      assert.equal(done.result, undefined);
      assert.equal(done.hasLiveChildren, false);
    } finally {
      f4.cleanup();
    }
  } finally {
    f.cleanup();
  }
});

test('replayed through the engine: delegate, end the turn, wake, report; no alert, no second send, checks run', async () => {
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
      'خل الوكلاء الفرعيين على Sonnet'
    );
    let at: () => any = () =>
        moment('gap', x => {
          x.thread = { ...x.thread, latestRunId: null, runCount: 0, status: 'idle' };
          x.messages = [];
        }),
      id = '',
      sends = 0,
      clock = Date.parse('2026-12-03T14:13:51Z');
    f.d.now = () => clock;
    const real = replay(
        f,
        () => (id ? JSON.parse(as(f, JSON.stringify(at()), ATTEMPT, id)) : at()),
        () => CHILD
      ),
      t3 = Object.create(real);
    t3.send = async (_thread: string, prompt: string) => {
      sends++;
      id = promptContract(prompt).attemptId;
      at = () =>
        moment('gap', x => {
          x.thread.status = 'running';
          x.thread.activeRunId = RUN1;
          x.messages = x.messages.slice(0, 2);
        });
      return { threadId: 'worker', runId: RUN1 };
    };
    const tick = async () => {
      clock += 5000;
      await f.d.tick(t3, { collect: true, notify: 'none' });
      return f.d.task('T1');
    };
    await f.d.dispatch('T1', 'worker', t3);
    assert.equal((await tick()).state, 'running');
    at = () =>
      moment('gap', x => {
        x.thread.status = 'waiting';
      }); // 14:14:28 the coordinator ended its turn; the sub-agent works
    for (let i = 0; i < 4; i++) {
      const t = await tick();
      assert.equal(t.state, 'running');
      assert.equal(t.reason ?? null, null);
    }
    at = () => moment('woken'); // 14:14:51 T3 woke the coordinator
    assert.equal((await tick()).state, 'running');
    at = () => LIVE; // 14:17:05 the report, in the second run
    const t = await tick();
    assert.equal(t.state, 'reported_done');
    assert.ok(t.checkEvidence, 'the machine check ran on the delegated work');
    assert.deepEqual(alerts(f), [], 'the owner was not called');
    assert.equal(sends, 1);
    const a = f.d.all('attempt').find((x: any) => x.id === id);
    assert.equal(a.resultRunId, RUN2);
    assert.equal(a.runId, RUN1, 'the record keeps both: the run it sent and the run that answered');
    assert.deepEqual(
      f.d
        .all('event')
        .filter((e: any) => e.type === 'run_continued')
        .map((e: any) => [e.attemptId, e.from, e.to]),
      [[id, RUN1, RUN2]]
    );
  } finally {
    f.cleanup();
  }
});

test('a coordinator whose turn ended with no result and no sub-agent in sight is given time, then the owner is asked; it is never re-sent blindly', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.setTeam({ subagents: { text: 'one sub-agent' } }, 'وكيل واحد');
    let at: () => any = () =>
        moment('gap', x => {
          x.thread = { ...x.thread, latestRunId: null, runCount: 0, status: 'idle' };
          x.messages = [];
        }),
      id = '',
      sends = 0,
      clock = Date.parse('2026-12-03T14:13:51Z');
    f.d.now = () => clock;
    const real = replay(f, () => (id ? JSON.parse(as(f, JSON.stringify(at()), ATTEMPT, id)) : at())),
      t3 = Object.create(real);
    t3.send = async (_thread: string, prompt: string) => {
      sends++;
      id = promptContract(prompt).attemptId;
      return { threadId: 'worker', runId: RUN1 };
    };
    const tick = async (ms: number) => {
      clock += ms;
      await f.d.tick(t3, { collect: true, notify: 'none' });
      return f.d.task('T1');
    };
    await f.d.dispatch('T1', 'worker', t3);
    at = () =>
      moment('gap', x => {
        x.thread.status = 'completed';
      }); // turn over, nothing reported, T3 says nothing more
    for (let i = 0; i < 3; i++) {
      const t = await tick(f.d.stallMs / 4);
      assert.equal(t.state, 'running', 'inside the threshold the record waits');
    }
    assert.deepEqual(alerts(f), []);
    const stopped = await tick(f.d.stallMs);
    assert.equal(stopped.state, 'blocked_external');
    assert.equal(stopped.reason, 'ended_without_result');
    assert.deepEqual(alerts(f), ['ended_without_result']);
    assert.equal(sends, 1, 'nothing was sent again while a sub-agent might still be writing');
    const seen = f.d.all('inbox').find((e: any) => e.reason === 'ended_without_result').seen;
    assert.deepEqual(
      [seen.status, seen.pendingRequestCount, seen.activeRunId, seen.latestRunId],
      ['completed', 0, null, RUN1],
      'the alert records what T3 said, so the next diagnosis needs no capture'
    );
    // The wake came late: the report is taken, the stop is lifted, and no one had to resolve anything.
    at = () => LIVE;
    const t = await tick(5000);
    assert.equal(t.state, 'reported_done');
    assert.equal(t.reason, null);
    assert.equal(sends, 1);
  } finally {
    f.cleanup();
  }
});

test('without a team nothing changes: a finished run with no result is an invalid result at once', async () => {
  const f = fixture();
  try {
    approve(f.d);
    let at: () => any = () =>
        moment('gap', x => {
          x.thread = { ...x.thread, latestRunId: null, runCount: 0, status: 'idle' };
          x.messages = [];
        }),
      id = '',
      clock = Date.parse('2026-12-03T14:13:51Z');
    f.d.now = () => clock;
    const real = replay(f, () => (id ? JSON.parse(as(f, JSON.stringify(at()), ATTEMPT, id)) : at())),
      t3 = Object.create(real);
    t3.send = async (_thread: string, prompt: string) => {
      id = promptContract(prompt).attemptId;
      return { threadId: 'worker', runId: RUN1 };
    };
    await f.d.dispatch('T1', 'worker', t3);
    at = () =>
      moment('gap', x => {
        x.thread.status = 'completed';
      });
    clock += 5000;
    await f.d.tick(t3, { collect: true, notify: 'none' });
    const t = f.d.task('T1');
    assert.equal(t.state, 'blocked_external');
    assert.equal(t.reason, 'invalid_or_failed_result');
  } finally {
    f.cleanup();
  }
});

test('the coordinator is told how T3 delegation really ends: name the thread, end the turn, report when woken', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.setTeam({ subagents: { text: 'one sub-agent', target: { providerInstanceId: 'claudeAgent' } } }, 'وكيل واحد');
    await f.d.tick(f.adapter, { advance: true });
    const p = f.d.all('attempt').find((a: any) => a.kind === 'execute').prompt;
    assert.match(p, /DELEGATED-THREAD: <childThreadId>/);
    assert.match(p, /end your turn/i);
    assert.match(p, /wakes you/);
    assert.match(p, /only in the turn in which/i, 'the result is written once, when the work is finished and checked');
    assert.doesNotMatch(
      p,
      /Stay in this turn until every sub-agent has finished/,
      'T3 tells the coordinator the opposite, and T3 wins'
    );
    assert.doesNotMatch(p, /mode.{0,20}wait/i, 'wait mode gives up after 45 seconds and is not the way');
  } finally {
    f.cleanup();
  }
});

test('a record that 0.4.1 stopped on newer_or_missing_run recovers by itself after the upgrade, if the owner has not resolved it yet', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.setTeam({ subagents: { text: 'one sub-agent' } }, 'وكيل واحد');
    let at: () => any = () =>
        moment('gap', x => {
          x.thread = { ...x.thread, latestRunId: null, runCount: 0, status: 'idle' };
          x.messages = [];
        }),
      id = '',
      sends = 0,
      clock = Date.parse('2026-12-03T14:13:51Z');
    f.d.now = () => clock;
    const real = replay(f, () => (id ? JSON.parse(as(f, JSON.stringify(at()), ATTEMPT, id)) : at())),
      t3 = Object.create(real);
    t3.send = async (_thread: string, prompt: string) => {
      sends++;
      id = promptContract(prompt).attemptId;
      return { threadId: 'worker', runId: RUN1 };
    };
    await f.d.dispatch('T1', 'worker', t3);
    // What 0.4.1 left in the owner's record on 3 December: the attempt still "running", the task stopped, the owner alerted.
    f.d.tx(() => f.d.attention(f.d.task('T1'), 'newer_or_missing_run'));
    assert.deepEqual(
      [f.d.task('T1').state, f.d.task('T1').reason, f.d.all('attempt').find((a: any) => a.id === id).state],
      ['blocked_external', 'newer_or_missing_run', 'running']
    );
    at = () => LIVE;
    clock += 5000;
    await f.d.tick(t3, { collect: true, notify: 'none' });
    const t = f.d.task('T1');
    assert.equal(t.state, 'reported_done');
    assert.equal(t.reason, null);
    assert.ok(t.checkEvidence);
    assert.equal(sends, 1);
  } finally {
    f.cleanup();
  }
});
