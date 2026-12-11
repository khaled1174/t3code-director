// v0.6.1: the seventeen findings of the external review of v0.6.0 (4 December 2026), each as the acceptance test the review asked for.
// Every test here fails on v0.6.0 (docs/evidence/review-fixes/review-0.6.0-red.log) and passes after the fix.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  writeFileSync,
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readFileSync,
  cpSync,
  renameSync,
  existsSync
} from 'node:fs';
import { spawnSync } from 'node:child_process';
import { Director } from '../src/director.ts';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';
import { CliAdapter, cliCall } from '../src/t3.ts';
import { executeCheck, kept } from '../src/evidence.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const last = (f: any) => {
  const s = f.adapter.sends.at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt) };
};
const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const review = async (f: any, make: (c: any) => any, notify: any = 'none') => {
  await f.d.dispatchReview(f.d.all('attempt').at(-1).taskId, 'review', f.adapter);
  const a = f.d.all('attempt').at(-1),
    c = last(f).contract;
  f.adapter.finish(a, make(c));
  return f.d.tick(f.adapter, { collect: true, notify });
};
const ok = (c: any) => ({
  taskId: c.taskId,
  attemptId: c.attemptId,
  status: 'pass',
  sourceHash: c.sourceHash,
  criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
  findings: [] as any[]
});
const bad = (c: any) => ({
  ...ok(c),
  status: 'fail',
  criteria: { AC1: false },
  findings: [{ severity: 'blocking', criterion: 'AC1', claim: 'the result is wrong', evidence: 'x.js:1' }]
});
const rejected = (f: any) =>
  f.d
    .all('event')
    .filter((e: any) => e.type === 'review_rejected')
    .map((e: any) => e.why);
const reported = async (f: any, tasks = 1, extra: any = {}) => {
  f.d.approve(f.d.setPlan({ ...plan(tasks), ...extra }));
  await f.d.dispatch('T1', null, f.adapter);
  await done(f);
};

test('1: a pass that carries a finding the reviewer itself called blocking is not a pass, with or without evidence, and opens nothing', async () => {
  for (const finding of [
    { severity: 'blocking', criterion: 'AC1', claim: 'the result is wrong' },
    { severity: 'blocking' },
    { severity: 'blocking', claim: 'wrong', evidence: 'x.js:1' }
  ]) {
    const f = fixture();
    try {
      await reported(f, 2);
      await review(f, c => ({ ...ok(c), findings: [finding] }));
      const t = f.d.task('T1');
      assert.equal(t.state, 'reported_done', JSON.stringify(finding));
      assert.equal(t.repairs, 0);
      assert.equal(t.verification, undefined);
      assert.match(t.reviewNote, /pass listed a blocking finding/);
      assert.deepEqual(
        rejected(f),
        ['pass_with_blocking_finding'],
        'the reason the report was refused is in the record'
      );
      await assert.rejects(f.d.dispatch('T2', null, f.adapter), /dependency not verified/);
      // The review is asked for again; a second contradiction is the owner's question, and a clean pass still verifies.
      await review(f, ok);
      assert.equal(f.d.task('T1').state, 'verified_done');
      await f.d.dispatch('T2', null, f.adapter);
      assert.equal(f.d.task('T2').state, 'running');
    } finally {
      f.cleanup();
    }
  }
  const g = fixture();
  try {
    await reported(g);
    for (let i = 0; i < 2; i++)
      await review(g, c => ({ ...ok(c), findings: [{ severity: 'blocking', claim: 'wrong' }] }));
    assert.deepEqual([g.d.task('T1').state, g.d.task('T1').reason], ['awaiting_owner', 'review_inconclusive']);
    assert.equal(g.d.task('T1').repairs, 0);
    // A non-blocking remark beside a pass is still an advisory, not a contradiction.
    const h = fixture();
    try {
      await reported(h);
      await review(h, c => ({ ...ok(c), findings: [{ severity: 'non_blocking', claim: 'a name could be clearer' }] }));
      assert.equal(h.d.task('T1').state, 'verified_done');
      assert.equal(h.d.task('T1').advisories.length, 1);
    } finally {
      h.cleanup();
    }
  } finally {
    g.cleanup();
  }
});

test('2: a verdict that is not a verdict, or is about another version, counts no repair and gives the owner nothing to accept', async () => {
  const cases: [string, (c: any) => any, string][] = [
    ['a fail about another source', c => ({ ...bad(c), sourceHash: 'f'.repeat(64) }), 'verdict_wrong_source'],
    [
      'a fail that names no source',
      c => {
        const { sourceHash, ...rest } = bad(c);
        return rest;
      },
      'verdict_wrong_source'
    ],
    [
      '"passed" with no findings list',
      c => {
        const { findings, ...rest } = ok(c);
        return { ...rest, status: 'passed' };
      },
      'invalid_status'
    ],
    ['"passed" with findings as text', c => ({ ...ok(c), status: 'passed', findings: 'looks fine' }), 'invalid_status'],
    ['"FAIL" in capitals with a finding', c => ({ ...bad(c), status: 'FAIL' }), 'invalid_status'],
    [
      'no status at all',
      c => {
        const { status, ...rest } = bad(c);
        return rest;
      },
      'invalid_status'
    ]
  ];
  for (const [name, make, why] of cases) {
    const f = fixture();
    try {
      await reported(f);
      const used = f.d.runs()!.used;
      await review(f, make);
      const t = f.d.task('T1');
      assert.equal(t.state, 'reported_done', name);
      assert.equal(t.repairs, 0, name + ': no repair is counted');
      assert.equal(t.findings ?? null, null, name);
      assert.equal(t.lastFail ?? null, null, name);
      assert.deepEqual(rejected(f), [why], name);
      assert.throws(() => f.d.accept('T1', 'take it as it is'), /nothing to accept/, name);
      assert.equal(f.d.brief('T1').ownerMayAccept, false);
      assert.equal(f.d.runs()!.used, used + 1, 'the review that could not be used was a run, and is counted as one');
      // It goes back to the reviewer, whose proper verdict then stands either way.
      await review(f, bad);
      assert.deepEqual(
        [f.d.task('T1').state, f.d.task('T1').repairs],
        ['needs_fix', 1],
        name + ': a real fail on this source is a repair'
      );
      assert.equal(f.d.brief('T1').ownerMayAccept, true);
    } finally {
      f.cleanup();
    }
  }
});

test("3: an owner's accept that lands while a repair is being sent wins: the repair is not sent", async () => {
  const f = fixture();
  try {
    await reported(f);
    await review(f, bad);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    const sends = f.adapter.sends.length,
      attempts = f.d.all('attempt').length;
    // The session check is the slow, networked part of a send. Another process records the owner's acceptance during it.
    let fired = 0;
    f.adapter.afterInspect = () => {
      if (!fired++) f.d.accept('T1', 'the owner accepts the finding as it stands');
    };
    await assert.rejects(
      f.d.dispatch('T1', 'worker', f.adapter),
      /T1 changed while this send was being prepared \(now accepted\); nothing was sent/
    );
    assert.equal(fired > 0, true);
    const t = f.d.task('T1');
    assert.equal(t.state, 'accepted');
    assert.equal(t.acceptance.reason, 'the owner accepts the finding as it stands');
    assert.equal(f.adapter.sends.length, sends, 'nothing reached the session');
    assert.equal(f.d.all('attempt').length, attempts, 'and no attempt was recorded');
    assert.equal(f.d.all('outbox').filter((o: any) => o.state === 'prepared').length, 0);
    f.adapter.afterInspect = undefined;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'accepted');
  } finally {
    f.cleanup();
  }
  // The last moment: the session has answered and the project is being read for its fingerprint. Only the check inside the transaction
  // that records the send stands between a decision that lands here and a send that overrides it.
  const h = fixture();
  try {
    await reported(h);
    await review(h, bad);
    const sends = h.adapter.sends.length,
      real = h.d.source.bind(h.d);
    let armed = true;
    h.d.source = ((w: string) => {
      if (armed) {
        armed = false;
        h.d.accept('T1', 'accepted at the last moment');
      }
      return real(w);
    }) as any;
    await assert.rejects(
      h.d.dispatch('T1', 'worker', h.adapter),
      /T1 changed while this send was being prepared \(now accepted\); nothing was sent/
    );
    assert.equal(armed, false);
    assert.equal(h.d.task('T1').state, 'accepted');
    assert.equal(h.adapter.sends.length, sends);
    assert.equal(h.d.all('outbox').filter((o: any) => o.state === 'prepared').length, 0);
  } finally {
    h.cleanup();
  }
  // The same guard for any decision that lands in that window: here the owner abandons the plan while a review is being sent.
  const g = fixture();
  try {
    await reported(g);
    let fired = 0;
    g.adapter.afterInspect = () => {
      if (!fired++) g.d.abandon('the owner closed the plan');
    };
    await assert.rejects(g.d.dispatchReview('T1', 'review', g.adapter));
    assert.equal(g.d.task('T1').state, 'abandoned');
    assert.equal(g.adapter.sends.filter((s: any) => s.threadId === 'review').length, 0);
  } finally {
    g.cleanup();
  }
});

// ---- 4: every named sub-agent is accounted for before the checks start (T3 0.1.13 captures 07 and 08) ----
const cap = join(root, 'tests', 'fixtures', 't3-0.1.13'),
  load = (n: string) => JSON.parse(readFileSync(join(cap, n), 'utf8')),
  copy = (x: any) => JSON.parse(JSON.stringify(x));
const LIVE = load('07-coordinator-reported-in-wake-run.json'),
  CHILD = load('08-subagent-finished.json'),
  RUN1 = LIVE.messages[0].runId;
function coordinator(f: any, ids: string[], child: (id: string) => any) {
  const b = f.d.binding(),
    x = copy(LIVE);
  x.messages.splice(2, 0, {
    role: 'assistant',
    runId: RUN1,
    text: 'Delegated.\n' + ids.map(i => `DELEGATED-THREAD: ${i}`).join('\n')
  });
  const asked: string[] = [];
  const t3 = new CliAdapter(f.d, {
    call: async args => {
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ threadId: 'worker', projectId: 'p' }];
        throw new Error('No T3 Code project matches');
      }
      const n = Number(args[args.indexOf('--messages') + 1]);
      if (args[2] !== 'worker') {
        asked.push(args[2]);
        const c = child(args[2]);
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
  return { t3, asked };
}
const finished = () => copy(CHILD),
  working = () => {
    const c = copy(CHILD);
    c.thread.status = 'running';
    c.thread.activeRunId = 'run-x';
    return c;
  };

test('4: the ninth named sub-agent is looked at like the first eight, and one that cannot be read holds the result', async () => {
  const f = fixture();
  try {
    assert.equal(
      LIVE.thread.pendingBackgroundTasks?.length ?? 0,
      0,
      'the capture shows an empty background list, as in the review'
    );
    const nine = Array.from({ length: 9 }, (_, i) => `thread:delegated-task:kid-${i + 1}`);
    // Eight finished, the ninth still working: the run is not done.
    let c = coordinator(f, nine, id => (id.endsWith('kid-9') ? working() : finished())),
      o = await c.t3.observe('worker', RUN1);
    assert.equal(c.asked.length, 9, 'all nine were asked about');
    assert.equal(o.status, 'running');
    assert.equal(o.reason, 'delegated_work');
    assert.equal(o.hasLiveChildren, true);
    assert.equal(o.result, undefined);
    // All nine finished: the report is read.
    c = coordinator(f, nine, finished);
    o = await c.t3.observe('worker', RUN1);
    assert.equal(o.status, 'completed');
    assert.ok(o.result);
    assert.equal(o.subagentsUnknown, undefined);
    // One named sub-agent, and T3 does not answer for it: its state is unknown, not "finished".
    c = coordinator(f, [nine[0]], () => {
      throw new Error('T3 command timed out; delivery may be unknown');
    });
    o = await c.t3.observe('worker', RUN1);
    assert.equal(o.status, 'completed');
    assert.ok(o.result, 'the report is there');
    assert.deepEqual(o.subagentsUnknown, [`sub-agent session ${nine[0]} could not be read`]);
    // A failed read is not remembered: the next look asks again.
    let fail = true;
    c = coordinator(f, [nine[0]], () => {
      if (fail) {
        fail = false;
        throw new Error('timeout');
      }
      return finished();
    });
    assert.ok((await c.t3.observe('worker', RUN1)).subagentsUnknown);
    assert.equal((await c.t3.observe('worker', RUN1)).subagentsUnknown, undefined);
    // More named than are looked at is said, never skipped in silence.
    const many = Array.from({ length: 41 }, (_, i) => `thread:delegated-task:m-${i}`);
    c = coordinator(f, many, finished);
    o = await c.t3.observe('worker', RUN1);
    assert.equal(c.asked.length, 40);
    assert.deepEqual(o.subagentsUnknown, ['1 more named sub-agent sessions were not looked at (40 at most)']);
  } finally {
    f.cleanup();
  }
});

test('4: the engine does not start the checks while a named sub-agent is unread, and after the stall threshold it asks the owner', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    let clock = Date.now();
    f.d.now = () => clock;
    const result = { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: ['kid-1'] },
      unsure = ['sub-agent session kid-1 could not be read'];
    f.d.put('attempt', a.id, { ...f.d.get('attempt', a.id), kids: ['kid-1'] });
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'completed',
      hasLiveChildren: false,
      result,
      subagentsUnknown: unsure
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'running', 'the report waits');
    assert.equal(f.d.task('T1').checkEvidence ?? null, null, 'and no check has run');
    assert.equal(f.d.all('evidence').length, 0);
    clock += f.d.stallMs + 1;
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    const t = f.d.task('T1');
    assert.deepEqual([t.state, t.reason, t.quiescent], ['blocked_external', 'subagents_unknown', false]);
    assert.deepEqual(t.detail, unsure);
    assert.equal(f.d.all('evidence').length, 0);
    assert.equal(
      f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'subagents_unknown').length,
      1
    );
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.all('inbox').filter((e: any) => e.reason === 'subagents_unknown').length, 1, 'asked once');
    // It becomes readable and has finished: the record goes on by itself, checks included.
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false, result } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.ok(f.d.task('T1').checkEvidence);
    assert.equal(f.d.task('T1').reason ?? null, null);
  } finally {
    f.cleanup();
  }
});

test('5: "no sub-agents" for one task overrides the plan\'s sub-agents for that task only', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ subagents: { text: 'Codex at high effort' } }, 'الوكلاء كوديكس');
    f.d.setTeam({ task: 'T1', subagents: false }, 'T1 بدون وكلاء');
    assert.equal(f.d.team().tasks.T1.subagents, false);
    assert.deepEqual(f.d.teamFor('T1'), {});
    assert.equal(f.d.teamFor('T2').subagents!.text, 'Codex at high effort');
    assert.equal(f.d.brief('T1').team, null);
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team, undefined);
    assert.match(last(f).prompt, /Implement only this task/);
    assert.doesNotMatch(last(f).prompt, /delegate it to sub-agents/);
    await done(f);
    await review(f, ok);
    await f.d.dispatch('T2', null, f.adapter);
    assert.equal(last(f).contract.team.how, 'Codex at high effort', "the plan's team still serves the other tasks");
    assert.match(last(f).prompt, /delegate it to sub-agents/);
    // Clearing the task's choice makes it inherit again; "none" for the whole plan is the same as clearing it, and leaves no stale override.
    f.d.setTeam({ task: 'T1', subagents: null }, 'T1 مثل الباقي');
    assert.equal(f.d.teamFor('T1').subagents!.text, 'Codex at high effort');
    f.d.setTeam({ task: 'T1', subagents: false }, 'T1 بدون');
    f.d.setTeam({ subagents: false }, 'بدون وكلاء للكل');
    assert.equal(f.d.team().subagents, undefined);
    assert.deepEqual(f.d.teamFor('T2'), {});
    // (v0.6.3: kept even with no plan team to override, so the order in which the two are said does not matter: review-0.6.2.test.ts, 6.)
    f.d.setTeam({ task: 'T2', subagents: false }, 'T2 بدون');
    assert.deepEqual(f.d.team().tasks.T2, { subagents: false });
  } finally {
    f.cleanup();
  }
});

test('5, command line: team --task T1 --no-subagents reaches the coordinator as "do it yourself", and the report says so', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md'),
      task = (id: string) => ({
        id,
        goal: 'goal of ' + id,
        criteria: ['c'],
        checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }]
      });
    writeFileSync(
      file,
      JSON.stringify({
        title: 'two',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T1'), task('T2')]
      })
    );
    writeFileSync(dir, DIRECTION.first());
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    assert.equal(
      l.director('team', '--subagents', 'Codex gpt-6.2-sol at high effort', '--owner-said', 'الوكلاء كوديكس').status,
      0
    );
    const r = l.director('team', '--task', 'T1', '--no-subagents', '--owner-said', 'T1 بدون وكلاء');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).team.tasks.T1.subagents, false);
    assert.match(l.director('report').stdout, /T1: بلا وكلاء فرعيين \(المنسّق ينفّذ هذه المهمة بنفسه\)/);
    assert.equal(l.director('dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    assert.equal(JSON.parse(l.director('brief', '--task', 'T1').stdout).team, null);
    const sent = l
      .read()
      .messages.W.filter((m: any) => m.role === 'user')
      .at(-1).text;
    assert.doesNotMatch(sent, /delegate it to sub-agents/);
    assert.match(sent, /Implement only this task/);
  } finally {
    l.cleanup();
  }
});

test('6: a choice the owner made for one task stays with its plan: another plan that reuses the id starts without it', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.registerSession({
      threadId: 'worker2',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'approved-model'
    });
    f.d.setTeam({ task: 'T1', subagents: { text: 'OLD plan specialists' }, session: 'worker2' }, 'للخطة القديمة');
    f.d.abandon('closed');
    const h = f.d.setPlan({ ...plan(1), title: 'another plan' });
    assert.deepEqual(f.d.team().tasks, {});
    const ev = f.d.all('event').filter((e: any) => e.type === 'team_task_choices_dropped');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].tasks, ev[0].by], [['T1'], h]);
    f.d.approve(h);
    f.d.setTeam({ subagents: { text: 'NEW plan team' } }, 'للخطة الجديدة');
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team.how, 'NEW plan team');
    assert.equal(f.adapter.sends.at(-1).threadId, 'worker', "nor the old task's session");
  } finally {
    f.cleanup();
  }
  // A new version of a draft the owner has not approved is the same planning: the choice stays for the ids that are still there.
  const g = fixture();
  try {
    g.d.setPlan(plan(2));
    g.d.setTeam({ task: 'T1', subagents: { text: 'for T1' } }, 'T1');
    g.d.setTeam({ task: 'T2', subagents: { text: 'for T2' } }, 'T2');
    g.d.setPlan({ ...plan(1), title: 'second draft' });
    assert.deepEqual(Object.keys(g.d.team().tasks), ['T1']);
    assert.equal(g.d.all('event').filter((e: any) => e.type === 'team_task_choices_dropped').length, 0);
  } finally {
    g.cleanup();
  }
});

test('7: the session the owner chose for a task is used on every path, and nothing is substituted when it is gone', async () => {
  const f = fixture();
  try {
    f.d.registerSession({
      threadId: 'worker2',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'approved-model'
    });
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ task: 'T1', session: 'worker2' }, 'T1 على worker2');
    await f.d.tick(f.adapter, { advance: true, notify: 'none' });
    assert.equal(f.adapter.sends.at(-1).threadId, 'worker2', 'tick --advance (and watch --lead engine)');
    assert.equal(f.d.task('T1').state, 'running');
    await done(f);
    await review(f, ok);
    await f.d.tick(f.adapter, { advance: true, notify: 'none' });
    assert.equal(
      f.adapter.sends.at(-1).threadId,
      'worker',
      'a task with no choice still takes the first eligible session'
    );
  } finally {
    f.cleanup();
  }
  const g = fixture();
  try {
    g.d.registerSession({
      threadId: 'worker2',
      projectId: 'p',
      workspace: g.project,
      role: 'executor',
      model: 'approved-model'
    });
    g.d.approve(g.d.setPlan(plan(1)));
    g.d.setTeam({ task: 'T1', session: 'worker2' }, 'T1 على worker2');
    g.d.retireSession('worker2');
    let clock = Date.now();
    g.d.now = () => clock;
    const before = g.adapter.sends.length;
    await g.d.tick(g.adapter, { advance: true, notify: 'none' });
    assert.equal(g.adapter.sends.length, before, 'not sent to the other executor');
    assert.equal(g.d.task('T1').state, 'ready');
    clock += g.d.stallMs + 1;
    await g.d.tick(g.adapter, { advance: true, notify: 'none' });
    assert.equal(g.adapter.sends.length, before);
    const e = g.d.all('inbox').find((e: any) => e.reason === 'no_eligible_session');
    assert.ok(e);
    assert.match(e.detail[0], /the owner chose session worker2 for T1, and it is no longer active/);
    await assert.rejects(g.d.dispatch('T1', null, g.adapter), /the owner chose session worker2 for T1/);
  } finally {
    g.cleanup();
  }
});

test('8: each new wait of the same run is its own alert; polling the same wait is not', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    const alerts = () => f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required'),
      see = (o: any) => {
        f.adapter.observations.set(a.runId, { runId: a.runId, hasLiveChildren: false, ...o });
        return f.d.tick(f.adapter, { notify: 'none' });
      };
    await see({ status: 'waiting', reason: 'input_required' });
    await see({ status: 'waiting', reason: 'input_required' });
    await see({ status: 'waiting', reason: 'input_required' });
    assert.equal(alerts().length, 1, 'three looks at the first question: one alert');
    assert.equal(alerts()[0].id, `attention:${a.id}`, 'the first wait keeps the key it had before 0.6.1');
    await see({ status: 'running' });
    assert.equal(f.d.task('T1').state, 'running');
    await see({ status: 'waiting', reason: 'input_required' });
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.equal(alerts().length, 2, 'the second question is told');
    await see({ status: 'waiting', reason: 'input_required' });
    assert.equal(alerts().length, 2);
    // Answered and asked again between two looks, seen only as a different session waiting: still a new alert (v0.8.0: the connector says
    // who asks, and a session that was not asking at the last look is a new question).
    await see({
      status: 'waiting',
      reason: 'input_required',
      detail: ['sub-agent session k1 is waiting for the owner'],
      asking: ['k1']
    });
    assert.equal(alerts().length, 3);
    assert.deepEqual(alerts().at(-1).detail, ['sub-agent session k1 is waiting for the owner']);
    assert.equal(new Set(alerts().map((e: any) => e.id)).size, 3);
    assert.equal(f.d.get('attempt', a.id).waits, 3);
  } finally {
    f.cleanup();
  }
});

test('9: a notice from a plan that has been replaced never reaches the manager as a move in the new plan', async () => {
  const f = fixture();
  try {
    await reported(f);
    // The manager is busy when the plan ends, so the relay (whenIdle) holds the completion notice.
    const inspect = f.adapter.inspect.bind(f.adapter);
    let busy = true;
    f.adapter.inspect = async (id: string) => ({
      ...(await inspect(id)),
      ...(id === 'manager' && busy ? { status: 'running' } : {})
    });
    await f.d.dispatchReview('T1', 'review', f.adapter);
    {
      const a = f.d.all('attempt').at(-1);
      f.adapter.finish(a, ok(last(f).contract));
    }
    await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    const old = f.d.get('plan').hash,
      held = f.d.all('inbox').filter((e: any) => e.type === 'plan_complete' && e.notification === 'pending');
    assert.equal(held.length, 1);
    assert.equal(held[0].planHash, old, 'the notice says which plan it is about');
    busy = false;
    const next = f.d.setPlan({ ...plan(1), title: 'the next plan' });
    f.d.approve(next);
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    const toManager = f.adapter.sends.filter((s: any) => s.threadId === 'manager').map((s: any) => s.prompt);
    assert.ok(
      !toManager.some((p: string) => p.includes('plan_complete')),
      "the old plan's completion is not sent into the new plan"
    );
    assert.ok(!toManager.some((p: string) => /Your move: .*dispatch/.test(p) && p.includes(held[0].id)));
    assert.equal(f.d.get('inbox', held[0].id).notification, 'superseded');
    const ev = f.d.all('event').filter((e: any) => e.type === 'notification_superseded');
    assert.ok(ev.some((e: any) => e.eventId === held[0].id && e.planHash === old && e.by === next));
    // The same for a stop of a cancelled plan, and the owner is not paged about it either.
    f.d.setOwnerNotify({ on: true }, 'نبهني');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    busy = true;
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required'
    } as any);
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    const stop = f.d.all('inbox').find((e: any) => e.id === `attention:${a.id}`);
    assert.equal(stop.notification, 'pending');
    assert.equal(
      f.d.owedToOwner().some((e: any) => e.id === stop.id),
      true
    );
    await f.d.resolveAttempt(a.id, 'stopped', 'the owner stopped it', f.adapter, { unverified: true });
    f.d.abandon('cancelled');
    busy = false;
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'a third plan' }));
    const before = f.adapter.sends.length;
    await f.d.tick(f.adapter, { notify: 'decisions', whenIdle: true });
    assert.equal(f.d.get('inbox', stop.id).notification, 'superseded');
    assert.ok(!f.adapter.sends.slice(before).some((s: any) => s.prompt.includes(stop.id)));
    assert.equal(
      f.d.owedToOwner().some((e: any) => e.id === stop.id),
      false
    );
  } finally {
    f.cleanup();
  }
});

test('9: adding tasks is the same plan: a notice still owed moves with it and is delivered', async () => {
  const f = fixture();
  try {
    await reported(f);
    const inspect = f.adapter.inspect.bind(f.adapter);
    let busy = true;
    f.adapter.inspect = async (id: string) => ({
      ...(await inspect(id)),
      ...(id === 'manager' && busy ? { status: 'running' } : {})
    });
    await f.d.dispatchReview('T1', 'review', f.adapter);
    {
      const a = f.d.all('attempt').at(-1);
      f.adapter.finish(a, ok(last(f).contract));
    }
    await f.d.tick(f.adapter, { collect: true, notify: 'all', whenIdle: true });
    // ("The plan is complete" is the one notice that does not move: v0.6.2 withdraws it, see review-0.6.1.test.ts.)
    const owed = f.d.all('inbox').filter((e: any) => e.notification === 'pending' && e.type !== 'plan_complete');
    assert.ok(owed.length > 0);
    const h = f.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'more', criteria: ['AC1'], checks: [] }] });
    f.d.approve(h, { via: 'chat', said: 'ضيفها' });
    assert.ok(
      f.d
        .all('inbox')
        .filter((e: any) => owed.some((o: any) => o.id === e.id))
        .every((e: any) => e.planHash === h)
    );
    busy = false;
    await f.d.tick(f.adapter, { notify: 'all', whenIdle: true });
    assert.ok(
      f.d
        .all('inbox')
        .filter((e: any) => owed.some((o: any) => o.id === e.id))
        .every((e: any) => e.notification === 'delivered')
    );
    assert.deepEqual(
      f.d
        .all('event')
        .filter((e: any) => e.type === 'notification_superseded')
        .map((e: any) => e.eventType),
      ['plan_complete']
    );
  } finally {
    f.cleanup();
  }
});

test('10: the relay waits for the completion notice by the clock, whatever its interval', () => {
  const src = readFileSync(join(root, 'src', 'cli.ts'), 'utf8');
  // v0.13.4 (formatting, docs/DESIGN-0.13.4.md): the same code, with the spaces the formatter puts around operators allowed.
  assert.doesNotMatch(
    src,
    /\+\+lingering\s*\*\s*interval/,
    'cycles times interval left at once with a 60-second interval'
  );
  assert.match(
    src,
    /Date\.now\(\)\s*-\s*lingerSince\s*>=\s*2\s*\*\s*d\.stallMs\s*\+\s*2\s*\*\s*interval\s*\*\s*1000\s*\+\s*5000/
  );
});

test('10, command line: with a 60-second interval the relay is still there after the plan ends with its notice unconfirmed', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      dir = join(l.mgr, 'd.md');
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
    for (const c of [
      ['dispatch', '--task', 'T1', '--direction-file', dir],
      ['collect', '--task', 'T1'],
      ['verify', '--task', 'T1']
    ])
      assert.equal(l.director(...c).status, 0);
    // The relay reads the review, the plan is complete, and its notice to the manager cannot be sent. With cycles times interval (1 x 60 >= 60)
    // it left in the first cycle; it must still be there, settling the notice, when this test stops it after four seconds.
    const env = {
      ...process.env,
      T3_BIN: join(l.root, 't3'),
      FAKE_T3_WORLD: l.world,
      DIRECTOR_NO_RELAY: '1',
      FAKE_T3_REFUSE_SEND: '1'
    };
    const began = Date.now(),
      r = spawnSync(join(l.mgr, 'director'), ['watch', '--relay', '--interval', '60'], {
        encoding: 'utf8',
        env,
        timeout: 4000
      });
    const d = new Director(join(l.mgr, 'instance', 'state.sqlite'), { readOnly: true });
    try {
      assert.ok(
        d.currentTasks().every((t: any) => t.state === 'verified_done'),
        r.stderr
      );
      const notice = d.all('inbox').find((e: any) => e.type === 'plan_complete');
      assert.ok(notice);
      assert.equal(notice.notification, 'unknown');
    } finally {
      d.close();
    }
    assert.equal(
      (r.error as any)?.code,
      'ETIMEDOUT',
      'the relay had not left by itself: ' + JSON.stringify([r.status, r.signal, r.stdout.slice(-200)])
    );
    // And when it is told to stop (here by the timeout's SIGTERM) it stops at once, not when its 60-second wait is over.
    assert.ok(Date.now() - began < 20000, `stopping took ${Date.now() - began} ms`);
    assert.ok(!existsSync(join(l.mgr, 'instance', 'relay.json')), 'and it removed its own pid file on the way out');
  } finally {
    l.cleanup();
  }
});

test('11: what is still needed is counted from where a stopped task resumes', async () => {
  const f = fixture();
  try {
    await reported(f, 1, { maxRuns: 3 });
    await f.d.dispatchReview('T1', 'review', f.adapter);
    const a = f.d.all('attempt').at(-1);
    assert.deepEqual(
      f.d.runs(),
      { max: 3, used: 2, left: 1, needed: 0, short: false },
      'a review in flight is already counted'
    );
    // The reviewer stops to ask: the task is "blocked", its review is still the run in flight, and nothing more is needed for it.
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required'
    } as any);
    await f.d.tick(f.adapter, { notify: 'none' });
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.equal(f.d.runs()!.needed, 0, 'a review in flight that asked a question is not a second review');
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'failed',
      hasLiveChildren: false,
      reason: 'quota'
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    const t = f.d.task('T1');
    assert.deepEqual([t.state, t.reason, t.resumePhase], ['blocked_external', 'quota', 'review']);
    assert.ok(t.checkEvidence, 'the checked work is still on record');
    // v0.9.0 (item A): a run the platform failed before any result (here: quota) does not count, so one more run is left than before.
    assert.deepEqual(
      f.d.runs(),
      { max: 3, used: 1, left: 2, needed: 1, short: false },
      'only the review is left: one run, and two are left'
    );
    assert.doesNotMatch(f.d.nextStep('T1'), /the run limit cannot cover/);
    f.d.retry('T1');
    await review(f, ok);
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.deepEqual(f.d.runs(), { max: 3, used: 2, left: 1, needed: 0, short: false });
  } finally {
    f.cleanup();
  }
  // A stopped task that has to be done again still counts two, and an execution in flight counts its review.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan({ ...plan(2), maxRuns: 4 } as any));
    assert.equal(g.d.runs()!.needed, 4);
    await g.d.dispatch('T1', null, g.adapter);
    assert.equal(g.d.runs()!.needed, 3);
    const a = g.d.all('attempt').at(-1);
    g.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required'
    } as any);
    await g.d.tick(g.adapter, { notify: 'none' });
    assert.equal(g.d.task('T1').state, 'blocked_external');
    assert.equal(g.d.runs()!.needed, 3, 'asking a question does not add a run');
    g.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'failed',
      hasLiveChildren: false,
      reason: 'provider_error'
    } as any);
    await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    assert.equal(g.d.task('T1').resumePhase, 'execute');
    assert.equal(g.d.runs()!.needed, 4);
  } finally {
    g.cleanup();
  }
});

test('12: a read that failed once does not leave the task "unavailable" after the run is seen running again', async () => {
  for (const kind of ['execute', 'review'] as const) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      await f.d.dispatch('T1', null, f.adapter);
      if (kind === 'review') {
        await done(f);
        await f.d.dispatchReview('T1', 'review', f.adapter);
      }
      const real = f.adapter.observe.bind(f.adapter);
      let failOnce = true;
      f.adapter.observe = async (...x: any[]) => {
        if (failOnce) {
          failOnce = false;
          throw new Error('network');
        }
        return (real as any)(...x);
      };
      await f.d.tick(f.adapter, { notify: 'none' });
      assert.deepEqual([f.d.task('T1').state, f.d.task('T1').reason], ['blocked_external', 'run_unavailable']);
      await f.d.tick(f.adapter, { notify: 'none' });
      assert.deepEqual(
        [f.d.task('T1').state, f.d.task('T1').reason],
        [kind === 'execute' ? 'running' : 'verifying', null],
        kind
      );
    } finally {
      f.cleanup();
    }
  }
  // A stop that is the owner's (quiescent) is not cleared by a look at an old run.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    await g.d.dispatch('T1', null, g.adapter);
    const key = `${g.d.get('plan').hash}:T1`;
    g.d.put('task', key, { ...g.d.task('T1'), state: 'awaiting_owner', reason: 'run_unknown', quiescent: true });
    await g.d.tick(g.adapter, { notify: 'none' });
    assert.deepEqual(
      [g.d.task('T1').state, g.d.task('T1').reason],
      ['awaiting_owner', 'run_unknown'],
      'a look at the run does not answer for the owner'
    );
    // And a stop for another reason is not cleared either.
    g.d.put('task', key, { ...g.d.task('T1'), state: 'blocked_external', reason: 'quota', quiescent: false });
    await g.d.tick(g.adapter, { notify: 'none' });
    assert.equal(g.d.task('T1').reason, 'quota');
  } finally {
    g.cleanup();
  }
});

test('13: Arabic text survives the T3 connector and the check runner when a character is cut between two chunks', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'utf8-')),
    bin2 = join(dir, 'fake-t3'),
    value = { 'تنفيذ': true, 'المعيار الأول': 'نجح — ✓' };
  for (let cut = 1; cut < 12; cut++) {
    writeFileSync(
      bin2,
      `#!/usr/bin/env node\nconst b=Buffer.from(${JSON.stringify(JSON.stringify(value))});process.stdout.write(b.subarray(0,${cut}));setTimeout(()=>process.stdout.write(b.subarray(${cut})),40);\n`
    );
    chmodSync(bin2, 0o755);
    assert.deepEqual(await cliCall(bin2)(['x']), value, 'cut after byte ' + cut);
  }
  const r: any = await executeCheck(dir, [
    process.execPath,
    '-e',
    'const b=Buffer.from("فشل المعيار: تنفيذ\\n");process.stdout.write(b.subarray(0,3));setTimeout(()=>process.stdout.write(b.subarray(3)),40);process.exitCode=1'
  ]);
  assert.equal(r.exitCode, 1);
  assert.equal(r.stdout, 'فشل المعيار: تنفيذ\n');
});

test('14: a record made with init --binding knows its folder, so a copy of it is refused like any copied manager', () => {
  const l = lab();
  try {
    const home = join(l.root, 'manual'),
      state = join(home, 'state.sqlite'),
      binding = join(l.root, 'binding.json');
    mkdirSync(home);
    mkdirSync(l.mgr, { recursive: true });
    writeFileSync(
      binding,
      JSON.stringify({
        environmentId: 'env-1',
        projectId: 'p-app',
        root: l.project,
        manager: { threadId: 'M', projectId: 'p-manager', workspace: l.mgr },
        sessions: [
          { threadId: 'W', projectId: 'p-app', workspace: l.project, role: 'executor', model: 'claude-opus-5-5' },
          { threadId: 'R', projectId: 'p-app', workspace: l.project, role: 'reviewer', model: 'gpt-6.2-sol' }
        ]
      })
    );
    let r = l.run(bin, 'init', '--binding', binding, '--offline', '--state', state);
    assert.equal(r.status, 0, r.stderr);
    r = l.run(bin, 'status', '--state', state);
    assert.equal(r.status, 0, r.stderr);
    const twin = join(l.root, 'copy-of-manual');
    cpSync(home, twin, { recursive: true });
    r = l.run(bin, 'status', '--state', join(twin, 'state.sqlite'));
    assert.equal(r.status, 1, 'a copy is a second driver of the same project');
    assert.match(r.stderr, /A copied manager folder is not a new manager/);
    r = l.run(bin, 'rehome', '--reason', 'the owner moved it', '--state', join(twin, 'state.sqlite'));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(l.run(bin, 'status', '--state', join(twin, 'state.sqlite')).status, 0);
  } finally {
    l.cleanup();
  }
});

test("15: after a deliberate move the manager session's folder moves with the record", () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const moved = join(l.root, 'manager-moved');
    renameSync(l.mgr, moved);
    assert.ok(!existsSync(l.mgr), 'the old path is gone');
    const state = join(moved, 'instance', 'state.sqlite'),
      cmd = join(moved, 'director');
    let r = l.run(cmd, 'status');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /run rehome --reason/);
    r = l.run(cmd, 'rehome', '--reason', 'moved to a new disk');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /the manager session's folder was updated with it/);
    const d = new Director(state, { readOnly: true });
    try {
      const ev = d
        .all('event')
        .filter((e: any) => e.type === 'rehomed')
        .at(-1);
      assert.equal(ev.to, join(moved, 'instance'));
      assert.equal(ev.from, join(l.mgr, 'instance'));
      assert.equal(ev.managerWorkspace, moved);
      assert.equal(d.binding().manager.workspace, moved);
      assert.equal(d.home(), join(moved, 'instance'));
    } finally {
      d.close();
    }
    // T3 now shows the manager's sessions in the new folder. Choosing another manager session works from there, with the old path gone.
    l.write(w => {
      for (const id of ['M', 'M2']) w.threads[id]._path = moved;
    });
    r = l.run(cmd, 'manager', '--thread', 'M2');
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /ENOENT/);
    assert.match(r.stdout, /Manager destination changed/);
  } finally {
    l.cleanup();
  }
});

test('16: the end of a long failing output is what the executor gets, with a line saying the middle was cut', async () => {
  const k = kept(10, 20);
  k.add('0123456789');
  assert.equal(k.text(), '0123456789');
  k.add('abcdefghij');
  k.add('KLMNOPQRST');
  assert.equal(k.text(), '0123456789abcdefghijKLMNOPQRST');
  k.add('uvwxyz');
  assert.equal(k.text(), '0123456789\n[... 6 characters of output dropped from the middle ...]\nghijKLMNOPQRSTuvwxyz');
  const dir = mkdtempSync(join(tmpdir(), 'long-'));
  const r: any = await executeCheck(dir, [
    process.execPath,
    '-e',
    'for(let i=0;i<4000;i++)console.log("ok "+i+" "+"x".repeat(40));console.log("FAILED: the real reason");process.exitCode=1'
  ]);
  assert.equal(r.exitCode, 1);
  assert.ok(r.stdout.length > 65536 && r.stdout.length < 65536 + 100);
  assert.match(r.stdout, /^ok 0 /);
  assert.match(r.stdout, /FAILED: the real reason\n$/);
  assert.match(r.stdout, /\[\.\.\. \d+ characters of output dropped from the middle \.\.\.\]/);
  // And through the engine: the repair prompt carries the reason.
  const f = fixture();
  try {
    f.d.approve(
      f.d.setPlan({
        ...plan(1),
        tasks: [
          {
            id: 'T1',
            goal: 'g',
            criteria: ['AC1'],
            checks: [
              {
                id: 'AC1',
                argv: [
                  process.execPath,
                  '-e',
                  'for(let i=0;i<4000;i++)console.log("ok "+i+" "+"x".repeat(40));console.log("FAILED: the real reason");process.exitCode=1'
                ]
              }
            ]
          }
        ]
      } as any)
    );
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    assert.match(f.d.task('T1').findings, /FAILED: the real reason/);
  } finally {
    f.cleanup();
  }
});

test('17: the plan example in the README is accepted by plan --file as it is printed', () => {
  const readme = readFileSync(join(root, 'docs', 'GUIDE.md'), 'utf8'),
    at = readme.indexOf('## The plan'),
    from = readme.indexOf('```json', at),
    to = readme.indexOf('```', from + 7);
  assert.ok(at > 0 && from > at && to > from);
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'readme.json');
    writeFileSync(file, readme.slice(from + 7, to));
    const r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout.trim(), /^[0-9a-f]{64}$/);
    assert.match(r.stderr, /Readiness:/);
  } finally {
    l.cleanup();
  }
});

test('v0.6.1 in the words the manager reads', () => {
  const text = (p: string) => readFileSync(join(root, p), 'utf8'),
    agents = text('templates/manager/AGENTS.md'),
    docs = text('templates/manager/tool-docs.md');
  const guide = (g: string) => text(`templates/manager/guides/${g}.md`); // v0.13.0: the method's new homes
  assert.match(
    guide('start'),
    /`\.\/director team --task T1 --no-subagents --owner-said "…"` makes the coordinator do that task itself/
  );
  assert.match(guide('team'), /Who works is chosen per plan/);
  assert.match(guide('stops'), /`subagents_unknown` means the record could not prove that/);
  assert.match(guide('stops'), /a sub-agent session it could not read/);
  assert.ok(agents.includes('`guides/stops.md`')); // v0.7.0: one gate, its reasons listed
  assert.match(docs, /A verdict is exactly `pass`, `fail` or `inconclusive`/);
  assert.match(docs, /marked `superseded`/);
  assert.match(docs, /two alerts, one per wait/);
});
