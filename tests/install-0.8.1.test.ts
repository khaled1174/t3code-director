// v0.8.2: found by the property test while 0.8.1 was being installed on the owner's Mac (5 December 2026, seed -2116518306, path
// 15:3:1:3:1:2:3:3:5:5:5:5:5:5; the install stopped at its test step and changed nothing). The sequence: a sub-agent works and T3 cannot
// show it; the owner settles the run; T3 shows it again, at work, and the next send is refused; then T3 stops answering reads, and the
// send went out although the sub-agent was still writing. "T3 did not answer" was treated like "a writer T3 cannot show", which is the
// only case the owner's word covers. Tests 1, 2 and 4 below fail on untouched 0.8.1 for that reason
// (docs/evidence/review-fixes/install-0.8.1-red.log) and pass now; test 3 passed before and guards what must stay.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Director } from '../src/director.ts';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, promptContract } from './helpers.ts';

/** A scripted T3 behind the real connector: the coordinator session `worker`, the reviewer, sub-agent sessions. `down`: commands T3 does not answer. */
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
    down: null as RegExp | null
  };
  const call = async (args: string[], input?: string) => {
    if (w.down?.test(args.join(' '))) throw new Error('T3 CLI exit 1: connection reset');
    if (args[1] === 'list') {
      if (args[3] !== b.root) throw new Error('No T3 Code project matches');
      return [
        { threadId: 'worker', projectId: 'p' },
        { threadId: 'review', projectId: 'p' }
      ];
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
        n = Number(args[args.indexOf('--messages') + 1]),
        t = w.threads[id];
      if (!t) throw new Error('T3 CLI exit 1: thread not found');
      return { thread: { ...t }, messages: n ? (w.messages[id] ?? []).slice(-n) : [], error: null };
    }
    throw new Error('unknown command');
  };
  const say = (text: string) => {
    w.messages.worker.push({ role: 'assistant', runId: w.threads.worker.latestRunId, text });
    w.threads.worker.itemCount++;
  };
  const contract = () =>
    promptContract(
      w.messages.worker.filter(m => m.role === 'user' && String(m.text).startsWith('[DIRECTOR:')).at(-1).text
    );
  return {
    w,
    adapter: new CliAdapter(d, { call }),
    delegate(id: string) {
      w.threads[id] = {
        ...base(id, 'claude-sonnet-5-5'),
        parentThreadId: 'worker',
        relationshipToParent: 'subagent',
        title: `helper ${id}`,
        itemCount: 3,
        status: 'running',
        activeRunId: `run:thread:${id}:ordinal:1`
      };
      say(`Delegated.\nDELEGATED-THREAD: ${id}`);
    },
    report(fields: any) {
      const c = contract();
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
    end() {
      Object.assign(w.threads.worker, { status: 'completed', activeRunId: null });
    },
    finish(id: string) {
      Object.assign(w.threads[id], { status: 'completed', activeRunId: null });
    },
    work(id: string) {
      Object.assign(w.threads[id], { status: 'running', activeRunId: `run:thread:${id}:ordinal:2` });
    },
    sent: (id: string) =>
      w.messages[id].filter((m: any) => m.role === 'user' && String(m.text).startsWith('[DIRECTOR:')).length
  };
}
async function start() {
  const f = fixture();
  f.d.approve(f.d.setPlan(plan(2)));
  f.d.setTeam({ subagents: { text: 'one helper at a time' } }, 'وكيل واحد');
  const s = t3(f.d);
  await f.d.dispatch('T1', 'worker', s.adapter);
  const a = f.d.all('attempt').at(-1);
  let clock = Date.now();
  f.d.now = () => clock;
  const look = () => {
    (s.adapter as any).kidCheck.clear();
    (s.adapter as any).childCheck.clear();
    return f.d.tick(s.adapter, { collect: true, notify: 'none' });
  };
  return {
    f,
    s,
    a,
    look,
    later: () => {
      clock += f.d.stallMs + 1;
    }
  };
}
/** The owner settles a run whose sub-agent A T3 cannot show: recorded as the owner's word, with what was missing. */
async function settledPastHidden() {
  const x = await start(),
    { f, s, a, look, later } = x;
  s.delegate('A');
  s.report({ subagents: ['A'] });
  s.end();
  s.w.down = /^thread show A /;
  await look();
  later();
  await look();
  assert.equal(f.d.task('T1').reason, 'subagents_unknown');
  const r = await f.d.resolveAttempt(a.id, 'finished', 'I looked in T3: it is done', s.adapter);
  assert.equal(r.resolution.basis, 'owner');
  assert.ok(r.resolution.unreadSubagents.length);
  return x;
}
const NO_ANSWER = /^thread show (worker|A) /; // T3 does not answer for the earlier run's sessions; the reviewer's session reads fine

test('the sequence found at the install: a writer seen at work is not forgotten when T3 stops answering; nothing is sent until T3 answers and it has finished', async () => {
  const { f, s, a, look } = await settledPastHidden();
  try {
    await look();
    assert.ok(f.d.task('T1').checkEvidence, "A cannot be shown: the owner's word lets the checks run");
    // T3 shows A again, and it is at work: refused, as in 0.8.0.
    s.w.down = null;
    s.work('A');
    await assert.rejects(
      f.d.dispatchReview('T1', 'review', s.adapter),
      /a writer of T1's earlier run .* is still at work/
    );
    assert.equal(s.sent('review'), 0);
    // T3 stops answering for that run. Nothing is known now, and the last thing seen was a writer at work.
    s.w.down = NO_ANSWER;
    await assert.rejects(f.d.dispatchReview('T1', 'review', s.adapter), (e: any) => {
      assert.match(
        e.message,
        new RegExp(
          `a writer of T1's earlier run \\(attempt ${a.id}\\) could not be looked at: T3 did not answer for session worker\\. Nothing was sent; give the command again when T3 answers`
        )
      );
      assert.match(
        e.message,
        new RegExp(
          `that is the owner's to say: \\./director resolve --attempt ${a.id} --as stopped --unverified --reason`
        )
      );
      return true;
    });
    assert.equal(s.sent('review'), 0, 'no review reads files a sub-agent is still writing');
    // T3 answers again; A still works: refused for that reason. A finishes: the send goes, and the run is not read again.
    s.w.down = null;
    await assert.rejects(f.d.dispatchReview('T1', 'review', s.adapter), /still at work/);
    assert.equal(s.sent('review'), 0);
    s.finish('A');
    await f.d.dispatchReview('T1', 'review', s.adapter);
    assert.equal(s.sent('review'), 1);
    assert.ok(['quiet', 'finished'].includes(f.d.get('attempt', a.id).writers.state));
  } finally {
    f.cleanup();
  }
});

test('the machine checks wait too while T3 does not answer for an earlier run that was never proven finished, and say why', async () => {
  const { f, s, a, look } = await settledPastHidden();
  try {
    s.w.down = NO_ANSWER;
    await look();
    assert.equal(f.d.task('T1').checkEvidence, null, 'the checks did not run on files that may still be written');
    assert.match(
      f.d.task('T1').detail.join(' '),
      /could not be looked at: T3 did not answer for session worker\. The checks were not run/
    );
    assert.equal(f.d.task('T1').state, 'reported_done', 'a wait, not a stop: no owner question');
    assert.equal(
      f.d
        .all('inbox')
        .filter((e: any) => e.type === 'needs_owner' && e.taskId === 'T1' && e.reason !== 'subagents_unknown').length,
      0
    );
    s.w.down = /^thread show A /;
    await look();
    assert.ok(
      f.d.task('T1').checkEvidence,
      'T3 answers again and A is only not shown, as when the owner settled: the checks run by themselves'
    );
    assert.equal(a.id, f.d.task('T1').executionId);
  } finally {
    f.cleanup();
  }
});

test('what the owner already said is not asked again: a run settled with --unverified because its session cannot be read does not hold the work while it stays unreadable', async () => {
  const { f, s, a, look } = await start();
  try {
    s.report({});
    s.end();
    s.w.down = /^thread show worker /;
    const r = await f.d.resolveAttempt(
      a.id,
      'finished',
      'the session was deleted in T3; the work is on disk',
      s.adapter,
      { unverified: true }
    );
    assert.equal(r.resolution.verified, false);
    assert.ok(!('unreadSubagents' in r.resolution));
    await look();
    assert.ok(f.d.task('T1').checkEvidence, 'the checks run');
    await f.d.dispatchReview('T1', 'review', s.adapter);
    assert.equal(s.sent('review'), 1, 'and the review goes out');
  } finally {
    f.cleanup();
  }
});

test("a session that is gone for good has an exit, and it is the owner's: said once, recorded as their word, and a writer T3 shows at work still holds the work", async () => {
  const { f, s, a, look } = await settledPastHidden();
  try {
    await look();
    assert.ok(f.d.task('T1').checkEvidence);
    // Not while T3 answers for the session: there is nothing to settle, and nothing is recorded.
    await assert.rejects(
      f.d.resolveAttempt(a.id, 'stopped', 'gone', s.adapter, { unverified: true }),
      /T3 answers for this run's session now; there is nothing to settle/
    );
    await assert.rejects(
      f.d.resolveAttempt(a.id, 'stopped', 'gone', s.adapter),
      /attempt already settled/,
      'without --unverified a settled run stays settled'
    );
    s.w.down = NO_ANSWER;
    await assert.rejects(f.d.dispatchReview('T1', 'review', s.adapter), /could not be looked at/);
    assert.equal(s.sent('review'), 0);
    const was = f.d.get('attempt', a.id),
      before = JSON.stringify({ t: f.d.task('T1'), outcome: was.outcome, resolution: was.resolution });
    const r = await f.d.resolveAttempt(a.id, 'stopped', 'I deleted that session in T3', s.adapter, {
      unverified: true
    });
    assert.equal(r.unreadable.reason, 'I deleted that session in T3');
    assert.equal(
      JSON.stringify({ t: f.d.task('T1'), outcome: r.outcome, resolution: r.resolution }),
      before,
      "the task and the run's own outcome are what they were"
    );
    const e = f.d
      .all('event')
      .filter((e: any) => e.type === 'owner_resolution')
      .at(-1);
    assert.equal(e.basis, 'owner');
    assert.equal(e.verified, false);
    assert.equal(e.resolution, 'unreadable');
    assert.equal(e.attemptId, a.id);
    await f.d.dispatchReview('T1', 'review', s.adapter);
    assert.equal(s.sent('review'), 1, 'the work goes on while that session stays unreadable');
    // The owner's word covers "cannot be read", never "at work": readable again and working, it holds the next send.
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
    s.w.down = null;
    s.work('A');
    await assert.rejects(f.d.dispatch('T2', null, s.adapter), /a writer of T1's earlier run .* is still at work/);
    assert.equal(s.sent('worker'), 1);
    s.finish('A');
    await f.d.dispatch('T2', null, s.adapter);
    assert.equal(s.sent('worker'), 2);
  } finally {
    f.cleanup();
  }
});
