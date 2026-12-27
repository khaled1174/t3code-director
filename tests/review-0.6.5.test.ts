// v0.7.0: the fifth external review (of v0.6.5, 4 December 2026). Its findings came in through four doors to one question, "is anyone
// still writing in the project folder for this task?", each door with its own rule. There is one gate now (Director.writers). The tests
// marked with a review section fail on untouched v0.6.5 (docs/evidence/review-fixes/review-0.6.5-red.log); the others guard what must not
// change (the ordinary run stays silent) and the upgrade that will really happen, from 0.5.1.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync, mkdtempSync, rmSync, realpathSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawnSync } from 'node:child_process';
import { CliAdapter } from '../src/t3.ts';
import { Director } from '../src/director.ts';
import { fixture, plan, RemoteBoundary, promptContract } from './helpers.ts';
import { lab } from './cli-lab.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
  bin = join(root, 'bin', 'director');
const CHILD = JSON.parse(
  readFileSync(join(root, 'tests', 'fixtures', 't3-0.1.13', '08-subagent-finished.json'), 'utf8')
).thread;

/** A scripted T3 behind the real connector: the coordinator session `worker`, the reviewer, sub-agent sessions, and what each command returns. */
function t3(d: Director) {
  const b = d.binding(),
    base = (id: string, model: string): any => ({
      threadId: id,
      projectId: 'p',
      title: id,
      link: `t3-thread://v2/env/${id}`,
      model,
      status: 'completed',
      activeRunId: null,
      latestRunId: null,
      runCount: 0,
      itemCount: 0,
      pendingRequestCount: 0,
      blockedOnThreadWait: false,
      pendingBackgroundTasks: [],
      worktreePath: null,
      archived: false
    });
  const w = {
    threads: { worker: base('worker', 'approved-model'), review: base('review', 'approved-review') } as Record<
      string,
      any
    >,
    messages: { worker: [], review: [] } as Record<string, any[]>,
    calls: [] as string[][],
    most: Infinity,
    down: null as RegExp | null,
    shown: {} as Record<string, any>
  };
  const call = async (args: string[], input?: string) => {
    w.calls.push(args);
    if (w.down?.test(args.join(' '))) throw new Error('T3 CLI exit 1: connection reset');
    if (args[1] === 'list') {
      if (args[3] === b.root)
        return [
          { threadId: 'worker', projectId: 'p' },
          { threadId: 'review', projectId: 'p' }
        ];
      throw new Error('No T3 Code project matches');
    }
    if (args[1] === 'send') {
      const id = args[2],
        t = w.threads[id];
      t.runCount++;
      const runId = `run:thread:${id}:ordinal:${t.runCount}`;
      (w.messages[id] ??= []).push({ role: 'user', runId, text: input });
      Object.assign(t, { latestRunId: runId, activeRunId: runId, status: 'running', itemCount: t.itemCount + 1 });
      return { threadId: id, runId };
    }
    if (args[1] === 'show') {
      const id = args[2],
        n = Number(args[args.indexOf('--messages') + 1]);
      if (n > w.most) throw new Error('T3 response too large');
      if (id in w.shown) return w.shown[id];
      const t = w.threads[id];
      if (!t) throw new Error('T3 CLI exit 1: thread not found');
      return { thread: { ...t }, messages: n ? (w.messages[id] ?? []).slice(-n) : [], error: null };
    }
    throw new Error('unknown command');
  };
  const say = (text: string) => {
    w.messages.worker.push({ role: 'assistant', runId: w.threads.worker.latestRunId, text });
    w.threads.worker.itemCount++;
  };
  const kid = (id: string, working: boolean, extra: any = {}) => {
    w.threads[id] = {
      ...base(id, 'claude-sonnet-5-5'),
      parentThreadId: 'worker',
      relationshipToParent: 'subagent',
      title: `helper ${id}`,
      itemCount: 10,
      ...(working ? { status: 'running', activeRunId: `run:thread:${id}:ordinal:1` } : {}),
      ...extra
    };
  };
  return {
    w,
    kid,
    say,
    adapter: new CliAdapter(d, { call }),
    delegate(id: string, working = true, extra: any = {}) {
      kid(id, working, extra);
      say(`Delegated.\nDELEGATED-THREAD: ${id}`);
    },
    progress(n: number) {
      for (let i = 0; i < n; i++) say(`progress ${i}`);
    },
    report(fields: any) {
      const c = promptContract(w.messages.worker.filter(m => m.role === 'user').at(-1).text);
      say(
        'Done.\n' +
          JSON.stringify({
            taskId: c.taskId,
            attemptId: c.attemptId,
            status: 'reported_done',
            summary: 'did it',
            ...fields
          })
      );
    },
    end(status = 'completed') {
      Object.assign(w.threads.worker, { status, activeRunId: null });
    },
    /** T3 starts a run in the coordinator's session by itself when a sub-agent finishes: no user message. */
    wake() {
      const t = w.threads.worker;
      t.runCount++;
      Object.assign(t, {
        latestRunId: `run:thread:worker:ordinal:${t.runCount}`,
        activeRunId: `run:thread:worker:ordinal:${t.runCount}`,
        status: 'running',
        itemCount: t.itemCount + 1
      });
    },
    finish(id: string) {
      Object.assign(w.threads[id], { status: 'completed', activeRunId: null });
    },
    reads: (id: string, n: number) =>
      w.calls.filter(a => a[1] === 'show' && a[2] === id && a[a.indexOf('--messages') + 1] === String(n)).length
  };
}
async function start(tasks = 2, team = true) {
  const f = fixture();
  f.d.approve(f.d.setPlan(plan(tasks)));
  if (team) f.d.setTeam({ subagents: { text: 'two helpers' } }, 'وكيلان');
  const s = t3(f.d);
  await f.d.dispatch('T1', null, s.adapter);
  const a = f.d.all('attempt').at(-1);
  let clock = Date.now();
  f.d.now = () => clock;
  return {
    f,
    s,
    a,
    look: () => f.d.tick(s.adapter, { collect: true, notify: 'none' }),
    later: () => {
      clock += f.d.stallMs + 1;
    }
  };
}
const SENT = /another run pending|still at work/;

test('review 5, 1: a known sub-agent does not excuse looking for the others; the set must be complete, not merely non-empty', async () => {
  for (const said of [undefined, ['B'], [], ['A', 'B']]) {
    const { f, s, a, look } = await start(),
      label = JSON.stringify(said ?? 'no list');
    try {
      // A first, then 115 progress messages, then B, which has finished; then the report. The record looked at none of it while it happened.
      s.delegate('A');
      s.progress(115);
      s.delegate('B', false);
      s.report(said === undefined ? {} : { subagents: said });
      s.end();
      await look();
      await look();
      assert.equal(f.d.task('T1').state, 'running', `${label}: the report waits while A works`);
      assert.equal(f.d.all('evidence').length, 0, `${label}: no check ran`);
      assert.ok(f.d.get('attempt', a.id).kids.includes('A'), `${label}: A is found and kept with the attempt`);
      await assert.rejects(f.d.dispatch('T2', null, s.adapter), SENT, `${label}: T2 is not sent`);
      s.finish('A');
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done', `${label}: the report is taken once A has finished`);
      assert.equal(
        s.reads('worker', 1000),
        1,
        `${label}: the whole history was read once; unchanged since, it was not read again`
      );
    } finally {
      f.cleanup();
    }
  }
});

test('review 5, 2: a whole-history read ends complete, failed or truncated; only complete proves; failed is read again; [] and no list are judged alike', async () => {
  // (a) T3 does not answer the long reads for a while. One report says [], the other says nothing: the same outcome for both.
  for (const said of [[], undefined]) {
    const { f, s, a, look, later } = await start(),
      label = JSON.stringify(said ?? 'no list');
    try {
      s.delegate('A');
      s.progress(150);
      s.report(said ? { subagents: said } : {});
      s.end();
      s.w.down = /--messages (1000|400) /;
      await look();
      await look();
      assert.equal(f.d.task('T1').state, 'running', label);
      assert.equal(f.d.all('evidence').length, 0, label);
      await assert.rejects(f.d.dispatch('T2', null, s.adapter), SENT);
      later();
      await look();
      const t = f.d.task('T1');
      assert.deepEqual([t.state, t.reason], ['blocked_external', 'subagents_unknown'], label);
      assert.match(t.detail.join(' '), /T3 did not answer/);
      // T3 answers again. The long read was never counted as made: it is made now, finds A, and waits for it.
      s.w.down = null;
      await look();
      assert.ok(f.d.get('attempt', a.id).kids.includes('A'), label);
      assert.equal(f.d.task('T1').state, 'running', label);
      s.finish('A');
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done', label);
    } finally {
      f.cleanup();
    }
  }
  // (b) The naming line is older than anything T3 lets the record read (1000 messages, or 400 when 1000 is refused as too large).
  // Not proven, whatever the report says; and the long read is made once while the thread does not change, not at every look.
  for (const most of [Infinity, 400]) {
    const { f, s, look, later } = await start();
    try {
      s.delegate('A');
      s.progress(1100);
      s.report({ subagents: [] });
      s.end();
      s.w.most = most;
      for (let i = 0; i < 3; i++) await look();
      assert.equal(f.d.task('T1').state, 'running');
      assert.equal(f.d.all('evidence').length, 0);
      assert.equal(s.reads('worker', 1000), 1, 'one long read while nothing changes');
      later();
      await look();
      const t = f.d.task('T1');
      assert.deepEqual([t.state, t.reason], ['blocked_external', 'subagents_unknown']);
      assert.match(t.detail.join(' '), /longer than T3 lets the record read/);
    } finally {
      f.cleanup();
    }
  }
  // (c) A list of objects names a working sub-agent that no line names: its id is taken and it is read. A list that is not one is "not known".
  {
    const { f, s, a, look } = await start();
    try {
      s.kid('earlier', true);
      s.report({ subagents: [{ threadId: 'earlier' }] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      assert.deepEqual(f.d.get('attempt', a.id).kids, ['earlier']);
      s.finish('earlier');
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
    } finally {
      f.cleanup();
    }
  }
  {
    const { f, s, look, later } = await start();
    try {
      s.report({ subagents: [42] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running', 'never "none"');
      {
        const g = await start();
        try {
          g.s.report({ subagents: 'A' });
          g.s.end();
          await g.look();
          assert.equal(g.f.d.task('T1').state, 'running', 'a string is not a list');
        } finally {
          g.f.cleanup();
        }
      }
      later();
      await look();
      assert.equal(f.d.task('T1').reason, 'subagents_unknown');
      assert.match(f.d.task('T1').detail.join(' '), /not a list of session ids/);
    } finally {
      f.cleanup();
    }
  }
  // (e) The whole history was read once. Then T3 wakes the coordinator: it names C, writes 450 more messages and reports (the short reads
  // no longer reach the run that was sent). The earlier proof is not reused for a thread that has changed: it is read whole again, and C
  // is found. Once C has finished, the run is still followed through its long wake run: no false stop.
  {
    const { f, s, a, look } = await start();
    try {
      s.delegate('A');
      s.progress(150);
      s.end();
      await look();
      assert.ok(f.d.get('attempt', a.id).history, 'a whole read is on record');
      s.finish('A');
      s.wake();
      s.delegate('C');
      s.progress(450);
      s.report({ subagents: ['A'] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      assert.ok(f.d.get('attempt', a.id).kids.includes('C'));
      s.finish('C');
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
    } finally {
      f.cleanup();
    }
  }
  // (d) The whole history read, and it names nobody: taken, whether the report says [] or nothing (v0.6.5 stopped the second). A short run
  // needs no long read for that.
  for (const said of [[], undefined]) {
    const { f, s, look } = await start();
    try {
      s.report(said ? { subagents: said } : {});
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done', JSON.stringify(said ?? 'no list'));
      assert.equal(s.reads('worker', 1000), 0);
    } finally {
      f.cleanup();
    }
  }
});

test('review 5, 3: a failed or interrupted coordinator is not over while a sub-agent it named works: the sub-agent is read, no retry, no second send', async () => {
  for (const how of ['failed with a report that names A', 'interrupted with no report']) {
    const { f, s, a, look } = await start();
    try {
      s.delegate('A');
      s.progress(150);
      if (how.startsWith('failed')) {
        s.report({ subagents: ['A'] });
        s.end('failed');
      } else s.end('interrupted');
      await look();
      await look();
      assert.notEqual(f.d.task('T1').quiescent, true, how);
      assert.equal(f.d.get('attempt', a.id).state, 'running', how);
      assert.ok(
        s.w.calls.some(c => c[1] === 'show' && c[2] === 'A'),
        `${how}: the sub-agent session was read`
      );
      assert.throws(() => f.d.retry('T1'), /cannot retry/, how);
      await assert.rejects(f.d.dispatch('T1', null, s.adapter), /another run pending|cannot replace/, how);
      // A finishes: now the failure is over, and retry is offered (no stop that the owner did not need).
      s.finish('A');
      await look();
      assert.deepEqual([f.d.task('T1').state, f.d.task('T1').quiescent], ['blocked_external', true], how);
      f.d.retry('T1');
      assert.equal(f.d.task('T1').state, 'ready', how);
    } finally {
      f.cleanup();
    }
  }
});

test("review 5, 4: resolve asks the same gate: refused while a sub-agent works; the owner's word where T3 did not show it", async () => {
  for (const as of ['finished', 'stopped'] as const) {
    const { f, s, a } = await start();
    try {
      s.delegate('A');
      s.progress(150);
      s.report({ subagents: ['A'] });
      s.end();
      await assert.rejects(f.d.resolveAttempt(a.id, as, 'the coordinator is done', s.adapter), /still active/, as);
      assert.equal(f.d.get('attempt', a.id).state, 'running', as);
      await assert.rejects(f.d.dispatch('T1', null, s.adapter), SENT, as);
      s.finish('A');
      const r = await f.d.resolveAttempt(a.id, as, 'all done now', s.adapter);
      assert.deepEqual(
        [r.resolution.verified, r.resolution.basis],
        [true, 'platform'],
        `${as}: proven, the whole history read and A read finished`
      );
    } finally {
      f.cleanup();
    }
  }
  // A delegating run that the record never found in its session: what it may have started is not known; the owner's decision, said so.
  {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      f.d.setTeam({ subagents: { text: 'helpers' } }, 'وكلاء');
      f.adapter.uncertain = true;
      await f.d.dispatch('T1', null, f.adapter);
      const a = f.d.all('attempt').at(-1);
      f.adapter.reconcile = async () => null;
      const r = await f.d.resolveAttempt(a.id, 'stopped', 'I read the session: nothing ran', f.adapter);
      assert.deepEqual([r.resolution.verified, r.resolution.basis], [false, 'owner']);
      assert.match(r.resolution.unreadSubagents.join(' '), /run was not found in its session/);
    } finally {
      f.cleanup();
    }
  }
  // Not proven (A cannot be read): the owner may still decide, and it is recorded as theirs, with what was missing.
  const { f, s, a } = await start();
  try {
    s.delegate('A');
    s.report({ subagents: ['A'] });
    s.end();
    s.w.down = /^thread show A /;
    const r = await f.d.resolveAttempt(a.id, 'finished', 'I looked in T3: A is done', s.adapter);
    assert.deepEqual([r.resolution.verified, r.resolution.basis], [false, 'owner']);
    assert.match(r.resolution.unreadSubagents.join(' '), /A could not be read/);
  } finally {
    f.cleanup();
  }
});

/** A manager folder on the scripted CLI, adopted, with sub-agents chosen and a two-task plan approved. */
function managed() {
  const l = lab();
  assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
  assert.equal(
    l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
    0
  );
  assert.equal(l.director('team', '--subagents', 'one helper', '--owner-said', 'وكيل واحد').status, 0);
  mkdirSync(join(l.mgr, 'plans'), { recursive: true });
  const file = join(l.mgr, 'plans', 'p.json');
  writeFileSync(
    file,
    JSON.stringify({
      title: 'two',
      readiness: { summary: 'nothing needed', items: [] },
      allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
      tasks: [
        { id: 'T1', goal: 'g', criteria: ['c'], checks: [] },
        { id: 'T2', goal: 'h', dependsOn: ['T1'], criteria: ['c'], checks: [] }
      ]
    })
  );
  assert.equal(
    l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
    0
  );
  const state = join(l.mgr, 'instance', 'state.sqlite'),
    read = <T>(fn: (d: Director) => T): T => {
      const d = new Director(state, { readOnly: true });
      try {
        return fn(d);
      } finally {
        d.close();
      }
    };
  return { l, state, read };
}

test("review 5, 4, command line: resolve prints what the record says, also when it is the owner's decision without --unverified", () => {
  const { l, state, read } = managed();
  try {
    assert.equal(l.director('dispatch', '--task', 'T1').status, 0);
    // The coordinator's report names a sub-agent session that T3 cannot show, and the task stood stopped on it (as v0.6.5 left it).
    l.write(w => {
      const m = w.messages.W.at(-1),
        r = JSON.parse(m.text.slice(m.text.indexOf('{')));
      m.text = 'Finished.\n' + JSON.stringify({ ...r, subagents: ['mcp:ghost'] });
    });
    const d = new Director(state);
    try {
      const t = d.currentTasks()[0],
        at = d.all('attempt').at(-1);
      d.put('task', `${t.planHash}:${t.id}`, {
        ...t,
        state: 'blocked_external',
        reason: 'subagents_unknown',
        quiescent: false,
        detail: ['sub-agent session mcp:ghost could not be read'],
        waitingOn: at.id
      });
    } finally {
      d.close();
    }
    const r = l.director('resolve', '--task', 'T1', '--as', 'finished', '--reason', 'I looked in T3: it is done');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      read(d => d.all('attempt').at(-1).resolution.basis),
      'owner'
    );
    assert.match(r.stdout, /YOUR DECISION, not verified by T3/);
    assert.doesNotMatch(r.stdout, /\(verified by T3\)/);
  } finally {
    l.cleanup();
  }
});

test('review 5, 5, command line: the owner is sent to the sub-agent session that asks, and one T3 only listed is kept with the run like a named one', () => {
  const { l, read } = managed();
  try {
    assert.equal(l.faulty({ FAKE_T3_DELEGATING: '1' }, 'dispatch', '--task', 'T1').status, 0);
    l.write(w => {
      w.threads['mcp:kid'].itemCount = 60;
    });
    const alerts = () =>
      read(d => d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length);
    const asked = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(asked.needsOwner.reason, 'input_required');
    assert.match(asked.next, /in session mcp:kid/);
    assert.doesNotMatch(asked.next, /the agent in session W /);
    assert.deepEqual(
      read(d => d.all('attempt').at(-1).kids),
      ['mcp:kid'],
      "seen only in T3's list of sessions, and kept with the attempt"
    );
    assert.equal(alerts(), 1);
    // Answered, and the same sub-agent asks again before the record looks: its own item count moved.
    l.write(w => {
      w.threads['mcp:kid'].itemCount = 63;
    });
    l.director('collect', '--task', 'T1');
    assert.equal(alerts(), 2);
    // The coordinator ends its turn with an empty list while that question is still open: nothing is taken, nothing else is sent.
    const c = promptContract(l.read().messages.W[0].text);
    l.write(w => {
      Object.assign(w.threads.W, { status: 'completed', activeRunId: null, blockedOnThreadWait: false });
      w.messages.W.push({
        role: 'assistant',
        runId: 'run:thread:W:ordinal:1',
        text: JSON.stringify({
          taskId: c.taskId,
          attemptId: c.attemptId,
          status: 'reported_done',
          summary: 'done',
          subagents: []
        })
      });
    });
    const held = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(held.needsOwner?.reason, 'input_required');
    assert.equal(
      read(d => d.task('T1').state),
      'blocked_external'
    );
    assert.notEqual(l.director('dispatch', '--task', 'T2').status, 0);
  } finally {
    l.cleanup();
  }
});

test('review 5, additional cases: each sub-agent is read at the decision, background work is work, and a read that does not show the sub-agent proves nothing', async () => {
  // (a) The same process read B finished a moment ago; B is working again: the decision reads it now.
  {
    const { f, s, a, look } = await start();
    try {
      s.delegate('B', false);
      s.report({ subagents: ['B'] });
      s.end();
      await s.adapter.observe('worker', a.runId, ['B']);
      Object.assign(s.w.threads.B, { status: 'running', activeRunId: 'run:thread:B:ordinal:2' });
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      assert.equal(f.d.all('evidence').length, 0);
    } finally {
      f.cleanup();
    }
  }
  // (a') T3 already shows a new run active for B while its status still says it completed: at work.
  {
    const { f, s, look } = await start();
    try {
      s.delegate('B', false, { activeRunId: 'run:thread:B:ordinal:2' });
      s.report({ subagents: ['B'] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      s.w.threads.B.activeRunId = null;
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
    } finally {
      f.cleanup();
    }
  }
  // (b) B's turn is over but T3 shows background work still pending for it.
  {
    const { f, s, look } = await start();
    try {
      s.delegate('B', false, { pendingBackgroundTasks: [{ id: 'bg-1' }] });
      s.report({ subagents: ['B'] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      s.w.threads.B.pendingBackgroundTasks = [];
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
    } finally {
      f.cleanup();
    }
  }
  // (c) A read that "succeeds" without the thread, or shows it with no parent: not read. After the stall threshold the owner is asked.
  for (const [how, set, says] of [
    [
      'thread: null',
      (s: any) => {
        s.w.shown.B = { thread: null, error: { message: 'not found' } };
      },
      /B was not shown by T3/
    ],
    [
      'no parentThreadId',
      (s: any) => {
        delete s.w.threads.B.parentThreadId;
      },
      /B is not shown by T3 as a sub-agent of this coordinator/
    ],
    [
      'another thread came back',
      (s: any) => {
        s.w.shown.B = { thread: { ...s.w.threads.B, threadId: 'X' }, messages: [] };
      },
      /B was not shown by T3 \(another thread came back\)/
    ],
    [
      'shown in another project',
      (s: any) => {
        s.w.threads.B.projectId = 'q';
      },
      /B is shown by T3 in another project/
    ],
    [
      'a status not known as finished',
      (s: any) => {
        s.w.threads.B.status = 'hibernating';
      },
      /B is in a status the record does not know as finished \(hibernating\)/
    ]
  ] as const) {
    const { f, s, look, later } = await start();
    try {
      s.delegate('B', false);
      set(s);
      s.report({ subagents: ['B'] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running', how);
      later();
      await look();
      assert.equal(f.d.task('T1').reason, 'subagents_unknown', how);
      assert.match(f.d.task('T1').detail.join(' '), says);
    } finally {
      f.cleanup();
    }
  }
  // (e) T3 shows background work pending on the coordinator itself: working, whatever the record knows. (f) T3 does not say at all
  // (no `pendingBackgroundTasks`): not proven; after the stall threshold the owner is asked, never a silent wait and never "finished".
  {
    const { f, s, look, later } = await start();
    try {
      s.report({ subagents: [] });
      s.end();
      s.w.threads.worker.pendingBackgroundTasks = [{ id: 'bg' }];
      await look();
      later();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      delete s.w.threads.worker.pendingBackgroundTasks;
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      later();
      await look();
      assert.equal(f.d.task('T1').reason, 'subagents_unknown');
      assert.match(f.d.task('T1').detail.join(' '), /did not say whether the coordinator session has background work/);
    } finally {
      f.cleanup();
    }
  }
  // (d) The real shape of a finished sub-agent (tests/fixtures/t3-0.1.13/08), with its parent: no false stop.
  {
    const { f, s, look } = await start();
    try {
      s.w.threads.B = { ...CHILD, threadId: 'B', projectId: 'p', parentThreadId: 'worker' };
      s.say('DELEGATED-THREAD: B');
      s.report({ subagents: ['B'] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
    } finally {
      f.cleanup();
    }
  }
});

test('the ordinary run stays silent: a sub-agent seen early, finished, and listed: taken at the first look after, no long read, no question; no team, no extra read', async () => {
  {
    const { f, s, a, look } = await start();
    try {
      s.delegate('A');
      await look();
      assert.deepEqual(
        f.d.get('attempt', a.id).kids,
        ['A'],
        'the relay reads the line while the coordinator still runs'
      );
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running', "the gap after the coordinator's turn, A at work");
      s.finish('A');
      s.wake();
      s.report({ subagents: ['A'] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
      assert.equal(s.reads('worker', 1000) + s.reads('worker', 400), 0, 'no long read');
      assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'needs_owner').length, 0, 'no question');
      assert.equal(f.d.get('attempt', a.id).writers.state, 'quiet', 'proven, so the next send does not read it again');
      const readsOfA = () => s.w.calls.filter(c => c[1] === 'show' && c[2] === 'A').length,
        before = readsOfA();
      await f.d.dispatchReview('T1', 'review', s.adapter);
      const c = promptContract(s.w.messages.review.at(-1).text);
      s.w.messages.review.push({
        role: 'assistant',
        runId: s.w.threads.review.latestRunId,
        text: JSON.stringify({
          taskId: 'T1',
          attemptId: c.attemptId,
          status: 'pass',
          sourceHash: c.sourceHash,
          criteria: { AC1: true },
          findings: []
        })
      });
      Object.assign(s.w.threads.review, { status: 'completed', activeRunId: null });
      await look();
      assert.equal(f.d.task('T1').state, 'verified_done');
      await f.d.dispatch('T2', null, s.adapter);
      assert.equal(readsOfA(), before, 'the review and the next task cost no read of A');
    } finally {
      f.cleanup();
    }
  }
  // No team: never asked about sub-agents, and no long read even for a run longer than one ordinary read.
  for (const n of [0, 150]) {
    const { f, s, look } = await start(2, false);
    try {
      s.progress(n);
      s.report({});
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done', `${n} messages`);
      assert.ok(!s.w.calls.some(c => c[1] === 'show' && !['worker', 'review'].includes(c[2])), 'no sub-agent read');
      assert.equal(s.reads('worker', 1000) + s.reads('worker', 400), 0);
    } finally {
      f.cleanup();
    }
  }
});

test('upgrade from 0.5.1, the version the owner runs: records 0.5.1 itself wrote are opened by this version and behave', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-from-051-'))),
    project = join(dir, 'project'),
    manager = join(dir, 'manager');
  mkdirSync(project);
  mkdirSync(manager);
  try {
    // The engine of 0.5.1, unedited (tests/fixtures/director-0.5.1), writes three records in its own process.
    const engine = join(root, 'tests', 'fixtures', 'director-0.5.1', 'director.ts');
    const code = `import { Director } from ${JSON.stringify(engine)};
const [dir, project, manager] = ${JSON.stringify([dir, project, manager])};
const plan = (ids) => ({ title: 'made by 0.5.1', maxRuns: 10, maxRepairs: 2, allowedModels: ['approved-model', 'approved-review'], tasks: ids.map((id, i) => ({ id, goal: 'g', dependsOn: i ? [ids[i - 1]] : [], criteria: ['AC1'], checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }] })) });
async function make(name, script) {
  const d = new Director(dir + '/' + name + '.sqlite'), obs = new Map(), sends = []; let n = 0;
  const ad = { async inspect(id) { return { threadId: id, projectId: id === 'manager' ? 'm' : 'p', environmentId: 'env', workspace: id === 'manager' ? manager : project, status: 'completed', model: id === 'review' ? 'approved-review' : 'approved-model', archived: false, hasLiveChildren: false }; },
    async send(threadId, prompt) { const runId = 'run:thread:' + threadId + ':ordinal:' + (++n); sends.push({ threadId, prompt, runId }); obs.set(runId, { runId, status: 'running', hasLiveChildren: false }); return { runId, threadId }; },
    async observe(_t, runId) { return obs.get(runId) ?? { runId, status: 'unknown', hasLiveChildren: null }; }, async reconcile() { return null; } };
  d.bind({ environmentId: 'env', projectId: 'p', root: project, manager: { threadId: 'manager', projectId: 'm', workspace: manager }, sessions: [{ threadId: 'worker', projectId: 'p', workspace: project, role: 'executor', model: 'approved-model' }, { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer', model: 'approved-review' }] });
  d.setHome(dir); d.setTeam({ subagents: { text: 'helpers chosen on 0.5.1' } }, 'كما اخترته على 0.5.1');
  try { await script(d, ad, obs, sends); } finally { d.close(); }
}
const contract = (s) => JSON.parse(s.prompt.split('\\n')[2]);
// A: a finished plan with a team.
await make('finished', async (d, ad, obs, sends) => { d.approve(d.setPlan(plan(['T1']))); await d.dispatch('T1', null, ad); let c = contract(sends.at(-1));
  obs.set(sends.at(-1).runId, { runId: sends.at(-1).runId, status: 'completed', hasLiveChildren: false, result: { taskId: 'T1', attemptId: c.attemptId, status: 'reported_done', summary: 'done' } }); await d.tick(ad, { collect: true, notify: 'none' });
  await d.dispatchReview('T1', 'review', ad); c = contract(sends.at(-1));
  obs.set(sends.at(-1).runId, { runId: sends.at(-1).runId, status: 'completed', hasLiveChildren: false, result: { taskId: 'T1', attemptId: c.attemptId, status: 'pass', sourceHash: c.sourceHash, criteria: { AC1: true }, findings: [] } });
  await d.tick(ad, { collect: true, notify: 'none' }); if (d.task('T1').state !== 'verified_done') throw new Error('0.5.1 did not finish: ' + d.task('T1').state); });
// B: a delegating run in flight. C: a run whose sub-agent is asking the owner.
await make('inflight', async (d, ad) => { d.approve(d.setPlan(plan(['T1', 'T2']))); await d.dispatch('T1', null, ad); });
await make('asking', async (d, ad, obs, sends) => { d.approve(d.setPlan(plan(['T1', 'T2']))); await d.dispatch('T1', null, ad);
  obs.set(sends.at(-1).runId, { runId: sends.at(-1).runId, status: 'waiting', hasLiveChildren: true, reason: 'input_required', detail: ['sub-agent session mcp:kid (helper mcp:kid) is waiting for the owner'] });
  await d.tick(ad, { notify: 'none' }); if (d.task('T1').reason !== 'input_required') throw new Error('0.5.1 did not record the question'); });
console.log('written');`;
    const made = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', code],
      { encoding: 'utf8' }
    );
    assert.equal(made.status, 0, made.stderr);
    assert.match(made.stdout, /written/);
    // A: the team is shown, and a task added to the finished plan goes out with it.
    let d = new Director(join(dir, 'finished.sqlite'));
    try {
      assert.equal(d.team().subagents?.text, 'helpers chosen on 0.5.1');
      d.approve(
        d.prepareAmendment({
          tasks: [{ id: 'T2', goal: 'one more', dependsOn: ['T1'], criteria: ['AC1'], checks: [] }]
        }),
        { via: 'chat', said: 'أضفها' }
      );
      const ad = new RemoteBoundary(project, manager);
      await d.dispatch('T2', null, ad);
      assert.equal(promptContract(ad.sends.at(-1).prompt).team.how, 'helpers chosen on 0.5.1');
    } finally {
      d.close();
    }
    // B: the run in flight has no `lists` and no `kids` (0.5.1 had neither). Its thread is short and names nobody: taken at the first look.
    d = new Director(join(dir, 'inflight.sqlite'));
    try {
      const a = d.all('attempt').at(-1);
      assert.equal(a.lists, undefined);
      assert.equal(a.kids, undefined);
      assert.ok(a.team);
      const s = t3(d);
      s.w.messages.worker.push({ role: 'user', runId: a.runId, text: a.prompt });
      Object.assign(s.w.threads.worker, { latestRunId: a.runId, runCount: 1, itemCount: 1 });
      s.report({});
      s.end();
      await d.tick(s.adapter, { collect: true, notify: 'none' });
      assert.equal(d.task('T1').state, 'reported_done');
      assert.equal(d.all('inbox').filter((e: any) => e.type === 'needs_owner').length, 0);
    } finally {
      d.close();
    }
    // C: the question 0.5.1 recorded is not alerted twice at the first look; answered and finished, the report is taken.
    d = new Director(join(dir, 'asking.sqlite'));
    try {
      const a = d.all('attempt').at(-1),
        alerts = () =>
          d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length;
      assert.equal(alerts(), 1);
      const s = t3(d);
      s.w.messages.worker.push({ role: 'user', runId: a.runId, text: a.prompt });
      Object.assign(s.w.threads.worker, {
        latestRunId: a.runId,
        activeRunId: a.runId,
        status: 'running',
        runCount: 1,
        itemCount: 1
      });
      s.delegate('mcp:kid', true, { pendingRequestCount: 1 });
      await d.tick(s.adapter, { collect: true, notify: 'none' });
      assert.equal(alerts(), 1, 'the same question, not a new one');
      assert.equal(d.task('T1').reason, 'input_required');
      Object.assign(s.w.threads['mcp:kid'], { pendingRequestCount: 0 });
      s.finish('mcp:kid');
      s.report({});
      s.end();
      await d.tick(s.adapter, { collect: true, notify: 'none' });
      assert.equal(d.task('T1').state, 'reported_done');
      assert.equal(alerts(), 1);
    } finally {
      d.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("texts: the manager is told what the gate does, what its stop means, where to look, and what the owner's exits are", () => {
  const agents = readFileSync(join(root, 'templates', 'manager', 'AGENTS.md'), 'utf8'),
    docs = readFileSync(join(root, 'templates', 'manager', 'tool-docs.md'), 'utf8'),
    // v0.17.0: the table of exits moved, unchanged, from src/cli.ts to src/tell.ts (the interface reads it too).
    cli = readFileSync(join(root, 'src', 'cli.ts'), 'utf8') + readFileSync(join(root, 'src', 'tell.ts'), 'utf8');
  const stops = readFileSync(join(root, 'templates', 'manager', 'guides', 'stops.md'), 'utf8'); // v0.13.0: the method's new home
  assert.match(stops, /Before a run is taken as over, the record proves that nobody is still writing for it/);
  assert.match(stops, /that needs the whole history of the run read, not only the latest messages/);
  assert.match(stops, /`subagents_unknown` means the record could not prove that/);
  assert.match(
    stops,
    /recorded as the owner's decision, not as T3's proof, and it is refused while T3 shows a sub-agent at work/
  );
  assert.match(stops, /\(`askingIn`, and the `next` line, name it\)/);
  assert.match(
    agents,
    /the record refuses it too \(`retry`, `dispatch` and `resolve` while a sub-agent it knows is at work\)/
  );
  assert.match(docs, /## Is anyone still writing\? One gate \(v0\.7\.0\)/);
  assert.match(docs, /read again at the next look, never counted as made/);
  assert.match(docs, /A run sent with no sub-agents is not asked about any and costs no extra read/);
  assert.match(
    docs,
    /Not tried on live T3: T3 0\.1\.13 has no field on the coordinator that says its delegated work has finished/
  );
  // v0.13.4 (formatting, docs/DESIGN-0.13.4.md): the formatter puts the text on the line after its key.
  assert.match(cli, /subagents_unknown:\s*'لم يستطع السجل أن يثبت أن أحدًا لم يعد يكتب في المشروع لهذه المهمة/);
  assert.match(cli, /يُسجَّل ذلك قرارك أنت لا تحققًا من T3، ويُرفض ما دام T3 يُظهر أحدًا يعمل/);
});

test("every send asks the gate: a run the owner settled without T3's proof is looked at again, and what T3 shows at work keeps the next writer out", async () => {
  // (a) The owner said "stopped" while A could not be read. A is readable now and working: the same task is not sent again until A has finished.
  {
    const { f, s, a } = await start();
    try {
      s.delegate('A');
      s.report({ subagents: ['A'] });
      s.end();
      s.w.down = /^thread show A /;
      const r = await f.d.resolveAttempt(a.id, 'stopped', 'I looked: nothing runs', s.adapter);
      assert.equal(r.resolution.basis, 'owner');
      assert.equal(f.d.task('T1').state, 'ready');
      s.w.down = null;
      await assert.rejects(f.d.dispatch('T1', null, s.adapter), /still at work/);
      assert.equal(s.w.messages.worker.filter(m => m.role === 'user').length, 1, 'nothing was sent');
      s.finish('A');
      await f.d.dispatch('T1', null, s.adapter);
      assert.equal(s.w.messages.worker.filter(m => m.role === 'user').length, 2);
    } finally {
      f.cleanup();
    }
  }
  // (b) The owner said "finished" without reading T3 (--unverified) while the coordinator was still running: the review does not go out to
  // read files that are still being written. From v0.8.0 the machine checks wait too: their evidence would be about files mid-write.
  {
    const { f, s, a, look } = await start();
    try {
      await f.d.resolveAttempt(a.id, 'finished', 'T3 would not open; I trust it', s.adapter, { unverified: true });
      await look();
      assert.equal(f.d.task('T1').checkEvidence, null);
      assert.match(f.d.task('T1').detail.join(' '), /still at work: .*The checks were not run/);
      await assert.rejects(f.d.dispatchReview('T1', 'review', s.adapter), /independent checks required/);
      assert.equal(s.w.messages.review.length, 0);
      s.report({ subagents: [] });
      s.end();
      await look();
      assert.ok(f.d.task('T1').checkEvidence);
      assert.equal(f.d.task('T1').detail, null);
      await f.d.dispatchReview('T1', 'review', s.adapter);
      assert.equal(s.w.messages.review.length, 1);
    } finally {
      f.cleanup();
    }
  }
});
