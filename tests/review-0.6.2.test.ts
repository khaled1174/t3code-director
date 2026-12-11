// v0.6.3: the seventeen cases the third external review (of v0.6.2, 4 December 2026) left open. Every test here fails on v0.6.2
// (docs/evidence/review-fixes/review-0.6.2-red.log). They are numbered as in that review.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, mkdirSync, cpSync, renameSync, readFileSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director, checkOutput, failedChecksReport } from '../src/director.ts';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const last = (f: any) => {
  const s = f.adapter.sends.filter((s: any) => s.threadId !== 'manager').at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt), threadId: s.threadId as string };
};
const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const ok = (c: any) => ({
  taskId: c.taskId,
  attemptId: c.attemptId,
  status: 'pass',
  sourceHash: c.sourceHash,
  criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
  findings: [] as any[]
});
const review = async (f: any, make: (c: any) => any, notify: any = 'none') => {
  await f.d.dispatchReview(f.d.all('attempt').at(-1).taskId, 'review', f.adapter);
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, make(last(f).contract));
  return f.d.tick(f.adapter, { collect: true, notify });
};
const failing = (n = 1) => ({
  ...plan(n),
  maxRepairs: 0,
  tasks: plan(n).tasks.map((t, i) =>
    i ? t : { ...t, checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(1)'] }] }
  )
});
const busyManager = (f: any) => {
  const inspect = f.adapter.inspect.bind(f.adapter),
    m = { busy: true, during: null as null | (() => void) };
  f.adapter.inspect = async (id: string) => {
    const r = await inspect(id);
    if (id === 'manager' && m.during) {
      const go = m.during;
      m.during = null;
      go();
    }
    return { ...r, ...(id === 'manager' && m.busy ? { status: 'running' } : {}) };
  };
  return m;
};
const worker2 = (f: any) =>
  f.d.registerSession({
    threadId: 'worker2',
    projectId: 'p',
    workspace: f.project,
    role: 'executor',
    model: 'approved-model'
  });

// ---- 1 and 9: the connector, replaying T3 0.1.13 captures 07 (coordinator) and 08 (sub-agent) ----
const cap = join(root, 'tests', 'fixtures', 't3-0.1.13'),
  load = (n: string) => JSON.parse(readFileSync(join(cap, n), 'utf8')),
  copy = (x: any) => JSON.parse(JSON.stringify(x));
const LIVE = load('07-coordinator-reported-in-wake-run.json'),
  CHILD = load('08-subagent-finished.json'),
  RUN1 = LIVE.messages[0].runId,
  KID = 'thread:delegated-task:kid-1';
function t3(f: any, opts: { named: boolean; child: () => any }) {
  const b = f.d.binding(),
    x = copy(LIVE);
  if (opts.named)
    x.messages.splice(2, 0, { role: 'assistant', runId: RUN1, text: `Delegated.\nDELEGATED-THREAD: ${KID}` });
  return new CliAdapter(f.d, {
    call: async args => {
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      const n = Number(args[args.indexOf('--messages') + 1]);
      if (args[2] !== 'worker') {
        const c = opts.child();
        return {
          ...c,
          thread: { ...c.thread, threadId: args[2], parentThreadId: 'worker', projectId: 'p' },
          messages: []
        };
      }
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
const working = () => {
    const c = copy(CHILD);
    c.thread.status = 'running';
    c.thread.activeRunId = 'run-x';
    return c;
  },
  asking = (items: number) => () => {
    const c = working();
    c.thread.pendingRequestCount = 1;
    c.thread.itemCount = items;
    return c;
  };

test('1: a sub-agent the record has seen is still waited for when the message that named it is no longer in what is read', async () => {
  const f = fixture();
  try {
    // First look: the coordinator's message names the sub-agent, which is working.
    let o = await t3(f, { named: true, child: working }).observe('worker', RUN1);
    assert.equal(o.status, 'running');
    assert.deepEqual(o.subagents, [KID], 'the record is told who was named');
    // Later: progress messages have pushed that line out of the last 100. The sub-agent is still working.
    o = await t3(f, { named: false, child: working }).observe('worker', RUN1, [KID]);
    assert.equal(o.status, 'running', 'still running: the record remembered it');
    assert.equal(o.reason, 'delegated_work');
    assert.equal(o.result, undefined);
    assert.deepEqual(o.subagents, [KID]);
    // Without the memory the same read looks like a finished run with a report (this is what happened).
    o = await t3(f, { named: false, child: working }).observe('worker', RUN1);
    assert.equal(o.status, 'completed');
    assert.ok(o.result);
  } finally {
    f.cleanup();
  }
  // The engine keeps the ids on the attempt, in SQLite, and hands them back at every look: also after the record is reopened.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(2)));
    g.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
    await g.d.dispatch('T1', null, g.adapter);
    const a = g.d.all('attempt').at(-1),
      asked: any[] = [];
    const result = { taskId: 'T1', attemptId: a.id, status: 'reported_done' };
    // The scripted platform behaves as the connector does: it only knows the sub-agent is working if it is named now or handed in as known.
    let namedNow = true;
    g.adapter.observe = async (_t: string, runId: string, known: string[] = []) => {
      asked.push(known);
      const ids = [...new Set([...known, ...(namedNow ? [KID] : [])])];
      return ids.length
        ? ({ runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ids } as any)
        : ({ runId, status: 'completed', hasLiveChildren: false, result } as any);
    };
    await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    assert.deepEqual(g.d.get('attempt', a.id).kids, [KID]);
    namedNow = false;
    const file = g.d.file;
    g.d.close();
    g.d = new Director(file);
    await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    assert.deepEqual(asked.at(-1), [KID], 'after reopening the database the id is handed to the platform read');
    assert.equal(g.d.task('T1').state, 'running');
    assert.equal(g.d.all('evidence').length, 0, 'no check ran');
    await assert.rejects(g.d.dispatch('T2', null, g.adapter), /another run pending|dependency not verified/);
  } finally {
    g.cleanup();
  }
});

test('2: naming one role for the next plan does not bring back the roles of the plan before it', async () => {
  for (const role of ['reviewer', 'coordinator'] as const) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      f.d.setTeam(
        { subagents: { text: 'FIRST plan helpers' }, coordinator: 'old coordinator', reviewer: 'old reviewer' },
        'للخطة الأولى'
      );
      f.d.abandon('closed');
      f.d.setTeam({ [role]: 'chosen for the new plan' } as any, 'للخطة الجديدة');
      assert.deepEqual(f.d.team(), { [role]: 'chosen for the new plan', tasks: {} }, role);
      assert.equal(f.d.all('event').filter((e: any) => e.type === 'team_not_carried_over').length, 1);
      f.d.approve(f.d.setPlan({ ...plan(1), title: 'the new plan' }));
      assert.deepEqual(f.d.team(), { [role]: 'chosen for the new plan', tasks: {} });
      await f.d.dispatch('T1', null, f.adapter);
      assert.equal(last(f).contract.team, undefined, 'what the executor received');
      assert.doesNotMatch(last(f).prompt, /FIRST plan helpers|delegate it to sub-agents/);
    } finally {
      f.cleanup();
    }
  }
  // Two roles named one after the other for the next plan add up; neither wipes the other.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    g.d.setTeam({ subagents: { text: 'old' } }, 'قديم');
    g.d.abandon('closed');
    g.d.setTeam({ reviewer: 'R' }, 'مراجع');
    g.d.setTeam({ subagents: { text: 'new helpers' } }, 'وكلاء');
    g.d.setPlan({ ...plan(1), title: 'new' });
    assert.deepEqual(g.d.team(), { reviewer: 'R', subagents: { text: 'new helpers' }, tasks: {} });
  } finally {
    g.cleanup();
  }
});

test('3: a session chosen while the send is being prepared is the one that gets the task, on both paths', async () => {
  for (const at of [1, 2]) {
    // the choice lands during the first session check (picking) or the second (the send's own)
    const f = fixture();
    try {
      worker2(f);
      f.d.approve(f.d.setPlan(plan(1)));
      let n = 0;
      f.adapter.afterInspect = () => {
        if (++n === at) f.d.setTeam({ task: 'T1', session: 'worker2' }, 'T1 على worker2');
      };
      await assert.rejects(
        f.d.dispatch('T1', null, f.adapter),
        /the owner chose session worker2 for T1; this send was going to worker\. Nothing was sent/,
        'manager lead, check ' + at
      );
      assert.equal(f.adapter.sends.length, 0);
      assert.equal(f.d.all('attempt').length, 0);
      assert.equal(f.d.task('T1').state, 'ready');
      f.adapter.afterInspect = undefined;
      await f.d.dispatch('T1', null, f.adapter);
      assert.equal(last(f).threadId, 'worker2');
    } finally {
      f.cleanup();
    }
    const g = fixture();
    try {
      worker2(g);
      g.d.approve(g.d.setPlan(plan(1)));
      let n = 0;
      g.adapter.afterInspect = () => {
        if (++n === at) g.d.setTeam({ task: 'T1', session: 'worker2' }, 'T1 على worker2');
      };
      await g.d.tick(g.adapter, { advance: true, notify: 'none' }).catch(() => {});
      assert.equal(
        g.adapter.sends.filter((s: any) => s.threadId === 'worker').length,
        0,
        'engine lead, check ' + at + ': not sent to the session chosen before'
      );
      g.adapter.afterInspect = undefined;
      await g.d.tick(g.adapter, { advance: true, notify: 'none' });
      assert.equal(last(g).threadId, 'worker2');
    } finally {
      g.cleanup();
    }
  }
});

test('4: tasks added while the manager session is being checked do not drop a decision that is still waiting', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(failing(2)));
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    const m = busyManager(f);
    await f.d.dispatch('T1', null, f.adapter);
    {
      const a = f.d.all('attempt').at(-1);
      f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
      await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    }
    assert.deepEqual([f.d.task('T1').state, f.d.task('T1').reason], ['awaiting_owner', 'repair_limit']);
    const stop = f.d.all('inbox').find((e: any) => e.type === 'needs_owner' && e.reason === 'repair_limit');
    assert.equal(stop.notification, 'pending');
    // The relay finds the manager idle. While T3 answers, the owner's "add T3" is applied from another connection.
    m.busy = false;
    m.during = () => {
      const h = f.d.prepareAmendment({ tasks: [{ id: 'T3', goal: 'more', criteria: ['AC1'], checks: [] }] });
      f.d.approve(h, { via: 'chat', said: 'ضيف T3' });
    };
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    assert.equal(f.d.task('T1').state, 'awaiting_owner', 'T1 still waits for the decision');
    const now = f.d.get('inbox', stop.id);
    assert.equal(now.notification, 'delivered', 'and the manager was told');
    assert.equal(now.planHash, f.d.get('plan').hash);
    assert.ok(
      f.d.owedToOwner().some((e: any) => e.id === stop.id),
      'and it is still owed to the owner'
    );
    assert.equal(f.adapter.sends.filter((s: any) => s.threadId === 'manager' && s.prompt.includes(stop.id)).length, 1);
  } finally {
    f.cleanup();
  }
});

test('5: a team stays tied to its plan through a per-task choice and a new version of the draft, and does not reach another plan', async () => {
  const f = fixture();
  try {
    f.d.setPlan(plan(2));
    f.d.setTeam({ subagents: { text: 'team of the draft' } }, 'فريق عام');
    f.d.setTeam({ task: 'T1', subagents: { text: 'only for T1' } }, 'T1');
    const h = f.d.setPlan({ ...plan(2), title: 'second draft' });
    assert.equal(f.d.team().subagents!.text, 'team of the draft');
    assert.equal(f.d.get('team', 'main').chosenFor, h, 'the record still says whose team it is');
    f.d.approve(h);
    f.d.setTeam({ task: 'T2', subagents: { text: 'only for T2' } }, 'T2');
    assert.equal(f.d.get('team', 'main').chosenFor, h, 'a per-task choice on the approved plan leaves it so');
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team.how, 'only for T1');
    await done(f);
    f.d.abandon('closed');
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'an independent plan' }));
    assert.deepEqual(f.d.team(), { tasks: {} });
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team, undefined);
  } finally {
    f.cleanup();
  }
});

test('6: "this task without sub-agents" holds whichever is said first, the task or the plan\'s team', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ task: 'T1', subagents: false }, 'T1 بنفسه');
    assert.equal(f.d.team().tasks.T1.subagents, false, 'kept although the plan has no team yet');
    f.d.setTeam({ subagents: { text: 'Codex at high effort' } }, 'الوكلاء كوديكس');
    assert.deepEqual(f.d.teamFor('T1'), {});
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team, undefined);
    assert.match(last(f).prompt, /Implement only this task/);
    assert.doesNotMatch(last(f).prompt, /delegate it to sub-agents/);
    await done(f);
    await review(f, ok);
    await f.d.dispatch('T2', null, f.adapter);
    assert.equal(last(f).contract.team.how, 'Codex at high effort');
  } finally {
    f.cleanup();
  }
});

test('7: when the owner settles a run whose sub-agent could not be read, the record says the owner decided', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    let clock = Date.now();
    f.d.now = () => clock;
    const unsure = ['sub-agent session kid-1 could not be read'];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'completed',
      hasLiveChildren: false,
      result: { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: [] },
      subagentsUnknown: unsure
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').reason, 'subagents_unknown');
    await f.d.resolveAttempt(a.id, 'finished', 'I looked: the helper is done', f.adapter);
    const r = f.d.get('attempt', a.id).resolution;
    assert.equal(r.basis, 'owner');
    assert.equal(r.verified, false);
    assert.deepEqual(r.unreadSubagents, unsure);
    const ev = f.d
      .all('event')
      .filter((e: any) => e.type === 'owner_resolution')
      .at(-1);
    assert.equal(ev.basis, 'owner');
    assert.equal(ev.verified, false);
    assert.match(ev.note, /the owner decided; T3 did not show that nobody is still writing for this run/); // v0.7.0 wording: the gate's reasons are not only unread sessions
    assert.equal(f.d.task('T1').state, 'reported_done', 'the report is taken and the review is still to come');
    // An ordinary stuck run the platform did show idle is still recorded as verified by the platform.
  } finally {
    f.cleanup();
  }
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    await g.d.dispatch('T1', null, g.adapter);
    const a = g.d.all('attempt').at(-1);
    g.adapter.observations.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false } as any);
    await g.d.resolveAttempt(a.id, 'stopped', 'it stopped', g.adapter);
    assert.equal(g.d.get('attempt', a.id).resolution.basis, 'platform');
    assert.equal(g.d.get('attempt', a.id).resolution.verified, true);
  } finally {
    g.cleanup();
  }
});

test('8: a fail that gives no reason counts no repair; a fail whose reason is plain text still does', async () => {
  for (const [name, change] of [
    [
      'no findings',
      (r: any) => {
        delete r.findings;
      }
    ],
    [
      'empty text',
      (r: any) => {
        r.findings = '';
      }
    ],
    [
      'blank text',
      (r: any) => {
        r.findings = '  \n';
      }
    ]
  ] as [string, (r: any) => void][]) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      await f.d.dispatch('T1', null, f.adapter);
      await done(f);
      await review(f, c => {
        const r: any = { ...ok(c), status: 'fail', criteria: { AC1: false } };
        change(r);
        return r;
      });
      const t = f.d.task('T1');
      assert.equal(t.state, 'reported_done', name);
      assert.equal(t.repairs, 0, name);
      assert.equal(f.d.brief('T1').ownerMayAccept, false, name);
      assert.deepEqual(
        f.d
          .all('event')
          .filter((e: any) => e.type === 'review_rejected')
          .map((e: any) => e.why),
        ['fail_without_reason'],
        name
      );
    } finally {
      f.cleanup();
    }
  }
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    await g.d.dispatch('T1', null, g.adapter);
    await done(g);
    await review(g, c => ({
      ...ok(c),
      status: 'fail',
      criteria: { AC1: false },
      findings: 'result-T1.txt holds the wrong value'
    }));
    assert.deepEqual([g.d.task('T1').state, g.d.task('T1').repairs], ['needs_fix', 1]);
    assert.match(g.d.task('T1').findings, /holds the wrong value/);
  } finally {
    g.cleanup();
  }
});

test('9: a second question from the same sub-agent is its own alert', async () => {
  const f = fixture();
  try {
    // The connector: the sub-agent's line in `detail` is the same for both questions; what moved is its item count, and that is in the mark.
    const a1 = await t3(f, { named: true, child: asking(63) }).observe('worker', RUN1),
      a2 = await t3(f, { named: true, child: asking(66) }).observe('worker', RUN1),
      a3 = await t3(f, { named: true, child: asking(66) }).observe('worker', RUN1);
    const mark = (o: any) => o.questions.find((q: any) => q.session === KID).mark;
    assert.equal(a1.status, 'waiting');
    assert.deepEqual(a1.detail, a2.detail);
    assert.equal(typeof mark(a1), 'number');
    assert.equal(mark(a2) - mark(a1), 3);
    assert.equal(mark(a3), mark(a2));
    // The engine: same detail, a mark that moved.
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل');
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    const see = (m: number) => {
      f.adapter.observations.set(a.runId, {
        runId: a.runId,
        status: 'waiting',
        hasLiveChildren: true,
        reason: 'input_required',
        detail: a1.detail,
        asking: [KID],
        questions: [{ session: KID, mark: m }]
      } as any);
      return f.d.tick(f.adapter, { notify: 'none' });
    };
    const alerts = () =>
      f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length;
    await see(mark(a1));
    await see(mark(a1));
    assert.equal(alerts(), 1);
    await see(mark(a2));
    assert.equal(alerts(), 2, 'the second question of the same sub-agent');
    await see(mark(a3));
    await see(mark(a3));
    assert.equal(alerts(), 2, 'reading the open question again adds nothing');
    assert.equal(f.d.owedToOwner().length, 2);
  } finally {
    f.cleanup();
  }
});

test('10: a question that was open when the record was upgraded gets its baseline at the first look, and the next question is seen', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    const see = (o: any) => {
      f.adapter.observations.set(a.runId, {
        runId: a.runId,
        status: 'waiting',
        hasLiveChildren: true,
        reason: 'input_required',
        asking: ['kid'],
        ...o
      } as any);
      return f.d.tick(f.adapter, { notify: 'none' });
    };
    const alerts = () =>
      f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length;
    // A sub-agent's question, recorded the way versions before 0.8.0 kept it: counted, the session named on the task, no list of what is open
    // (v0.8.0 tells questions apart per session; the coordinator's own request carries no mark, a sub-agent's carries its item count).
    await see({});
    assert.equal(alerts(), 1);
    {
      const rec = f.d.get('attempt', a.id);
      assert.equal(rec.waits, 1);
      delete rec.asked;
      f.d.put('attempt', a.id, rec);
    }
    assert.deepEqual(f.d.task('T1').askingIn, ['kid']);
    await see({ questions: [{ session: 'kid', mark: 63 }] });
    assert.equal(alerts(), 1, 'the first look after the upgrade does not repeat the alert');
    assert.deepEqual(f.d.get('attempt', a.id).asked, { kid: 63 }, 'it takes the baseline');
    await see({ questions: [{ session: 'kid', mark: 63 }] });
    assert.equal(alerts(), 1);
    await see({ questions: [{ session: 'kid', mark: 66 }] });
    assert.equal(alerts(), 2, 'and the question after it is told');
    await see({ questions: [{ session: 'kid', mark: 66 }] });
    assert.equal(alerts(), 2);
  } finally {
    f.cleanup();
  }
});

test('11: the relay comes back for a completion the owner has not been told about, even when the manager already knows', async () => {
  const l = lab();
  const relayOf = () => {
    try {
      const r = JSON.parse(readFileSync(join(l.mgr, 'instance', 'relay.json'), 'utf8'));
      process.kill(r.pid, 0);
      return r.pid as number;
    } catch {
      return null;
    }
  };
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md'),
      log = join(l.root, 'told.log'),
      tell = join(l.root, 'tell.sh');
    writeFileSync(tell, `#!/bin/sh\nprintf '%s\\n' "$DIRECTOR_NOTIFY_KIND" >> ${JSON.stringify(log)}\n`, {
      mode: 0o755
    });
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }] }
        ]
      })
    );
    writeFileSync(dir, DIRECTION.first());
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    assert.equal(l.director('notify', '--on', '--command', JSON.stringify([tell]), '--owner-said', 'نبهني').status, 0);
    // No relay runs. The manager itself collects the last result: it knows the plan is complete, the owner has not been told.
    for (const c of [
      ['dispatch', '--task', 'T1', '--direction-file', dir],
      ['collect', '--task', 'T1'],
      ['verify', '--task', 'T1'],
      ['collect', '--task', 'T1']
    ])
      assert.equal(l.director(...c).status, 0);
    const d = new Director(join(l.mgr, 'instance', 'state.sqlite'), { readOnly: true });
    try {
      assert.ok(d.currentTasks().every((t: any) => t.state === 'verified_done'));
      assert.deepEqual(
        d.owedToOwner().map((e: any) => e.type),
        ['plan_complete']
      );
      assert.ok(
        !d.all('inbox').some((e: any) => ['pending', 'unknown'].includes(e.notification)),
        'nothing is owed to the manager'
      );
    } finally {
      d.close();
    }
    assert.ok(!existsSync(log));
    assert.equal(relayOf(), null);
    assert.equal(l.live('resume').status, 0);
    for (let i = 0; i < 100 && !existsSync(log); i++) await new Promise(r => setTimeout(r, 100));
    assert.equal(
      readFileSync(log, 'utf8').trim(),
      'plan_complete',
      'resume brought the relay back and the owner was told'
    );
    for (let i = 0; i < 50 && relayOf(); i++) await new Promise(r => setTimeout(r, 100));
    assert.equal(relayOf(), null, 'and it left when nothing was owed');
  } finally {
    const p = relayOf();
    if (p)
      try {
        process.kill(p, 'SIGTERM');
      } catch {}
    l.cleanup();
  }
});

test('12: abandoning a plan withdraws the decisions that were waiting in it', async () => {
  const f = fixture();
  try {
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await new Promise(r => setTimeout(r, 5));
    f.d.approve(f.d.setPlan(failing(1)));
    busyManager(f);
    await f.d.dispatch('T1', null, f.adapter);
    {
      const a = f.d.all('attempt').at(-1);
      f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
      await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    }
    assert.equal(f.d.task('T1').reason, 'repair_limit');
    assert.ok(f.d.owedToOwner().length >= 1);
    const ids = f.d.owedToOwner().map((e: any) => e.id);
    assert.ok(
      ids.some((id: string) => f.d.get('inbox', id).notification === 'pending'),
      'the manager was busy: its notice is still waiting too'
    );
    f.d.abandon('the owner dropped the plan');
    assert.deepEqual(f.d.owedToOwner(), [], 'before any other plan is loaded');
    for (const id of ids) {
      const e = f.d.get('inbox', id);
      assert.equal(e.ownerNotified, 'withdrawn');
      assert.ok(!['pending', 'unknown'].includes(e.notification), id + ' is ' + e.notification);
    }
    assert.ok(ids.some((id: string) => f.d.get('inbox', id).notification === 'superseded'));
  } finally {
    f.cleanup();
  }
});

test('13: after an upgrade, adding tasks to a finished plan leaves the owner one completion to hear about, not two', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await new Promise(r => setTimeout(r, 5));
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await review(f, ok);
    // As an older version left it: the manager has the completion, the owner's channel has not sent it, and the notice does not say its plan.
    const old = f.d.all('inbox').find((e: any) => e.type === 'plan_complete');
    {
      const { planHash, ...legacy } = old;
      f.d.put('inbox', old.id, { ...legacy, notification: 'delivered' });
    }
    assert.equal(f.d.owedToOwner().length, 1);
    const h = f.d.prepareAmendment({
      tasks: [
        {
          id: 'T2',
          goal: 'more',
          criteria: ['AC1'],
          checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
        }
      ]
    });
    f.d.approve(h, { via: 'chat', said: 'ضيفها' });
    assert.deepEqual(f.d.owedToOwner(), [], 'the plan is open again');
    assert.equal(f.d.get('inbox', old.id).ownerNotified, 'withdrawn');
    await f.d.dispatch('T2', null, f.adapter);
    await done(f);
    await review(f, ok);
    assert.equal(f.d.task('T2').state, 'verified_done');
    assert.deepEqual(
      f.d.owedToOwner().map((e: any) => e.id),
      [`plan-complete:${h}`]
    );
  } finally {
    f.cleanup();
  }
});

const legacy = (l: any, state: string, managerDir: string) => {
  mkdirSync(dirname(state), { recursive: true });
  mkdirSync(managerDir, { recursive: true });
  const d = new Director(state);
  try {
    d.bind({
      environmentId: 'env-1',
      projectId: 'p-app',
      root: l.project,
      manager: { threadId: 'M', projectId: 'p-manager', workspace: managerDir },
      sessions: [
        { threadId: 'W', projectId: 'p-app', workspace: l.project, role: 'executor', model: 'claude-opus-5-5' },
        { threadId: 'R', projectId: 'p-app', workspace: l.project, role: 'reviewer', model: 'gpt-6.2-sol' }
      ]
    } as any);
    assert.equal(d.home(), null);
  } finally {
    d.close();
  }
};

test('14: a backup copy inside an old manager folder is not taken for the record', () => {
  const l = lab();
  try {
    const state = join(l.mgr, 'instance', 'state.sqlite');
    legacy(l, state, l.mgr);
    const backup = join(l.mgr, 'backups', '2026-12-01');
    cpSync(join(l.mgr, 'instance'), backup, { recursive: true });
    let r = l.run(bin, 'pause', '--state', join(backup, 'state.sqlite'));
    assert.equal(r.status, 1, 'writing to the backup is refused');
    assert.match(r.stderr, /has no home folder on record/);
    let d = new Director(join(backup, 'state.sqlite'), { readOnly: true });
    try {
      assert.equal(d.home(), null, 'and it was not recorded as the original');
    } finally {
      d.close();
    }
    r = l.run(bin, 'status', '--json', '--state', join(backup, 'state.sqlite'));
    assert.equal(r.status, 1);
    // The record in its own place still works, in the folder itself or in instance/.
    assert.equal(l.run(bin, 'pause', '--state', state).status, 0);
    d = new Director(state, { readOnly: true });
    try {
      assert.equal(d.home(), join(l.mgr, 'instance'));
    } finally {
      d.close();
    }
    r = l.run(bin, 'pause', '--state', join(backup, 'state.sqlite'));
    assert.equal(r.status, 1);
  } finally {
    l.cleanup();
  }
});

test('15: moving an old manually-made manager either completes, or says what it needs', () => {
  const l = lab();
  try {
    const oldMgr = join(l.root, 'old-manager'),
      newMgr = join(l.root, 'new-manager'),
      state = join(oldMgr, 'instance', 'state.sqlite');
    legacy(l, state, oldMgr);
    renameSync(oldMgr, newMgr);
    const moved = join(newMgr, 'instance', 'state.sqlite');
    let r = l.run(bin, 'rehome', '--reason', 'moved to a new disk', '--state', moved);
    assert.equal(r.status, 1, 'it does not report success with the manager folder pointing at a place that is gone');
    assert.match(r.stderr, /no longer exists/);
    assert.match(r.stderr, /--manager-dir/);
    let d = new Director(moved, { readOnly: true });
    try {
      assert.equal(d.home(), null, 'nothing was half-done');
    } finally {
      d.close();
    }
    r = l.run(bin, 'rehome', '--reason', 'moved to a new disk', '--manager-dir', newMgr, '--state', moved);
    assert.equal(r.status, 0, r.stderr);
    d = new Director(moved, { readOnly: true });
    try {
      assert.equal(d.binding().manager.workspace, newMgr);
      assert.equal(d.home(), join(newMgr, 'instance'));
    } finally {
      d.close();
    }
    l.write(w => {
      for (const id of ['M', 'M2']) w.threads[id]._path = newMgr;
    });
    r = l.run(bin, 'manager', '--thread', 'M2', '--state', moved);
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /ENOENT/);
  } finally {
    l.cleanup();
  }
});

test('16: output that fits is shown whole, and room one stream does not need goes to the other', () => {
  // 788 characters in all, well inside the 900 of the brief: the AssertionError at the start of stderr used to be cut by stderr's own share.
  const err = 'AssertionError [ERR_ASSERTION]: expected 3 to equal 4\n' + 'e'.repeat(440),
    out = 'o'.repeat(788 - err.length);
  assert.equal(out.length + err.length, 788);
  const shown = checkOutput({ stdout: out, stderr: err }, 900);
  assert.ok(shown.length <= 900);
  assert.match(shown, /AssertionError \[ERR_ASSERTION\]: expected 3 to equal 4/);
  assert.ok(shown.includes(out) && shown.includes(err), 'both whole');
  // Too long for both: a short stdout leaves its room to stderr, and the other way round.
  let s = checkOutput({ stdout: 'short out', stderr: 'E'.repeat(5000) }, 900);
  assert.ok(s.length <= 900);
  assert.ok(s.includes('short out'));
  assert.equal(s.split('stderr (end):\n')[1].length, 900 - 32 - 'short out'.length);
  s = checkOutput({ stdout: 'O'.repeat(5000), stderr: 'short err' }, 900);
  assert.ok(s.length <= 900);
  assert.ok(s.endsWith('short err'));
  assert.equal(s.split('\nstderr (end):')[0].length, 'stdout (end):\n'.length + 900 - 32 - 'short err'.length);
  s = checkOutput({ stdout: 'O'.repeat(5000), stderr: 'E'.repeat(5000) }, 900);
  assert.ok(s.length <= 900);
  assert.ok(s.split('\nstderr (end):')[0].length > 2 * s.split('stderr (end):\n')[1].length);
});

test('17: the repair prompt names every failed check, however long their output', async () => {
  const many = Array.from({ length: 5 }, (_, i) => ({
    id: 'AC' + (i + 1),
    exitCode: 1,
    stdout: 'x'.repeat(4000) + `\nREASON-${i + 1}`,
    stderr: ''
  }));
  // v0.12.2: 6000 bounds the sections; the list of every check on the first line is not counted in it (as checkResultsReport since 0.11.3).
  const r = failedChecksReport(many, 6000);
  assert.ok(r.length - r.split('\n')[0].length - 1 <= 6000);
  assert.match(
    r.split('\n')[0],
    /^Independent checks failed \(5\): \[AC1\] exit=1; \[AC2\] exit=1; \[AC3\] exit=1; \[AC4\] exit=1; \[AC5\] exit=1$/
  );
  for (let i = 1; i <= 5; i++) assert.match(r, new RegExp(`REASON-${i}(\\n|$)`), 'the reason of AC' + i);
  assert.match(
    failedChecksReport([{ id: 'AC1', exitCode: null, timedOut: true, stdout: '', stderr: 'slow' }], 6000),
    /\[AC1\] exit=null TIMEOUT\nslow$/
  );
  // Through the engine, in what the executor is sent.
  const f = fixture();
  try {
    const checks = Array.from({ length: 5 }, (_, i) => ({
      id: 'AC' + (i + 1),
      argv: [
        process.execPath,
        '-e',
        `for(let i=0;i<300;i++)console.log("line "+i+" "+"x".repeat(40));console.log("REASON-${i + 1}");process.exitCode=1`
      ]
    }));
    f.d.approve(
      f.d.setPlan({ ...plan(1), tasks: [{ id: 'T1', goal: 'g', criteria: checks.map(c => c.id), checks }] } as any)
    );
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    await f.d.dispatch('T1', null, f.adapter);
    for (let i = 1; i <= 5; i++) {
      assert.match(last(f).prompt, new RegExp(`\\[AC${i}\\] exit=1`));
      assert.match(last(f).prompt, new RegExp(`REASON-${i}`));
    }
  } finally {
    f.cleanup();
  }
});
