// v0.4.0: who works is the owner's decision, outside the plan. It is recorded with the owner's words, can change at any time
// for the whole plan or for one task, and reaches the coordinator with every execute run. See docs/RELATIONSHIPS.md.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';

const CODEX = {
  text: 'Codex gpt-6.2-sol at high effort, at most two at once, as T3 sub-agent threads',
  target: { driverKind: 'codex', model: 'gpt-6.2-sol', options: { effort: 'high' } }
};
const OPUS = {
  text: 'Claude Opus 5.5 at max effort, one at a time',
  target: { providerInstanceId: 'claudeAgent', model: 'claude-opus-5-5', options: { effort: 'max' } }
};
const last = (f: any) => {
  const s = f.adapter.sends.at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt), thread: s.threadId };
};
const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const pass = async (f: any) => {
  await f.d.dispatchReview(f.d.all('attempt').at(-1).taskId, 'review', f.adapter);
  const a = f.d.all('attempt').at(-1),
    c = last(f).contract;
  f.adapter.finish(a, {
    taskId: c.taskId,
    attemptId: c.attemptId,
    status: 'pass',
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
    findings: []
  });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};

test("the team is recorded only with the owner's words, and every change is an event that carries them", () => {
  const f = fixture();
  try {
    assert.deepEqual(f.d.team(), { tasks: {} });
    assert.throws(() => f.d.setTeam({ subagents: CODEX }, ''), /owner/);
    assert.throws(() => f.d.setTeam({ subagents: CODEX }, '   '), /owner/);
    assert.throws(() => f.d.setTeam({}, 'do it'), /nothing to change/);
    f.d.setTeam(
      { coordinator: 'Claude Opus 5.5, high effort', reviewer: 'Codex gpt-6.2-sol, high effort', subagents: CODEX },
      'المنسق أوبس، والوكلاء كوديكس بجهد عالي'
    );
    assert.deepEqual(f.d.team(), {
      coordinator: 'Claude Opus 5.5, high effort',
      reviewer: 'Codex gpt-6.2-sol, high effort',
      subagents: CODEX,
      tasks: {}
    });
    const ev = f.d.all('event').filter((e: any) => e.type === 'team_changed');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].ownerSaid, 'المنسق أوبس، والوكلاء كوديكس بجهد عالي');
    assert.equal(ev[0].scope, 'plan');
    assert.throws(() => f.d.setTeam({ subagents: { text: 'x'.repeat(2001) } }, 'ok'), /too long/);
    assert.throws(() => f.d.setTeam({ subagents: { text: 'fine', target: 'codex' as any } }, 'ok'), /target/);
    assert.throws(() => f.d.setTeam({ subagents: { text: '  ' } }, 'ok'));
    f.d.setTeam({ subagents: null }, 'خل المنسق ينفذ بنفسه');
    assert.equal(f.d.team().subagents, undefined);
    assert.equal(f.d.team().coordinator, 'Claude Opus 5.5, high effort');
  } finally {
    f.cleanup();
  }
});

test('the team reaches the coordinator with every execute run, also a repair; the reviewer does not get it', async () => {
  const f = fixture();
  try {
    const spec: any = plan();
    spec.tasks[0].checks = [
      { id: 'AC1', argv: [process.execPath, '-e', 'process.exit(require("fs").existsSync("ok")?0:1)'] }
    ];
    f.d.approve(f.d.setPlan(spec));
    f.d.setTeam({ subagents: CODEX }, 'الوكلاء كوديكس بجهد عالي');
    await f.d.dispatch('T1', null, f.adapter);
    assert.deepEqual(
      last(f).contract.team,
      { how: CODEX.text, target: CODEX.target },
      "the owner's choice, and the target to pass to the delegation tool as it is"
    );
    assert.match(last(f).prompt, /You are this project's coordinator\. Do not do this task's work yourself/);
    assert.doesNotMatch(last(f).prompt, /Implement only this task/);
    assert.match(last(f).prompt, /How to coordinate:\n1\. /);
    assert.match(last(f).prompt, /a turn that ends while a sub-agent is still working/);
    assert.match(
      last(f).prompt,
      /ask the owner yourself/,
      "a sub-agent's question goes up, it is not answered for the owner"
    );
    assert.match(last(f).prompt, /Do not commit/);
    assert.deepEqual(
      f.d.all('attempt').at(-1).team,
      { how: CODEX.text, target: CODEX.target },
      'the record keeps which team each run was sent with'
    );
    await done(f);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    await f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.repair('the check file is missing') });
    assert.deepEqual(last(f).contract.team, { how: CODEX.text, target: CODEX.target });
    assert.match(last(f).prompt, /How to coordinate:/);
    assert.match(last(f).prompt, /Repair protocol:/);
    writeFileSync(join(f.project, 'ok'), '');
    await done(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    assert.equal(last(f).contract.team, undefined);
    assert.match(last(f).prompt, /Review only: change no project source/);
    assert.doesNotMatch(last(f).prompt, /How to coordinate/);
  } finally {
    f.cleanup();
  }
});

test('without a team the session does the work itself, exactly as before', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan()));
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(last(f).prompt, /Implement only this task; preserve unrelated work\./);
    assert.match(
      last(f).prompt,
      /Run the task's approved checks \(`checks` in the task\) yourself before you report done/
    );
    assert.equal(last(f).contract.team, undefined);
    assert.doesNotMatch(last(f).prompt, /How to coordinate/);
    assert.equal(f.d.all('attempt')[0].team, undefined);
  } finally {
    f.cleanup();
  }
});

test('the owner changes the team in the middle of an approved plan: the plan is untouched and the next send carries the new team', async () => {
  const f = fixture();
  try {
    const h = f.d.setPlan(plan(3));
    f.d.approve(h);
    f.d.setTeam({ subagents: CODEX }, 'كوديكس');
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).contract.team.how, CODEX.text);
    f.d.setTeam({ subagents: OPUS }, 'غيّر الوكلاء لأوبس'); // while T1 is running: it is not interrupted and not re-sent
    assert.equal(f.adapter.sends.filter((s: any) => s.threadId === 'worker').length, 1);
    assert.equal(f.d.all('attempt')[0].team.how, CODEX.text);
    await done(f);
    await pass(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    await f.d.dispatch('T2', null, f.adapter);
    assert.deepEqual(last(f).contract.team, { how: OPUS.text, target: OPUS.target });
    assert.equal(f.d.get('plan').hash, h);
    assert.equal(f.d.get('control').approved, h, 'no new approval was needed');
    assert.deepEqual(
      f.d
        .all('event')
        .filter((e: any) => e.type === 'team_changed')
        .map((e: any) => e.ownerSaid),
      ['كوديكس', 'غيّر الوكلاء لأوبس']
    );
  } finally {
    f.cleanup();
  }
});

test("one task can have its own sub-agents and its own coordinator session; the others keep the plan's team", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ subagents: CODEX }, 'كوديكس للكل');
    f.d.registerSession({
      threadId: 'worker2',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'approved-model'
    } as any);
    assert.throws(() => f.d.setTeam({ task: 'T9', subagents: OPUS }, 'ok'), /unknown task/);
    assert.throws(() => f.d.setTeam({ task: 'T2', session: 'review' }, 'ok'), /executor/);
    assert.throws(() => f.d.setTeam({ task: 'T2', session: 'nobody' }, 'ok'), /executor/);
    assert.throws(() => f.d.setTeam({ session: 'worker2' }, 'ok'), /task/, 'a session is chosen per task');
    assert.throws(() => f.d.setTeam({ task: 'T2', coordinator: 'x' }, 'ok'), /plan/);
    f.d.setTeam({ task: 'T2', subagents: OPUS, session: 'worker2' }, 'المهمة الثانية على أوبس وعلى المنسق الثاني');
    await f.d.dispatch('T1', null, f.adapter);
    assert.equal(last(f).thread, 'worker');
    assert.equal(last(f).contract.team.how, CODEX.text);
    await done(f);
    await pass(f);
    await f.d.dispatch('T2', null, f.adapter);
    assert.equal(last(f).thread, 'worker2', 'the session the owner named gets the task');
    assert.equal(last(f).contract.team.how, OPUS.text);
    assert.deepEqual(f.d.brief('T2').team, { how: OPUS.text, target: OPUS.target, session: 'worker2' });
    f.d.setTeam({ task: 'T2', subagents: null, session: null }, 'رجّعها مثل الباقي');
    assert.deepEqual(f.d.team().tasks, {});
    assert.equal(f.d.brief('T2').team.how, CODEX.text);
  } finally {
    f.cleanup();
  }
});

test('a task whose named session was retired does not fall back to another session silently', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan()));
    f.d.registerSession({
      threadId: 'worker2',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'approved-model'
    } as any);
    f.d.setTeam({ task: 'T1', session: 'worker2' }, 'T1 على المنسق الثاني');
    f.d.retireSession('worker2');
    await assert.rejects(f.d.dispatch('T1', null, f.adapter), /worker2/);
    assert.equal(f.adapter.sends.length, 0);
    // v0.6.3: the owner's choice binds the manager too. Naming another session is a substitution; it works once the owner lifts the choice.
    await assert.rejects(
      f.d.dispatch('T1', 'worker', f.adapter),
      /the owner chose session worker2 for T1; this send was going to worker/
    );
    assert.equal(f.adapter.sends.length, 0);
    f.d.setTeam({ task: 'T1', session: null }, 'أي جلسة');
    await f.d.dispatch('T1', 'worker', f.adapter);
    assert.equal(last(f).thread, 'worker');
  } finally {
    f.cleanup();
  }
});

test('a new plan keeps the team but drops task choices that belonged to the old plan', async () => {
  const f = fixture();
  try {
    f.d.setPlan(plan(2));
    f.d.setTeam({ subagents: CODEX }, 'كوديكس');
    f.d.setTeam({ task: 'T2', subagents: OPUS }, 'T2 أوبس');
    const p: any = { ...plan(1), title: 'another draft' };
    p.tasks[0].id = 'A1';
    f.d.setPlan(p);
    assert.deepEqual(f.d.team(), { subagents: CODEX, tasks: {} });
  } finally {
    f.cleanup();
  }
});

test('a coordinator that cannot staff the team as chosen stops the task; nothing is substituted', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan()));
    f.d.setTeam({ subagents: { text: 'a model this T3 does not have' } }, 'جرّب هذا');
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(last(f).prompt, /report blocked_external with reason team_unavailable/);
    const a = f.d.all('attempt')[0];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'blocked_external', reason: 'team_unavailable' });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').state, 'blocked_external');
    assert.equal(f.d.task('T1').reason, 'team_unavailable');
    assert.equal(f.adapter.sends.filter((s: any) => s.threadId === 'worker').length, 1);
  } finally {
    f.cleanup();
  }
});

// ---- A sub-agent that stops to ask must not hide behind a coordinator that still shows "running".
function scripted(f: any, world: { threads: Record<string, any>; listed?: string[] }) {
  const b = f.d.binding(),
    base = {
      projectId: 'p',
      worktreePath: null,
      archived: false,
      pendingBackgroundTasks: [],
      pendingRequestCount: 0,
      blockedOnThreadWait: false,
      status: 'completed',
      activeRunId: null,
      latestRunId: null,
      parentThreadId: null,
      relationshipToParent: null
    };
  const full = (id: string) => ({ ...base, threadId: id, link: `t3-thread://v2/env/${id}`, ...world.threads[id] });
  return new CliAdapter(f.d, {
    call: async args => {
      if (args[1] === 'list') {
        if (args[3] === b.root) return (world.listed ?? Object.keys(world.threads)).map(full);
        throw new Error('No T3 Code project matches');
      }
      if (!world.threads[args[2]]) throw new Error('thread not found');
      return { thread: full(args[2]), messages: [] };
    }
  });
}
test('an active coordinator whose sub-agent session waits for the owner is read as waiting, and names that session', async () => {
  const f = fixture();
  try {
    const running = { status: 'running', activeRunId: 'r1', latestRunId: 'r1', blockedOnThreadWait: true };
    const child = (extra: any) => ({
      parentThreadId: 'worker',
      relationshipToParent: 'subagent',
      title: 'tests writer',
      status: 'running',
      activeRunId: 'c1',
      latestRunId: 'c1',
      ...extra
    });
    let o = await scripted(f, { threads: { worker: running, 'mcp:kid': child({ pendingRequestCount: 1 }) } }).observe(
      'worker',
      'r1'
    );
    assert.equal(o.status, 'waiting');
    assert.equal(o.reason, 'input_required');
    assert.deepEqual(o.detail, ['sub-agent session mcp:kid (tests writer) is waiting for the owner']);
    o = await scripted(f, { threads: { worker: running, 'mcp:kid': child({}) } }).observe('worker', 'r1');
    assert.equal(o.status, 'running', 'a working sub-agent is work in progress');
    o = await scripted(f, {
      threads: { worker: running, other: { status: 'running', activeRunId: 'x', pendingRequestCount: 1 } }
    }).observe('worker', 'r1');
    assert.equal(o.status, 'running', "another session of the project is not this coordinator's sub-agent");
    o = await scripted(f, {
      threads: { worker: running, 'mcp:kid': child({ pendingRequestCount: 1, status: 'completed', activeRunId: null }) }
    }).observe('worker', 'r1');
    assert.equal(o.status, 'running', 'a finished sub-agent is not waiting');
    // T3's command line may not list sub-agent sessions at all: then nothing is concluded, and nothing breaks.
    o = await scripted(f, {
      threads: { worker: running, 'mcp:kid': child({ pendingRequestCount: 1 }) },
      listed: ['worker']
    }).observe('worker', 'r1');
    assert.equal(o.status, 'running');
  } finally {
    f.cleanup();
  }
});
test("the sub-agent's question reaches the record: one alert that names the session, and the task follows the run once answered", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan()));
    await f.d.dispatch('T1', 'worker', f.adapter);
    const a = f.d.all('attempt')[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: true,
      reason: 'input_required',
      detail: ['sub-agent session mcp:kid (tests writer) is waiting for the owner']
    });
    for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { collect: true, notify: 'decisions' });
    assert.equal(f.d.task('T1').reason, 'input_required');
    assert.deepEqual(f.d.task('T1').detail, ['sub-agent session mcp:kid (tests writer) is waiting for the owner']);
    const alerts = f.d.all('inbox').filter((e: any) => e.type === 'needs_owner');
    assert.equal(alerts.length, 1);
    assert.deepEqual(alerts[0].detail, ['sub-agent session mcp:kid (tests writer) is waiting for the owner']);
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'running', hasLiveChildren: true });
    await f.d.tick(f.adapter, { collect: true, notify: 'decisions' });
    assert.equal(f.d.task('T1').state, 'running');
    assert.equal(f.d.task('T1').detail, null);
  } finally {
    f.cleanup();
  }
});
