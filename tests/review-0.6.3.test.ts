// v0.6.4: the three cases the fourth external review (of v0.6.3, 4 December 2026) could still reproduce. Each test fails on v0.6.3
// (docs/evidence/review-fixes/review-0.6.3-red.log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, promptContract } from './helpers.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const last = (f: any) => {
  const s = f.adapter.sends.filter((s: any) => s.threadId !== 'manager').at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt), format: s.prompt as string };
};
const ok = (c: any) => ({
  taskId: c.taskId,
  attemptId: c.attemptId,
  status: 'pass',
  sourceHash: c.sourceHash,
  criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
  findings: [] as any[]
});
const cap = join(root, 'tests', 'fixtures', 't3-0.1.13'),
  load = (n: string) => JSON.parse(readFileSync(join(cap, n), 'utf8')),
  copy = (x: any) => JSON.parse(JSON.stringify(x));
const LIVE = load('07-coordinator-reported-in-wake-run.json'),
  CHILD = load('08-subagent-finished.json'),
  RUN1 = LIVE.messages[0].runId,
  KID = 'thread:delegated-task:kid-1';
const working = () => {
  const c = copy(CHILD);
  c.thread.status = 'running';
  c.thread.activeRunId = 'run-x';
  return c;
};

test('1: a sub-agent named before the record first looked is still found: from the report, or from one deeper read; and when neither says, nothing is taken for finished', async () => {
  // The engine, against a platform that behaves as the connector does: an ordinary read no longer shows the line that named the sub-agent.
  // v0.7.0: the deeper read says what it established (`history`): here it reaches back to the run's start unless a case says otherwise.
  const run = async (report: any, deepShows: boolean, history = 'complete') => {
    const f = fixture();
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1),
      calls: any[] = [];
    let kidWorking = true;
    const result = { taskId: 'T1', attemptId: a.id, status: 'reported_done', ...report };
    f.adapter.observe = async (_t: string, runId: string, known: string[] = [], opts: any = {}) => {
      calls.push({ known, deep: !!opts.deep });
      const ids = [...new Set([...known, ...(opts.deep && deepShows ? [KID] : [])])];
      if (ids.length && kidWorking)
        return { runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ids } as any;
      return {
        runId,
        status: 'completed',
        hasLiveChildren: false,
        result,
        ...(ids.length ? { subagents: ids } : {}),
        ...(opts.deep ? { history } : {})
      } as any;
    };
    return {
      f,
      a,
      calls,
      finish: () => {
        kidWorking = false;
      }
    };
  };
  // (a) The coordinator's report lists the sessions it delegated to.
  let r = await run({ subagents: [KID] }, false);
  try {
    assert.match(last(r.f).prompt, /"subagents":\["/, 'the report format of a delegating run asks for them');
    for (let i = 0; i < 3; i++) await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.deepEqual(r.f.d.get('attempt', r.a.id).kids, [KID]);
    assert.deepEqual(r.calls.at(-1).known, [KID]);
    assert.equal(r.f.d.task('T1').state, 'running', 'T1 is not taken for reported while its sub-agent works');
    assert.equal(r.f.d.all('evidence').length, 0);
    await assert.rejects(r.f.d.dispatch('T2', null, r.f.adapter));
    r.finish();
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.f.d.task('T1').state, 'reported_done', 'and goes on by itself when it has finished');
  } finally {
    r.f.cleanup();
  }
  // (b) An older report with no list: the record reads deeper once, and the naming line is there.
  r = await run({}, true);
  try {
    for (let i = 0; i < 3; i++) await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.calls.filter(c => c.deep).length, 1, 'one deeper read, not one every cycle');
    assert.deepEqual(r.f.d.get('attempt', r.a.id).kids, [KID]);
    assert.equal(r.f.d.task('T1').state, 'running');
    assert.equal(r.f.d.all('evidence').length, 0);
  } finally {
    r.f.cleanup();
  }
  // (c) No list. v0.7.0 (review 5, 2): judged like an empty list. The whole history read and naming nobody: taken. Not read whole: the
  // record does not know. The report waits, and after the stall threshold the owner is asked.
  r = await run({}, false);
  try {
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.f.d.task('T1').state, 'reported_done');
  } finally {
    r.f.cleanup();
  }
  r = await run({}, false, 'truncated');
  try {
    let clock = Date.now();
    r.f.d.now = () => clock;
    for (let i = 0; i < 3; i++) await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.f.d.task('T1').state, 'running');
    assert.equal(r.f.d.all('evidence').length, 0, 'no check started');
    await assert.rejects(r.f.d.dispatch('T2', null, r.f.adapter));
    clock += r.f.d.stallMs + 1;
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    const t = r.f.d.task('T1');
    assert.deepEqual([t.state, t.reason], ['blocked_external', 'subagents_unknown']);
    assert.match(t.detail[0], /history is longer than T3 lets the record read/);
    assert.equal(r.f.d.all('evidence').length, 0);
  } finally {
    r.f.cleanup();
  }
  // (d) A delegating run that says it used none is believed; a run with no team is not asked at all.
  r = await run({ subagents: [] }, false);
  try {
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.f.d.task('T1').state, 'reported_done');
    assert.equal(
      r.calls.filter(c => c.deep).length,
      1,
      'v0.6.5: after one deeper look that finds none (tests/review-0.6.4.test.ts)'
    );
  } finally {
    r.f.cleanup();
  }
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    await g.d.dispatch('T1', null, g.adapter);
    assert.doesNotMatch(last(g).prompt, /"subagents":\["/);
    const a = g.d.all('attempt').at(-1);
    g.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    let deep = 0;
    const plain = g.adapter.observe.bind(g.adapter);
    g.adapter.observe = async (t: string, r: string, k?: string[], o?: any) => {
      if (o?.deep) deep++;
      return plain(t, r, k, o);
    };
    await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    assert.equal(g.d.task('T1').state, 'reported_done');
    assert.equal(deep, 0, 'and no deeper read is spent on it');
  } finally {
    g.cleanup();
  }
});

test('1, connector: the deeper read asks T3 for more of the thread and finds the naming line that the ordinary read no longer shows', async () => {
  const f = fixture();
  try {
    const b = f.d.binding(),
      x = copy(LIVE),
      asked: number[] = [];
    let most = Infinity;
    // The naming line, then 150 progress messages, then the report: the last 100 messages do not include the line.
    const progress = Array.from({ length: 150 }, (_, i) => ({ role: 'assistant', runId: RUN1, text: 'progress ' + i }));
    x.messages.splice(
      2,
      0,
      { role: 'assistant', runId: RUN1, text: `Delegated.\nDELEGATED-THREAD: ${KID}` },
      ...progress
    );
    const t3 = () =>
      new CliAdapter(f.d, {
        call: async args => {
          if (args[1] === 'list') {
            if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
            throw new Error('No T3 Code project matches');
          }
          const n = Number(args[args.indexOf('--messages') + 1]);
          if (args[2] !== 'worker') {
            const c = working();
            return {
              ...c,
              thread: { ...c.thread, threadId: args[2], parentThreadId: 'worker', projectId: 'p' },
              messages: []
            };
          }
          asked.push(n);
          if (n > most) throw new Error('response too large');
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
    let o = await t3().observe('worker', RUN1);
    assert.equal(o.status, 'completed', 'the ordinary read: a finished run with a report');
    assert.equal(o.subagents, undefined);
    asked.length = 0;
    o = await t3().observe('worker', RUN1, [], { deep: true });
    assert.ok(Math.max(...asked) >= 400, 'asked for ' + asked.join(','));
    assert.equal(o.status, 'running');
    assert.deepEqual(o.subagents, [KID]);
    // T3 refuses the largest read (a long thread): a smaller deeper read is tried, and it is enough here. Refused altogether: the ordinary read stands.
    most = 400;
    asked.length = 0;
    o = await t3().observe('worker', RUN1, [], { deep: true });
    assert.ok(asked.includes(1000) && asked.includes(400), 'asked for ' + asked.join(','));
    assert.equal(o.status, 'running');
    assert.deepEqual(o.subagents, [KID]);
    most = 100;
    o = await t3().observe('worker', RUN1, [], { deep: true });
    assert.equal(o.status, 'completed');
    assert.equal(o.subagents, undefined);
  } finally {
    f.cleanup();
  }
});

test("2: tasks added to a finished plan are sent with that plan's team, not with the one chosen for the plan that comes next", async () => {
  const finishT1 = async (f: any) => {
    await f.d.dispatch('T1', null, f.adapter);
    let a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: [] });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.dispatchReview('T1', 'review', f.adapter);
    a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, ok(last(f).contract));
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'verified_done');
  };
  for (const own of [null, 'helpers of plan A']) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      if (own) f.d.setTeam({ subagents: { text: own } }, 'للخطة أ');
      await finishT1(f);
      // Plan A is complete. The owner says who will work on plan B.
      f.d.setTeam({ subagents: { text: 'helpers of plan B' }, reviewer: 'reviewer of B' }, 'للخطة ب');
      assert.equal(f.d.team().subagents!.text, 'helpers of plan B', 'what the owner last chose is what `team` shows');
      assert.deepEqual(
        f.d.teamFor('T1'),
        own ? { subagents: { text: own } } : {},
        "what the record says about plan A's finished task is still plan A's team"
      );
      // Then one more task for plan A.
      const h = f.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'one more for A', criteria: ['AC1'], checks: [] }] });
      f.d.approve(h, { via: 'chat', said: 'ضيفها على أ' });
      await f.d.dispatch('T2', null, f.adapter);
      assert.equal(last(f).contract.team?.how ?? null, own, "the added task carries plan A's team");
      assert.doesNotMatch(last(f).prompt, /helpers of plan B/);
      assert.deepEqual(f.d.teamFor('T2'), own ? { subagents: { text: own } } : {});
      assert.equal(f.d.team().subagents?.text ?? null, own, "while plan A has open work, `team` shows plan A's");
      // Plan B, when it comes, starts with what was chosen for it.
      {
        const a = f.d.all('attempt').at(-1);
        f.adapter.finish(a, { taskId: 'T2', attemptId: a.id, status: 'reported_done', subagents: [] });
        await f.d.tick(f.adapter, { collect: true, notify: 'none' });
      }
      f.d.abandon('enough of A');
      f.d.approve(f.d.setPlan({ ...plan(1), title: 'plan B' }));
      assert.deepEqual(f.d.team(), { subagents: { text: 'helpers of plan B' }, reviewer: 'reviewer of B', tasks: {} });
      await f.d.dispatch('T1', null, f.adapter);
      assert.equal(last(f).contract.team.how, 'helpers of plan B');
    } finally {
      f.cleanup();
    }
  }
});

test("3: the coordinator's own progress does not make a sub-agent's open question look like a new one", async () => {
  const f = fixture();
  try {
    const b = f.d.binding(),
      look = (coordinatorItems: number, kidItems: number) => {
        const x = copy(LIVE);
        x.thread.itemCount = coordinatorItems;
        x.messages.splice(2, 0, { role: 'assistant', runId: RUN1, text: `Delegated.\nDELEGATED-THREAD: ${KID}` });
        return new CliAdapter(f.d, {
          call: async args => {
            if (args[1] === 'list') {
              if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
              throw new Error('No T3 Code project matches');
            }
            const n = Number(args[args.indexOf('--messages') + 1]);
            if (args[2] !== 'worker') {
              const c = working();
              c.thread.pendingRequestCount = 1;
              c.thread.itemCount = kidItems;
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
        }).observe('worker', RUN1);
      };
    const a = await look(100, 63),
      b2 = await look(140, 63),
      c = await look(140, 66);
    const mark = (o: any) => o.questions.find((q: any) => q.session === KID).mark;
    assert.equal(a.status, 'waiting');
    assert.equal(mark(b2), mark(a), "the coordinator wrote 40 more items; the sub-agent's question is the same one");
    assert.equal(mark(c) - mark(a), 3, 'the sub-agent asked again');
    // And in the engine: same mark, no second alert.
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل');
    await f.d.dispatch('T1', null, f.adapter);
    const at = f.d.all('attempt').at(-1);
    const see = (o: any) => {
      f.adapter.observations.set(at.runId, {
        runId: at.runId,
        status: 'waiting',
        hasLiveChildren: true,
        reason: 'input_required',
        detail: o.detail,
        asking: o.asking,
        questions: o.questions
      } as any);
      return f.d.tick(f.adapter, { notify: 'none' });
    };
    const alerts = () =>
      f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required').length;
    await see(a);
    await see(b2);
    await see(b2);
    assert.equal(alerts(), 1);
    await see(c);
    assert.equal(alerts(), 2);
  } finally {
    f.cleanup();
  }
});

test('1, upgrade: a delegating run sent before v0.6.4 was not asked for the list; it gets the deeper read and is not stopped for lacking it', async () => {
  for (const deepShows of [false, true]) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
      await f.d.dispatch('T1', null, f.adapter);
      const a = f.d.all('attempt').at(-1);
      assert.equal(a.lists, undefined, 'v0.7.0: no longer recorded; a report with no list is judged like an empty one');
      let deep = 0,
        kidWorking = true;
      const result = { taskId: 'T1', attemptId: a.id, status: 'reported_done' };
      f.adapter.observe = async (_t: string, runId: string, known: string[] = [], opts: any = {}) => {
        if (opts.deep) deep++;
        const ids = [...new Set([...known, ...(opts.deep && deepShows ? [KID] : [])])];
        if (ids.length && kidWorking)
          return { runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ids } as any;
        return {
          runId,
          status: 'completed',
          hasLiveChildren: false,
          result,
          ...(ids.length ? { subagents: ids } : {}),
          ...(opts.deep ? { history: 'complete' } : {})
        } as any;
      };
      let clock = Date.now();
      f.d.now = () => clock;
      for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { collect: true, notify: 'none' });
      assert.equal(deep, 1);
      if (deepShows) {
        assert.equal(f.d.task('T1').state, 'running', 'found by the deeper read: waited for');
        kidWorking = false;
        await f.d.tick(f.adapter, { collect: true, notify: 'none' });
      }
      clock += f.d.stallMs + 1;
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
      assert.equal(f.d.task('T1').state, 'reported_done');
      assert.notEqual(f.d.task('T1').reason, 'subagents_unknown');
    } finally {
      f.cleanup();
    }
  }
});

test("2, upgrade: a record of v0.6.3 that holds the next plan's choice in the one team record is read the same way", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'helpers of plan A' } }, 'للخطة أ');
    await f.d.dispatch('T1', null, f.adapter);
    let a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: [] });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.dispatchReview('T1', 'review', f.adapter);
    a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, ok(last(f).contract));
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'verified_done');
    // What v0.6.3 wrote when the owner chose for plan B after plan A finished: the one record, marked "for no plan yet". Plan A's own choice was lost there.
    f.d.put('team', 'main', { subagents: { text: 'helpers of plan B' }, tasks: {}, chosenFor: null });
    f.d.put('team', 'next', null);
    assert.equal(f.d.team().subagents!.text, 'helpers of plan B');
    const h = f.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'one more for A', criteria: ['AC1'], checks: [] }] });
    f.d.approve(h, { via: 'chat', said: 'ضيفها على أ' });
    await f.d.dispatch('T2', null, f.adapter);
    assert.doesNotMatch(last(f).prompt, /helpers of plan B/, "the added task does not get plan B's helpers");
    assert.deepEqual(f.d.teamFor('T2'), {});
    a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, { taskId: 'T2', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    f.d.abandon('enough of A');
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'plan B' }));
    assert.equal(
      f.d.team().subagents!.text,
      'helpers of plan B',
      'and plan B still starts with what was chosen for it'
    );
  } finally {
    f.cleanup();
  }
});

test('texts: the coordinator is told to list its sub-agents, and the manager is told what a missing list means and whose team an added task uses', () => {
  const director = readFileSync(join(root, 'src', 'director.ts'), 'utf8'),
    agents = readFileSync(join(root, 'templates', 'manager', 'AGENTS.md'), 'utf8'),
    docs = readFileSync(join(root, 'templates', 'manager', 'tool-docs.md'), 'utf8');
  assert.match(director, /`subagents` lists the id of every sub-agent session you delegated to in this run/);
  // v0.7.0 replaced the paragraphs about a missing list and a run sent before v0.6.4: both are now judged by one gate (tests/review-0.6.5.test.ts, texts).
  const guide = (g: string) => readFileSync(join(root, 'templates', 'manager', 'guides', `${g}.md`), 'utf8'); // v0.13.0: the method's new homes
  assert.match(guide('stops'), /A report's empty list and a report with no list are judged alike/);
  assert.match(guide('team'), /tasks added to the finished plan with `amend` are sent with the team that plan had/);
  assert.ok(agents.includes('`guides/team.md`'));
  assert.match(docs, /the coordinator's progress does not count/);
  assert.match(docs, /Tasks added with `amend` always use the plan's own/);
  assert.match(docs, /`subagents`, the ids of its `DELEGATED-THREAD:` lines; `\[\]` for none/);
});

test('1, neighbours: a turn that ended with no report gets one deeper look before the owner is asked; a listed sub-agent is looked at whatever the report says; a deeper read that fails is not spent', async () => {
  const start = async () => {
    const f = fixture();
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
    await f.d.dispatch('T1', null, f.adapter);
    return { f, a: f.d.all('attempt').at(-1) };
  };
  // (a) Delegated, turn ended, and the naming line is out of the ordinary read: found by the deeper look, so the owner is not asked.
  let { f, a } = await start();
  try {
    let deep = 0;
    f.adapter.observe = async (_t: string, runId: string, known: string[] = [], opts: any = {}) => {
      if (opts.deep) deep++;
      const ids = [...new Set([...known, ...(opts.deep ? [KID] : [])])];
      return ids.length
        ? ({ runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ids } as any)
        : ({
            runId,
            status: 'completed',
            hasLiveChildren: false,
            ...(opts.deep ? { history: 'complete' } : {})
          } as any);
    };
    let clock = Date.now();
    f.d.now = () => clock;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(deep, 1);
    assert.deepEqual(f.d.get('attempt', a.id).kids, [KID]);
    assert.equal(f.d.task('T1').state, 'running');
    assert.equal(f.d.all('inbox').filter((e: any) => e.reason === 'ended_without_result').length, 0);
  } finally {
    f.cleanup();
  }
  // (b) Nothing there either: the old behaviour, one deeper look in all, and the later report still gets its own.
  ({ f, a } = await start());
  try {
    // v0.7.0: as the connector does, a deep request that carries the thread's unchanged mark is answered from it, not read again.
    let deep = 0,
      result: any;
    f.adapter.observe = async (_t: string, runId: string, _k: string[] = [], opts: any = {}) => {
      const mark = result ? 'm2' : 'm1';
      if (opts.deep && opts.seen?.mark !== mark) deep++;
      return {
        runId,
        status: 'completed',
        hasLiveChildren: false,
        ...(result ? { result } : {}),
        ...(opts.deep ? { history: 'complete', historyMark: mark } : {})
      } as any;
    };
    let clock = Date.now();
    f.d.now = () => clock;
    for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(deep, 1);
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').reason, 'ended_without_result');
    result = { taskId: 'T1', attemptId: a.id, status: 'reported_done' };
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(deep, 2, 'the report gets its own deeper read');
  } finally {
    f.cleanup();
  }
  // (c) A report that is not "done" still names a sub-agent that is working: nothing is taken from it yet.
  ({ f, a } = await start());
  try {
    let kidWorking = true;
    const result = {
      taskId: 'T1',
      attemptId: a.id,
      status: 'blocked_external',
      reason: 'team_unavailable',
      subagents: [KID]
    };
    f.adapter.observe = async (_t: string, runId: string, known: string[] = []) =>
      known.length && kidWorking
        ? ({ runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: known } as any)
        : ({ runId, status: 'completed', hasLiveChildren: false, result, history: 'complete' } as any); // v0.7.0: a short run, read whole
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'running');
    assert.deepEqual(f.d.get('attempt', a.id).kids, [KID]);
    kidWorking = false;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.deepEqual([f.d.task('T1').state, f.d.task('T1').reason], ['blocked_external', 'team_unavailable']);
  } finally {
    f.cleanup();
  }
  // (d) The deeper read could not be made (the platform did not answer): it is tried again at the next look, not counted as made.
  ({ f, a } = await start());
  try {
    let deep = 0,
      fail = true;
    const result = { taskId: 'T1', attemptId: a.id, status: 'reported_done' };
    f.adapter.observe = async (_t: string, runId: string, known: string[] = [], opts: any = {}) => {
      if (opts.deep) {
        deep++;
        if (fail) throw new Error('t3 did not answer');
      }
      const ids = [...new Set([...known, ...(opts.deep ? [KID] : [])])];
      return ids.length
        ? ({ runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ids } as any)
        : ({ runId, status: 'completed', hasLiveChildren: false, result } as any);
    };
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(deep, 1);
    assert.notEqual(f.d.task('T1').state, 'reported_done');
    assert.equal(f.d.all('evidence').length, 0);
    fail = false;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(deep, 2);
    assert.deepEqual(f.d.get('attempt', a.id).kids, [KID]);
    assert.equal(f.d.all('evidence').length, 0);
  } finally {
    f.cleanup();
  }
});

test('record: opening it waits for another process that holds the file for a moment, instead of failing with "database is locked"', async () => {
  // Seen in this version's own test run: a command opened the record while the relay's process was closing it. The switch to WAL ran
  // before any wait was set, so it failed at once.
  const { DatabaseSync } = await import('node:sqlite'),
    { spawn } = await import('node:child_process'),
    { mkdtempSync, rmSync } = await import('node:fs'),
    { tmpdir } = await import('node:os');
  const dir = mkdtempSync(join(tmpdir(), 'pd-lock-')),
    file = join(dir, 'state.sqlite'),
    holder = new DatabaseSync(file);
  try {
    holder.exec('CREATE TABLE IF NOT EXISTS x(a); BEGIN EXCLUSIVE;');
    const code = `import { Director } from ${JSON.stringify(join(root, 'src', 'director.ts'))}; const d = new Director(${JSON.stringify(file)}); d.put('scratch', 'a', { ok: true }); d.close(); console.log('opened');`;
    const child = spawn(process.execPath, [
      '--experimental-strip-types',
      '--no-warnings',
      '--input-type=module',
      '-e',
      code
    ]);
    let out = '',
      err = '';
    child.stdout.on('data', d => (out += d));
    child.stderr.on('data', d => (err += d));
    const closed = new Promise(r => child.on('close', r));
    await new Promise(r => setTimeout(r, 600));
    holder.exec('COMMIT');
    const status = await closed;
    assert.equal(status, 0, err);
    assert.match(out, /opened/);
  } finally {
    try {
      holder.close();
    } catch {}
    rmSync(dir, { recursive: true, force: true });
  }
});
