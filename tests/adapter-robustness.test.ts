// Review fixes 2026-12-02: the CLI adapter must not lose a result to formatting or read a finished thread as running.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { CliAdapter, cliCall, extractResult } from '../src/t3.ts';
import { NotSent } from '../src/director.ts';
import { fixture } from './helpers.ts';

const R = { taskId: 'T1', attemptId: 'A1', status: 'reported_done' };
test('a worker result is found after prose, inside a fence, and the final one wins; an echoed contract is not a result', () => {
  assert.deepEqual(extractResult(JSON.stringify(R)), R);
  assert.deepEqual(extractResult('All checks pass. Final result:\n' + JSON.stringify(R)), R);
  assert.deepEqual(extractResult('```json\n' + JSON.stringify(R, null, 2) + '\n```\nDone.'), R);
  const review = { ...R, status: 'pass', criteria: { AC1: true }, findings: 'ran {the} "check"' };
  assert.deepEqual(extractResult('Verdict: ' + JSON.stringify(review) + ' — end.'), review);
  assert.equal(
    extractResult('I received {"taskId":"T1","attemptId":"A1","kind":"execute","goal":"x"} and will start.'),
    null
  );
  assert.equal(
    extractResult('first ' + JSON.stringify({ ...R, status: 'blocked_external' }) + ' later ' + JSON.stringify(R))
      .status,
    'reported_done'
  );
  assert.equal(extractResult('no json here { broken'), null);
});

function scripted(f: any, state: { status: string; text: string; calls: number }) {
  return new CliAdapter(f.d, {
    call: async args => {
      state.calls++;
      if (args[1] === 'list') {
        if (args[3] === f.d.binding().root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      return {
        thread: {
          threadId: 'worker',
          projectId: 'p',
          link: 'https://app.t3.codes/threads/env/worker',
          worktreePath: null,
          status: state.status,
          activeRunId: null,
          latestRunId: 'r1',
          pendingBackgroundTasks: []
        },
        messages: [
          { role: 'assistant', runId: 'r1', text: 'thinking…' },
          { role: 'assistant', runId: 'r1', text: state.text }
        ]
      };
    }
  });
}
test('observe parses a result that follows a sentence, and the last message of the run wins', async () => {
  const f = fixture();
  try {
    const s = { status: 'completed', text: 'Done.\n' + JSON.stringify(R), calls: 0 };
    const o = await scripted(f, s).observe('worker', 'r1');
    assert.equal(o.status, 'completed');
    assert.deepEqual(o.result, R);
  } finally {
    f.cleanup();
  }
});
test('a thread the engine itself treats as idle is never observed as running', async () => {
  const f = fixture();
  try {
    const s = { status: 'idle', text: JSON.stringify(R), calls: 0 },
      a = scripted(f, s);
    assert.equal((await a.observe('worker', 'r1')).status, 'completed');
    s.text = 'no result';
    const o = await a.observe('worker', 'r1');
    assert.equal(o.status, 'unknown');
    assert.equal(o.reason, 'idle_without_result');
    (a as any).call = async () => ({
      thread: {
        threadId: 'worker',
        projectId: 'p',
        link: 'https://app.t3.codes/threads/env/worker',
        worktreePath: f.project,
        status: 'idle',
        activeRunId: null,
        latestRunId: 'r1',
        pendingBackgroundTasks: []
      },
      messages: [],
      error: { message: 'usage limit reached' }
    });
    const q = await a.observe('worker', 'r1');
    assert.equal(q.status, 'failed');
    assert.equal(q.reason, 'quota');
  } finally {
    f.cleanup();
  }
});
test('an unrecognized platform status keeps the run observed but is recorded once for the owner to see', async () => {
  const f = fixture();
  try {
    const s = { status: 'hibernating', text: 'x', calls: 0 },
      a = scripted(f, s);
    const o = await a.observe('worker', 'r1');
    assert.equal(o.status, 'running');
    assert.equal(o.platformStatus, 'hibernating');
  } finally {
    f.cleanup();
  }
});
test('base-workspace proof is cached briefly instead of spawning three CLI processes per read', async () => {
  const f = fixture();
  try {
    const s = { status: 'completed', text: 'x', calls: 0 },
      a = scripted(f, s),
      log: string[][] = [],
      call = (a as any).call;
    (a as any).call = (args: string[], input?: string) => {
      log.push(args);
      return call(args, input);
    };
    await a.inspect('worker');
    assert.equal(s.calls, 3);
    await a.inspect('worker');
    await a.observe('worker', 'r1');
    // The proof (the project folder and its parent listed) is made once; each later read is one `thread show`. Since v0.8.0 a look that can
    // conclude also asks T3 once which sub-agent sessions it lists under the thread (cached 15 s): one list, of the project folder only.
    assert.equal(s.calls, 6);
    assert.deepEqual(
      log.slice(3).map(x => x.slice(0, 2).join(' ')),
      ['thread show', 'thread show', 'thread list']
    );
    assert.equal(log[5][3], f.d.binding().root);
  } finally {
    f.cleanup();
  }
});
test('a T3 binary that cannot be started is a provable not-sent, and adapter pre-checks are too', async () => {
  const f = fixture();
  try {
    await assert.rejects(
      cliCall(join(f.root, 'no-such-t3'))(['thread', 'send', 'worker', '-', '--json'], 'x'),
      (e: any) => e instanceof NotSent
    );
    const a = new CliAdapter(f.d, { call: async () => ({}) });
    await assert.rejects(
      a.send('foreign', '[m]\nx', '[m]'),
      (e: any) => e instanceof NotSent && /registered/.test(e.message)
    );
  } finally {
    f.cleanup();
  }
});
