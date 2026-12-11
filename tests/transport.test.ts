import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CliAdapter } from '../src/t3.ts';
import { fixture } from './helpers.ts';

test('CLI observations use the exact run and never an unrelated newer result', async () => {
  const f = fixture();
  try {
    const adapter = new CliAdapter(f.d, {
      call: async args => ({
        thread: {
          threadId: 'worker',
          projectId: 'p',
          link: 'https://app.t3.codes/threads/env/worker',
          status: 'completed',
          latestRunId: 'different',
          worktreePath: f.project,
          pendingBackgroundTasks: []
        },
        messages: [{ role: 'assistant', runId: 'different', text: '{"status":"reported_done"}' }],
        error: null
      })
    });
    assert.equal((await adapter.observe('worker', 'expected')).status, 'unknown');
  } finally {
    f.cleanup();
  }
});
test('missing child metadata stays unknown and foreign live project is rejected', async () => {
  const f = fixture();
  try {
    const adapter = new CliAdapter(f.d, {
      call: async () => ({
        thread: {
          threadId: 'worker',
          projectId: 'p',
          link: 'https://app.t3.codes/threads/env/worker',
          status: 'completed',
          latestRunId: 'r',
          worktreePath: f.project
        },
        messages: [],
        error: null
      })
    });
    assert.equal((await adapter.observe('worker', 'r')).hasLiveChildren, null);
    const foreign = new CliAdapter(f.d, {
      call: async () => ({
        thread: {
          threadId: 'worker',
          projectId: 'other',
          link: 'https://app.t3.codes/threads/env/worker',
          worktreePath: f.project
        },
        messages: []
      })
    });
    await assert.rejects(foreign.observe('worker', 'r'), /project/);
  } finally {
    f.cleanup();
  }
});
test('lost sends reconcile only an exact user marker, not a quoted assistant marker', async () => {
  const f = fixture();
  try {
    const payload: any = {
      thread: {
        threadId: 'worker',
        projectId: 'p',
        link: 'https://app.t3.codes/threads/env/worker',
        worktreePath: f.project
      },
      messages: [{ role: 'assistant', runId: 'fake', text: '[marker]\nhello' }]
    };
    const adapter = new CliAdapter(f.d, { call: async () => payload });
    assert.equal(await adapter.reconcile('worker', '[marker]'), null);
    payload.messages.push({ role: 'user', runId: 'real', text: '[marker]\nhello' });
    assert.deepEqual(await adapter.reconcile('worker', '[marker]'), { threadId: 'worker', runId: 'real' });
  } finally {
    f.cleanup();
  }
});
test('CLI sends prompts through stdin and refuses commands to an unregistered thread', async () => {
  const f = fixture();
  try {
    let sent: any;
    const adapter = new CliAdapter(f.d, {
      call: async (args, input) => {
        sent = { args, input };
        return { threadId: 'worker', runId: 'r' };
      }
    });
    const prompt = '[marker]\nUse `literal` and $(literal), not shell evaluation';
    await adapter.send('worker', prompt, '[marker]');
    assert.equal(sent.input, prompt);
    assert.deepEqual(sent.args, ['thread', 'send', 'worker', '-', '--json']);
    await assert.rejects(adapter.send('foreign', 'x', 'x'), /registered/);
  } finally {
    f.cleanup();
  }
});
