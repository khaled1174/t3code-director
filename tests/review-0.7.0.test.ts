// v0.8.0: the plan of 5 December 2026 (PLAN-0.8.0), built from the owner's direction after the first live trial of 0.7.0, the trial's own
// evidence, and the sixth external review (of 0.7.0). Each test below fails on untouched 0.7.0 for a behavioural reason
// (docs/evidence/review-fixes/review-0.7.0-red.log) and passes now. Section numbers (§) are the review's.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  readFileSync,
  writeFileSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  realpathSync,
  existsSync,
  unlinkSync
} from 'node:fs';
import { join, dirname } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { spawn, spawnSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { CliAdapter } from '../src/t3.ts';
import { Director } from '../src/director.ts';
import { fixture, plan, RemoteBoundary, promptContract } from './helpers.ts';
import { lab } from './cli-lab.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
  bin = join(root, 'bin', 'director'),
  text = (p: string) => readFileSync(join(root, p), 'utf8');

/**
 * A scripted T3 behind the real connector: the coordinator session `worker`, the reviewer, sub-agent sessions, and what each command
 * returns. `listed` are sub-agent sessions T3's thread list shows under the coordinator (the live trial saw them in T3's own list).
 */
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
    threads: {
      worker: base('worker', 'approved-model'),
      worker2: base('worker2', 'approved-model'),
      review: base('review', 'approved-review')
    } as Record<string, any>,
    messages: { worker: [], worker2: [], review: [] } as Record<string, any[]>,
    calls: [] as string[][],
    down: null as RegExp | null,
    listed: [] as string[]
  };
  const call = async (args: string[], input?: string) => {
    w.calls.push(args);
    if (w.down?.test(args.join(' '))) throw new Error('T3 CLI exit 1: connection reset');
    if (args[1] === 'list') {
      if (args[3] !== b.root) throw new Error('No T3 Code project matches');
      return [
        { threadId: 'worker', projectId: 'p' },
        { threadId: 'worker2', projectId: 'p' },
        { threadId: 'review', projectId: 'p' },
        ...w.listed.map(id => ({
          threadId: id,
          projectId: 'p',
          status: w.threads[id]?.status,
          parentThreadId: 'worker',
          relationshipToParent: 'subagent',
          archived: false
        }))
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
  const kid = (id: string, working: boolean, extra: any = {}) => {
    w.threads[id] = {
      ...base(id, 'claude-sonnet-5-5'),
      parentThreadId: 'worker',
      relationshipToParent: 'subagent',
      title: `helper ${id}`,
      itemCount: 3,
      ...(working ? { status: 'running', activeRunId: `run:thread:${id}:ordinal:1` } : {}),
      ...extra
    };
  };
  const contract = () =>
    promptContract(
      w.messages.worker.filter(m => m.role === 'user' && String(m.text).startsWith('[DIRECTOR:')).at(-1).text
    );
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
    end(status = 'completed') {
      Object.assign(w.threads.worker, { status, activeRunId: null });
    },
    /** T3 starts a run in the coordinator's session by itself (a sub-agent asked or finished): no user message. */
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
    /** Somebody types into the coordinator's session: a run the record did not send. */
    userRun(text = 'please also tidy the README') {
      const t = w.threads.worker;
      t.runCount++;
      const runId = `run:thread:worker:ordinal:${t.runCount}`;
      w.messages.worker.push({ role: 'user', runId, text });
      Object.assign(t, { latestRunId: runId, activeRunId: null, status: 'completed', itemCount: t.itemCount + 2 });
      w.messages.worker.push({ role: 'assistant', runId, text: 'Tidied.' });
    },
    finish(id: string) {
      Object.assign(w.threads[id], { status: 'completed', activeRunId: null, pendingRequestCount: 0 });
    },
    work(id: string) {
      Object.assign(w.threads[id], {
        status: 'running',
        activeRunId: `run:thread:${id}:ordinal:2`,
        pendingRequestCount: 0
      });
    },
    shows: (id: string) => w.calls.filter(a => a[1] === 'show' && a[2] === id).length
  };
}
async function start(tasks = 2, team = true) {
  const f = fixture();
  f.d.approve(f.d.setPlan(plan(tasks)));
  if (team) f.d.setTeam({ subagents: { text: 'one helper at a time' } }, 'وكيل واحد');
  f.d.registerSession({
    threadId: 'worker2',
    projectId: 'p',
    workspace: f.project,
    role: 'executor',
    model: 'approved-model'
  });
  const s = t3(f.d);
  await f.d.dispatch('T1', 'worker', s.adapter);
  const a = f.d.all('attempt').at(-1);
  let clock = Date.now();
  f.d.now = () => clock;
  // The relay looks every 5 seconds or more: the adapter's few seconds of memory (sub-agent states, the list) do not carry from one look to the next.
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
const alerts = (d: Director) =>
  d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'input_required');
const userSends = (s: any, id: string) =>
  s.w.messages[id].filter((m: any) => m.role === 'user' && String(m.text).startsWith('[DIRECTOR:')).length;
/** The reviewer's pass for the review just sent. */
function pass(s: any, d: Director, id = 'T1') {
  const c = promptContract(s.w.messages.review.at(-1).text);
  s.w.messages.review.push({
    role: 'assistant',
    runId: s.w.threads.review.latestRunId,
    text: JSON.stringify({
      taskId: id,
      attemptId: c.attemptId,
      status: 'pass',
      sourceHash: c.sourceHash,
      criteria: { AC1: true },
      findings: []
    })
  });
  Object.assign(s.w.threads.review, { status: 'completed', activeRunId: null });
}

// ---------------------------------------------------------------- A. The manager's constraints, in one short file
// v0.13.0: the manager's method is in four guides beside AGENTS.md; what this test read in AGENTS.md is read where it now lives.
const GUIDES = ['start', 'team', 'stops', 'map-and-skills'].map(g => `templates/manager/guides/${g}.md`);
test("A: the owner's constraints are one short file the manager reads first; new installs it, refresh never overwrites the owner's edits", () => {
  const file = join(root, 'templates', 'manager', 'CONSTRAINTS.md');
  assert.ok(existsSync(file), 'templates/manager/CONSTRAINTS.md exists');
  const rules = readFileSync(file, 'utf8'),
    points = [...rules.matchAll(/^(\d+)\. /gm)].map(m => Number(m[1]));
  assert.deepEqual(points, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10], 'exactly the ten points, in order');
  assert.ok(rules.split('\n').length <= 30, 'short enough to read at the start of every session');
  assert.doesNotMatch(
    rules,
    /\*\*|\b(MUST|NEVER|ALWAYS|IMPORTANT|CRITICAL)\b|^\s+[-*] /m,
    'no shouting, no emphasis, no rule lists inside rules'
  );
  for (const must of [
    /Stop and ask the owner only for these four/,
    /cannot be carried out as written, or what is needed is outside it/,
    /cannot be undone or that leaves the project: publishing, Git push, buying, keys, deleting/,
    /a third repair is the owner's decision/,
    /neither the machine check nor the reviewer can verify/,
    /No new work is sent while someone is still writing in the project\. Enforced by the engine/,
    /protected files outside their task's allowance\. Enforced by the engine after the fact/,
    /outside the project folder and the temporary folder\. For Claude sessions in a project whose guard is installed .*the guard refuses it before it happens.* For other agents it is an instruction only\./,
    /temporary or scratch folder is allowed and is not a reason to stop/,
    /Do not ask for confirmation\. Write the decision and its reason in `notes\.md`, and show it in the final report/,
    /What is recorded is not asked again: the team, the sessions, the owner's earlier answers/,
    /A question from a worker comes to you first\. Answer it from the plan\. Raise it to the owner only if the plan does not hold the answer/
  ])
    assert.match(rules, must);
  // AGENTS.md points to it first and has lost what it repeated or contradicted.
  const agents = text('templates/manager/AGENTS.md'),
    first = agents.split('\n').filter(Boolean)[1];
  assert.match(first, /Read `CONSTRAINTS\.md` in this folder first, at the start of every session/);
  assert.match(first, /`CONSTRAINTS\.md` wins/);
  for (const gone of [
    /the same finding comes back after a repair \(the fix treated a symptom\)/,
    /the work drifts from the goal although the checks pass;/,
    /Do not ask "should I continue\?"/,
    /or take that proposal to the owner before the repair limit is reached/,
    /No deployment, purchases, new API keys, external data changes or Git mutation without separate authorization/,
    /Who works is the owner's choice, every time/
  ])
    for (const t of [agents, ...GUIDES.map(text), text('skills/director-run/SKILL.md')]) assert.doesNotMatch(t, gone); // v0.13.0: nor in a guide
  assert.match(
    text('templates/manager/guides/start.md'),
    /A choice the record already holds for this plan \(`\.\/director team`\) is not asked again/
  );
  assert.match(
    text('templates/manager/guides/stops.md'),
    /A task stopped `blocked_external` with a question as its reason is a worker asking you\. Answer it from the plan/
  );
  assert.doesNotMatch(
    text('skills/director-run/SKILL.md'),
    /Tell the owner with both rounds' evidence instead of waiting for the repair limit/
  );
  assert.doesNotMatch(
    text('skills/director-verify/SKILL.md'),
    /or take that to the owner before the limit|drifts from the goal goes to the owner/
  );
  assert.match(text('templates/manager/notes.md'), /## Decisions made without asking/);
  // No manager text makes a temporary file a reason to stop.
  for (const p of [
    'templates/manager/AGENTS.md',
    'templates/manager/tool-docs.md',
    'templates/manager/CONSTRAINTS.md',
    ...GUIDES,
    ...['plan', 'run', 'setup', 'verify', 'review'].map(k => `skills/director-${k}/SKILL.md`)
  ])
    assert.doesNotMatch(
      text(p),
      /no temporary files|temporary files? (?:is|are) (?:not allowed|forbidden)|stop(?:s|ped)? (?:on|for) a temporary file/i,
      p
    );
  // `new` installs it; `refresh` installs it when missing and never replaces the owner's edited one.
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-constraints-'))),
    m = join(dir, 'm');
  try {
    assert.equal(spawnSync(bin, ['new', '--dir', m], { encoding: 'utf8' }).status, 0);
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), rules);
    mkdirSync(join(m, 'instance'), { recursive: true });
    const refresh = () => spawnSync(join(m, 'director'), ['refresh'], { encoding: 'utf8' });
    const mine = rules.replace(
      'Raise it to the owner only if the plan does not hold the answer.',
      'Raise it to me only if the plan does not hold the answer. My own rule: Arabic summaries.'
    );
    writeFileSync(join(m, 'CONSTRAINTS.md'), mine);
    const r = refresh();
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), mine, "the owner's edits stay");
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md.new'), 'utf8'), rules, "this version's text is beside it");
    assert.match(
      r.stdout,
      /CONSTRAINTS\.md is the owner's and differs from this version's text, so it was left as it is/
    );
    assert.match(r.stdout, /re-read CONSTRAINTS\.md and AGENTS\.md/);
    unlinkSync(join(m, 'CONSTRAINTS.md'));
    assert.equal(refresh().status, 0);
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), rules, 'a missing one is installed');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- B. The question path, as found live
test("B.1, B.2: the coordinator does not copy its sub-agent's question; a worker decides from the task and asks only when the task says so", async () => {
  for (const team of [true, false]) {
    const { f, s } = await start(2, team);
    try {
      const prompt = s.w.messages.worker[0].text;
      assert.match(
        prompt,
        /Decide from the goal and the criteria; ask the owner only where this task's text says to ask, because the manager answers questions from the approved plan\. If you are truly blocked, stop and report blocked_external with your question as the reason\./
      );
      assert.match(prompt, /scratch files may go in the system temporary folder/);
      if (!team) {
        assert.doesNotMatch(prompt, /How to coordinate/);
        continue;
      }
      assert.match(
        prompt,
        /When T3 wakes you because your sub-agent asked the owner, do not ask the owner yourself and do not answer for them: end your turn\. The owner answers in the sub-agent's session/
      );
      assert.match(
        prompt,
        /When a sub-agent reports that it is blocked on a question, report blocked_external with that question as the reason/
      );
      assert.match(
        prompt,
        /"decide from the goal and the criteria; do not ask the owner unless this brief says to; if you are truly blocked, stop and report your question"/
      );
      assert.doesNotMatch(prompt, /ask the owner yourself in this thread/);
    } finally {
      f.cleanup();
    }
  }
});

test('B.3, B.4: the live sequence of 4 December replayed: one alert per (session, question), the right session named, two alerts, not four', async () => {
  // Attempt ae3b8dee of the live record. The coordinator delegates and ends run 12. The sub-agent asks the owner (1 open request, 4 items);
  // T3 wakes the coordinator (run 13); the coordinator opens its own request for the same question (1 open, 188 items). Its count then
  // grows to 189 when T3 tells it of the sub-agent's second question (asked and answered within 6 seconds, between two looks of the relay)
  // and to 190 when the sub-agent finishes, while its own request stays open. The coordinator is still waiting at the end.
  for (const caught of [false, true]) {
    const { f, s, a, look } = await start(),
      K = 'thread:delegated-task:kid-1',
      label = caught ? 'a look caught the 6-second question' : 'as live';
    try {
      s.delegate(K);
      s.end();
      await look();
      assert.deepEqual(f.d.get('attempt', a.id).kids, [K]);
      Object.assign(s.w.threads[K], { pendingRequestCount: 1, itemCount: 4 });
      s.wake();
      Object.assign(s.w.threads.worker, { itemCount: 187 });
      await look();
      assert.equal(alerts(f.d).length, 1, label);
      assert.deepEqual(alerts(f.d)[0].askingIn, [K], `${label}: the first alert names the sub-agent's session`);
      assert.match(alerts(f.d)[0].detail.join(' '), new RegExp(`sub-agent session ${K}`));
      Object.assign(s.w.threads.worker, { pendingRequestCount: 1, itemCount: 188 });
      await look();
      await look();
      await look();
      assert.equal(alerts(f.d).length, 2, label);
      assert.deepEqual(
        alerts(f.d)[1].askingIn,
        ['worker'],
        `${label}: the second alert names the coordinator's own session`
      );
      assert.deepEqual(f.d.task('T1').askingIn, ['worker', K], `${label}: both questions are reported, side by side`);
      assert.equal(f.d.task('T1').reason, 'input_required');
      if (caught) {
        Object.assign(s.w.threads[K], { pendingRequestCount: 1, itemCount: 6 });
        await look();
        assert.equal(alerts(f.d).length, 3);
        assert.deepEqual(alerts(f.d)[2].askingIn, [K], 'its own item count moved: its own new question');
        // And if it asks a third time after a look saw it answered, that is new too, within the same minute.
        Object.assign(s.w.threads[K], { pendingRequestCount: 0, itemCount: 7 });
        await look();
        assert.equal(alerts(f.d).length, 3);
        Object.assign(s.w.threads[K], { pendingRequestCount: 1, itemCount: 9 });
        await look();
        assert.equal(alerts(f.d).length, 4);
        assert.deepEqual(alerts(f.d)[3].askingIn, [K]);
      }
      Object.assign(s.w.threads[K], { pendingRequestCount: 0, itemCount: 8 });
      Object.assign(s.w.threads.worker, { itemCount: 189 });
      await look();
      await look();
      s.finish(K);
      Object.assign(s.w.threads[K], { itemCount: 69 });
      Object.assign(s.w.threads.worker, { itemCount: 190 });
      await look();
      await look();
      assert.equal(
        alerts(f.d).length,
        caught ? 4 : 2,
        `${label}: 189 and 190 are the same open request of the coordinator, not new questions`
      );
      assert.deepEqual(
        f.d.task('T1').askingIn,
        ['worker'],
        `${label}: at the end the coordinator alone is still waiting, and the task says so`
      );
      assert.equal(f.d.task('T1').state, 'blocked_external');
      await assert.rejects(f.d.dispatch('T2', null, s.adapter), /another run pending/);
    } finally {
      f.cleanup();
    }
  }
});

test("B.3: a sub-agent's own item count moving while it asks is a sign, not an id: at most one such alert per minute, never lost", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    let clock = Date.now();
    f.d.now = () => clock;
    const ask = (mark: number) => {
      f.adapter.observations.set(a.runId, {
        runId: a.runId,
        status: 'waiting',
        hasLiveChildren: true,
        reason: 'input_required',
        asking: ['K'],
        questions: [{ session: 'K', mark }]
      } as any);
      return f.d.tick(f.adapter, { notify: 'none' });
    };
    await ask(63);
    await ask(63);
    assert.equal(alerts(f.d).length, 1);
    await ask(66);
    assert.equal(alerts(f.d).length, 2, 'answered and asked again between two looks');
    clock += 5000;
    await ask(70);
    assert.equal(alerts(f.d).length, 2, 'a third within the minute waits');
    clock += f.d.stallMs;
    await ask(70);
    assert.equal(alerts(f.d).length, 3, 'and is told after it');
    await ask(70);
    assert.equal(alerts(f.d).length, 3);
    assert.deepEqual(
      alerts(f.d).map((e: any) => e.askingIn),
      [['K'], ['K'], ['K']]
    );
  } finally {
    f.cleanup();
  }
});

/** A manager folder on the scripted CLI, adopted, with sub-agents chosen and a two-task plan approved. */
function managed(team = true) {
  const l = lab();
  assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
  assert.equal(
    l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
    0
  );
  if (team) assert.equal(l.director('team', '--subagents', 'one helper', '--owner-said', 'وكيل واحد').status, 0);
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

test("B.3, command line: collect's next step names every session that is waiting, the coordinator's own and the sub-agent's", () => {
  const { l, read } = managed();
  try {
    const told = join(l.root, 'told.log'),
      tell = join(l.root, 'tell.sh');
    writeFileSync(tell, `#!/bin/sh\nprintf '%s\\n' "$DIRECTOR_NOTIFY_TEXT" >> ${JSON.stringify(told)}\n`, {
      mode: 0o755
    });
    assert.equal(l.director('notify', '--on', '--command', JSON.stringify([tell]), '--owner-said', 'نبهني').status, 0);
    assert.equal(l.faulty({ FAKE_T3_DELEGATING: '1' }, 'dispatch', '--task', 'T1').status, 0);
    l.write(w => {
      w.threads.W.pendingRequestCount = 1;
      w.threads.W.itemCount = 188;
      w.threads['mcp:kid'].itemCount = 4;
    });
    const out = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(out.needsOwner.reason, 'input_required');
    assert.match(
      out.next,
      /the agent in session W and the sub-agent in session mcp:kid \(working for the coordinator in session W\)/
    );
    assert.deepEqual(out.needsOwner.askingIn, ['W', 'mcp:kid']);
    assert.equal(
      read(d => alerts(d).length),
      1,
      'both seen at the first look: one alert'
    );
    assert.equal(l.director('watch', '--ticks', '1').status, 0);
    assert.match(
      readFileSync(told, 'utf8'),
      /T1: المنسّق ووكيل فرعي يسألان، كلٌّ داخل جلسته في T3 وينتظر جوابك\./,
      'the owner is told whose sessions ask'
    );
    l.write(w => {
      w.threads['mcp:kid'].pendingRequestCount = 0;
      w.threads['mcp:kid'].status = 'completed';
      w.threads['mcp:kid'].activeRunId = null;
      w.threads.W.itemCount = 190;
    });
    const after = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.match(after.next, /the agent in session W asked a question and is waiting/);
    assert.doesNotMatch(after.next, /mcp:kid/);
    assert.equal(
      read(d => alerts(d).length),
      1
    );
  } finally {
    l.cleanup();
  }
});

// ---------------------------------------------------------------- C1. Guard the workspace: every earlier writer not proven finished
test('C1, §1: a writer the owner let go while it could not be read is read again at every send; readable and at work, it keeps the next send out', async () => {
  const { f, s, a, look, later } = await start();
  try {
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
    await look();
    assert.ok(f.d.task('T1').checkEvidence, "A still cannot be read: the owner's word lets the checks run");
    await f.d.dispatchReview('T1', 'review', s.adapter);
    assert.equal(s.w.messages.review.length, 1, 'and the review go out');
    assert.notEqual(f.d.get('attempt', a.id).writers?.state, 'unknown', '"not known" is never stamped as final');
    pass(s, f.d);
    await look();
    assert.equal(f.d.task('T1').state, 'verified_done');
    // A becomes readable, and it is at work.
    s.w.down = null;
    s.work('A');
    await assert.rejects(f.d.dispatch('T2', null, s.adapter), /a writer of T1's earlier run .* is still at work/);
    assert.equal(userSends(s, 'worker'), 1, 'nothing was sent');
    s.finish('A');
    await f.d.dispatch('T2', null, s.adapter);
    assert.equal(userSends(s, 'worker'), 2);
    // Read finished once: not read again.
    const readsOfA = s.shows('A');
    assert.ok(['quiet', 'finished'].includes(f.d.get('attempt', a.id).writers.state));
    const t2 = f.d.all('attempt').at(-1);
    s.report({});
    s.end();
    await look();
    assert.equal(f.d.task('T2').state, 'reported_done');
    await f.d.dispatchReview('T2', 'review', s.adapter);
    assert.equal(s.shows('A'), readsOfA, 'a writer read finished is not read at later sends');
    assert.ok(t2);
  } finally {
    f.cleanup();
  }
});

test('C1, §2: the first task of a new plan in the same workspace waits for a writer of the old plan; a run proven quiet costs no read', async () => {
  const { f, s, a, look, later } = await start(1);
  try {
    // The owner settled T1 while its sub-agent A could not be read, and closed the plan.
    s.delegate('B', false);
    s.delegate('A');
    s.report({ subagents: ['A', 'B'] });
    s.end();
    s.w.down = /^thread show A /;
    await look();
    later();
    await look();
    await f.d.resolveAttempt(a.id, 'stopped', 'I looked: nothing runs', s.adapter);
    f.d.abandon('starting over with a smaller plan');
    // A new plan, same workspace. A is readable now, and at work.
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'the smaller plan' }));
    s.w.down = null;
    s.work('A');
    await assert.rejects(f.d.dispatch('T1', 'worker', s.adapter), /still at work/);
    await assert.rejects(f.d.dispatch('T1', 'worker2', s.adapter), /still at work/, 'not in another session either');
    assert.equal(userSends(s, 'worker') + userSends(s, 'worker2'), 1, 'nothing was sent');
    s.finish('A');
    await f.d.dispatch('T1', 'worker2', s.adapter);
    assert.equal(userSends(s, 'worker2'), 1);
    assert.equal(
      f.d.get('attempt', a.id).writers.state,
      'quiet',
      'read whole and every writer finished: proven, closed'
    );
    const t = f.d.all('attempt').at(-1);
    s.w.messages.worker2.push({
      role: 'assistant',
      runId: t.runId,
      text: JSON.stringify({ taskId: 'T1', attemptId: t.id, status: 'reported_done', summary: 'ok' })
    });
    Object.assign(s.w.threads.worker2, { status: 'completed', activeRunId: null });
    await look();
    assert.equal(f.d.task('T1').state, 'reported_done');
    const before = s.shows('A') + s.shows('B');
    await f.d.dispatchReview('T1', 'review', s.adapter);
    assert.equal(s.shows('A') + s.shows('B'), before, 'the ordinary flow costs no extra read');
  } finally {
    f.cleanup();
  }
});

test('C1, §2: a single executor settled with --unverified while it still runs: no checks, no review and no replacement in another session until it ends', async () => {
  for (const as of ['finished', 'stopped'] as const) {
    const { f, s, a, look } = await start(2, false);
    try {
      await f.d.resolveAttempt(a.id, as, 'T3 would not open; I trust it', s.adapter, { unverified: true });
      if (as === 'finished') {
        await look();
        assert.equal(f.d.task('T1').checkEvidence, null, 'the checks wait while the executor writes');
        assert.match(f.d.task('T1').detail.join(' '), /still at work: .*The checks were not run/);
        await assert.rejects(f.d.dispatchReview('T1', 'review', s.adapter));
        assert.equal(s.w.messages.review.length, 0, 'no review of files still being written');
      } else {
        await assert.rejects(f.d.dispatch('T1', 'worker2', s.adapter), /still at work/);
        assert.equal(userSends(s, 'worker2'), 0, 'no second writer in another session');
      }
      s.report({});
      s.end();
      await look();
      if (as === 'finished') {
        assert.ok(f.d.task('T1').checkEvidence);
        await f.d.dispatchReview('T1', 'review', s.adapter);
        assert.equal(s.w.messages.review.length, 1);
      } else {
        await f.d.dispatch('T1', 'worker2', s.adapter);
        assert.equal(userSends(s, 'worker2'), 1);
      }
    } finally {
      f.cleanup();
    }
  }
  {
    // With a team: settled without reading T3, its sub-agent named 150 messages back. The next send makes the one long read the owner's
    // settlement skipped, and finds it at work.
    const { f, s, a } = await start();
    try {
      s.delegate('A');
      s.progress(150);
      s.report({ subagents: [] });
      s.end();
      await f.d.resolveAttempt(a.id, 'stopped', 'T3 would not open', s.adapter, { unverified: true });
      await assert.rejects(f.d.dispatch('T1', 'worker2', s.adapter), /still at work/);
      assert.equal(userSends(s, 'worker2'), 0);
      assert.deepEqual(f.d.get('attempt', a.id).kids, ['A']);
      s.finish('A');
      await f.d.dispatch('T1', 'worker2', s.adapter);
      assert.equal(userSends(s, 'worker2'), 1);
      assert.ok(['quiet', 'finished'].includes(f.d.get('attempt', a.id).writers.state), 'closed: not read again');
      const reads = s.w.calls.filter(c => c[1] === 'show' && c[2] === 'worker' && c[4] === '1000').length;
      assert.equal(reads, 1, 'one long read, at the first send after the settlement');
    } finally {
      f.cleanup();
    }
  }
  {
    // The same, but T3 does not answer that long read: the history was not searched, so the run stays open, and the next look finds A.
    const { f, s, a, look } = await start();
    try {
      s.delegate('A');
      s.progress(150);
      s.report({ subagents: [] });
      s.end();
      await f.d.resolveAttempt(a.id, 'stopped', 'T3 would not open', s.adapter, { unverified: true });
      s.w.down = /--messages (1000|400) /;
      await f.d.dispatch('T1', 'worker2', s.adapter);
      assert.equal(userSends(s, 'worker2'), 1, "nothing it can read is at work: the owner's word holds");
      assert.equal(f.d.get('attempt', a.id).writers, undefined, 'not searched: still open');
      const t = f.d.all('attempt').at(-1);
      s.w.messages.worker2.push({
        role: 'assistant',
        runId: t.runId,
        text: JSON.stringify({ taskId: 'T1', attemptId: t.id, status: 'reported_done', summary: 'ok' })
      });
      Object.assign(s.w.threads.worker2, { status: 'completed', activeRunId: null });
      s.w.down = null;
      await look();
      assert.equal(f.d.task('T1').checkEvidence, null, 'T3 answers again: A is found at work, and the checks wait');
      assert.ok(f.d.get('attempt', a.id).kids.includes('A'));
    } finally {
      f.cleanup();
    }
  }
});

// ---------------------------------------------------------------- C2. Partly malformed lists; an id only in a report
test('C2, §4: ["kid1", null] keeps kid1, which is read: the report waits and resolve is refused while it works; an id only in a report is read before a send', async () => {
  {
    const { f, s, a, look, later } = await start();
    try {
      s.kid('kid1', true);
      s.report({ subagents: ['kid1', null] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      assert.deepEqual(f.d.get('attempt', a.id).kids, ['kid1'], 'the readable id is kept');
      await assert.rejects(f.d.resolveAttempt(a.id, 'finished', 'looks done', s.adapter), /still active/);
      await assert.rejects(f.d.dispatch('T1', 'worker2', s.adapter));
      s.finish('kid1');
      await look();
      later();
      await look();
      assert.equal(f.d.task('T1').reason, 'subagents_unknown', 'the list is still not a list: not complete');
      assert.match(f.d.task('T1').detail.join(' '), /not a list of session ids/);
    } finally {
      f.cleanup();
    }
  }
  {
    // The owner settled the run without reading T3 (--unverified) before the coordinator had reported. Its report names K, which no line
    // names. Before the task goes out again K is read, not just stored.
    const { f, s, a } = await start();
    try {
      await f.d.resolveAttempt(a.id, 'stopped', 'the coordinator looked stuck', s.adapter, { unverified: true });
      s.kid('K', true);
      s.report({ subagents: ['K'] });
      s.end();
      await assert.rejects(f.d.dispatch('T1', 'worker2', s.adapter), /still at work/);
      assert.ok(s.shows('K') > 0, 'K was read');
      assert.equal(userSends(s, 'worker2'), 0);
      s.finish('K');
      await f.d.dispatch('T1', 'worker2', s.adapter);
      assert.equal(userSends(s, 'worker2'), 1);
    } finally {
      f.cleanup();
    }
  }
  {
    // The owner settled a turn that ended with no report while A could not be read (the record had read the run whole). T3 then woke the
    // coordinator, whose report names K2, which no line names. The ordinary look at the next send reads K2, not only stores it.
    const { f, s, a, look, later } = await start();
    try {
      s.delegate('A');
      s.end();
      s.w.down = /^thread show A /;
      await look();
      later();
      await look();
      assert.equal(f.d.task('T1').reason, 'ended_without_result');
      await f.d.resolveAttempt(a.id, 'stopped', 'I looked: nothing runs', s.adapter);
      assert.equal(f.d.get('attempt', a.id).history.state, 'complete');
      s.wake();
      s.kid('K2', true);
      s.report({ subagents: ['K2'] });
      s.end();
      await assert.rejects(f.d.dispatch('T1', 'worker2', s.adapter), /still at work/);
      assert.ok(s.shows('K2') > 0);
      assert.equal(userSends(s, 'worker2'), 0);
    } finally {
      f.cleanup();
    }
  }
});

// ---------------------------------------------------------------- C3. resolve after another run in the coordinator's session
test('C3, §2: the user started another run in the coordinator\'s session: the known sub-agent is still read, and "platform" only when proven', async () => {
  for (const team of [true, false]) {
    const { f, s, a, look } = await start(2, team),
      label = team ? 'with a team' : 'no team, a sub-agent known';
    try {
      s.delegate('K');
      await look();
      assert.deepEqual(f.d.get('attempt', a.id).kids, ['K'], label);
      s.end();
      s.userRun();
      await look();
      assert.equal(f.d.task('T1').reason, 'newer_or_missing_run', label);
      for (const as of ['stopped', 'finished'] as const)
        await assert.rejects(
          f.d.resolveAttempt(a.id, as, 'the coordinator moved on', s.adapter),
          /still active/,
          `${label}: K works`
        );
      assert.equal(f.d.get('attempt', a.id).state, 'running');
      s.finish('K');
      const r = await f.d.resolveAttempt(a.id, 'stopped', 'K is done', s.adapter);
      assert.deepEqual(
        [r.resolution.verified, r.resolution.basis],
        [false, 'owner'],
        `${label}: T3 did not show the run to its end; the owner decided`
      );
      assert.match(r.resolution.unreadSubagents.join(' '), /another run started in the coordinator session/);
      // The next send looks at that run once more: its history was searched and K is read finished, so it is closed and not read again.
      await f.d.dispatch('T1', 'worker2', s.adapter);
      assert.equal(f.d.get('attempt', a.id).writers?.state, 'finished', label);
      const readsOfK = s.shows('K');
      const t = f.d.all('attempt').at(-1);
      s.w.messages.worker2.push({
        role: 'assistant',
        runId: t.runId,
        text: JSON.stringify({ taskId: 'T1', attemptId: t.id, status: 'reported_done', summary: 'ok', subagents: [] })
      });
      Object.assign(s.w.threads.worker2, { status: 'completed', activeRunId: null });
      await look();
      await f.d.dispatchReview('T1', 'review', s.adapter);
      assert.equal(s.shows('K'), readsOfK, `${label}: closed, not read again`);
    } finally {
      f.cleanup();
    }
  }
  {
    // The same, but K cannot be read when the owner settles. Work goes on while it stays unreadable; once T3 shows it at work, the next send waits.
    const { f, s, a, look } = await start();
    try {
      s.delegate('K');
      await look();
      s.end();
      s.userRun();
      await look();
      s.w.down = /^thread show K /;
      const r = await f.d.resolveAttempt(a.id, 'stopped', 'K cannot be opened', s.adapter);
      assert.match(r.resolution.unreadSubagents.join(' '), /K could not be read/);
      await f.d.dispatch('T1', 'worker2', s.adapter);
      assert.equal(f.d.get('attempt', a.id).writers, undefined, 'K could not be read: the run stays open');
      const t = f.d.all('attempt').at(-1);
      s.w.messages.worker2.push({
        role: 'assistant',
        runId: t.runId,
        text: JSON.stringify({ taskId: 'T1', attemptId: t.id, status: 'reported_done', summary: 'ok', subagents: [] })
      });
      Object.assign(s.w.threads.worker2, { status: 'completed', activeRunId: null });
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
      s.w.down = null;
      s.work('K');
      await assert.rejects(f.d.dispatchReview('T1', 'review', s.adapter), /still at work/);
      assert.equal(s.w.messages.review.length, 0);
    } finally {
      f.cleanup();
    }
  }
});

test('C3: a run with no team that started sub-agents anyway is proven like one with a team: one named early is found by the long read', async () => {
  const { f, s, a, look } = await start(2, false);
  try {
    // A is named first and is still at work; 150 messages later K is named while the record looks; K finishes; the report says nothing.
    s.delegate('A');
    s.progress(150);
    s.delegate('K');
    await look();
    assert.deepEqual(f.d.get('attempt', a.id).kids, ['K']);
    s.finish('K');
    s.report({});
    s.end();
    await look();
    assert.equal(f.d.task('T1').state, 'running', 'not taken while A works');
    assert.ok(f.d.get('attempt', a.id).kids.includes('A'), 'the long read found A');
    s.finish('A');
    await look();
    assert.equal(f.d.task('T1').state, 'reported_done');
  } finally {
    f.cleanup();
  }
});

// ---------------------------------------------------------------- C4. Sub-agents T3 lists under the coordinator
test('C4, §3: a sub-agent T3 lists under the coordinator is kept with the run, working or asking, named or not', async () => {
  {
    // Seen in the list while the coordinator runs, working, never named; the coordinator reports [].
    const { f, s, a, look } = await start();
    try {
      s.kid('L', true);
      s.w.listed = ['L'];
      await look();
      assert.deepEqual(f.d.get('attempt', a.id).kids, ['L'], 'kept, although it asks nothing');
      s.w.listed = [];
      s.report({ subagents: [] });
      s.end();
      await look();
      assert.equal(f.d.task('T1').state, 'running');
      assert.equal(f.d.all('evidence').length, 0);
      await assert.rejects(f.d.dispatch('T2', null, s.adapter));
      s.finish('L');
      await look();
      assert.equal(f.d.task('T1').state, 'reported_done');
    } finally {
      f.cleanup();
    }
  }
  {
    // The first look comes after the coordinator ended with [] while the listed sub-agent asks the owner.
    const { f, s, look } = await start();
    try {
      s.kid('L', true, { pendingRequestCount: 1, itemCount: 9 });
      s.w.listed = ['L'];
      s.report({ subagents: [] });
      s.end();
      await look();
      assert.deepEqual([f.d.task('T1').state, f.d.task('T1').reason], ['blocked_external', 'input_required']);
      assert.deepEqual(f.d.task('T1').askingIn, ['L']);
      assert.equal(f.d.all('evidence').length, 0);
    } finally {
      f.cleanup();
    }
  }
});

// ---------------------------------------------------------------- C5. The proof rests on the attempt's own dispatch message
test('C5: another user message that carries the run id is not the dispatch message; a sub-agent named 1100 messages ago is not missed', async () => {
  const { f, s, look, later } = await start();
  try {
    s.delegate('A');
    s.progress(1100);
    s.w.messages.worker.push({ role: 'user', runId: s.w.threads.worker.latestRunId, text: 'keep going, and be quick' });
    s.progress(20);
    s.report({ subagents: [] });
    s.end();
    await look();
    await look();
    assert.equal(f.d.task('T1').state, 'running', 'not proven: the report waits');
    assert.equal(f.d.all('evidence').length, 0);
    later();
    await look();
    assert.equal(f.d.task('T1').reason, 'subagents_unknown');
    assert.match(f.d.task('T1').detail.join(' '), /longer than T3 lets the record read/);
  } finally {
    f.cleanup();
  }
});

// ---------------------------------------------------------------- C6. Upgrade from 0.7.0, on records 0.7.0 itself wrote
test('C6: records written by the 0.7.0 engine itself: an "unknown" it stamped at a send is read again; a question it recorded is not alerted twice', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-from-070-'))),
    project = join(dir, 'project'),
    manager = join(dir, 'manager');
  mkdirSync(project);
  mkdirSync(manager);
  try {
    const engine = join(root, 'tests', 'fixtures', 'director-0.7.0', 'director.ts');
    const code = `import { Director } from ${JSON.stringify(engine)};
const [dir, project, manager] = ${JSON.stringify([dir, project, manager])};
const plan = (ids) => ({ title: 'made by 0.7.0', maxRuns: 20, maxRepairs: 2, allowedModels: ['approved-model', 'approved-review'], tasks: ids.map((id, i) => ({ id, goal: 'g', dependsOn: i ? [ids[i - 1]] : [], criteria: ['AC1'], checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }] })) });
async function make(name, script) {
  const d = new Director(dir + '/' + name + '.sqlite'), obs = new Map(), sends = []; let n = 0, clock = Date.now(); d.now = () => clock;
  const ad = { async inspect(id) { return { threadId: id, projectId: id === 'manager' ? 'm' : 'p', environmentId: 'env', workspace: id === 'manager' ? manager : project, status: 'completed', model: id === 'review' ? 'approved-review' : 'approved-model', archived: false, hasLiveChildren: false }; },
    async send(threadId, prompt) { const runId = 'run:thread:' + threadId + ':ordinal:' + (++n); sends.push({ threadId, prompt, runId }); obs.set(runId, { runId, status: 'running', hasLiveChildren: false }); return { runId, threadId }; },
    async observe(_t, runId) { return obs.get(runId) ?? { runId, status: 'unknown', hasLiveChildren: null }; }, async reconcile() { return null; } };
  d.bind({ environmentId: 'env', projectId: 'p', root: project, manager: { threadId: 'manager', projectId: 'm', workspace: manager }, sessions: [{ threadId: 'worker', projectId: 'p', workspace: project, role: 'executor', model: 'approved-model' }, { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer', model: 'approved-review' }] });
  d.setHome(dir); d.setTeam({ subagents: { text: 'helpers chosen on 0.7.0' } }, 'كما اخترته على 0.7.0');
  try { await script(d, ad, obs, sends, (ms) => { clock += ms; }); } finally { d.close(); }
}
const contract = (s) => JSON.parse(s.prompt.split('\\n')[2]);
// A: T1's run named K, which could not be read; the owner settled it; T1 went out again and 0.7.0 stamped the first run "unknown" at that send.
await make('settled', async (d, ad, obs, sends, pass) => { d.approve(d.setPlan(plan(['T1', 'T2']))); await d.dispatch('T1', null, ad); let s = sends.at(-1), c = contract(s);
  obs.set(s.runId, { runId: s.runId, status: 'completed', hasLiveChildren: false, history: 'complete', subagents: ['K'], subagentsUnknown: ['sub-agent session K could not be read'], result: { taskId: 'T1', attemptId: c.attemptId, status: 'reported_done', subagents: ['K'] } });
  await d.tick(ad, { collect: true, notify: 'none' }); pass(d.stallMs + 1); await d.tick(ad, { collect: true, notify: 'none' });
  if (d.task('T1').reason !== 'subagents_unknown') throw new Error('0.7.0 did not stop: ' + d.task('T1').reason);
  await d.resolveAttempt(c.attemptId, 'stopped', 'K could not be opened; I let it go', ad); await d.dispatch('T1', null, ad); s = sends.at(-1); c = contract(s);
  obs.set(s.runId, { runId: s.runId, status: 'completed', hasLiveChildren: false, history: 'complete', result: { taskId: 'T1', attemptId: c.attemptId, status: 'reported_done', subagents: [] } });
  await d.tick(ad, { collect: true, notify: 'none' }); if (d.task('T1').state !== 'reported_done' || !d.task('T1').checkEvidence) throw new Error('0.7.0 did not take the second run: ' + d.task('T1').state); });
// B: a sub-agent asking the owner, recorded by 0.7.0.
await make('asking', async (d, ad, obs, sends) => { d.approve(d.setPlan(plan(['T1', 'T2']))); await d.dispatch('T1', null, ad); const s = sends.at(-1);
  obs.set(s.runId, { runId: s.runId, status: 'waiting', hasLiveChildren: true, reason: 'input_required', detail: ['sub-agent session K (helper K) is waiting for the owner'], asking: ['K'], waitMark: 4 });
  await d.tick(ad, { notify: 'none' }); if (d.task('T1').reason !== 'input_required') throw new Error('0.7.0 did not record the question'); });
console.log('written');`;
    const made = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', code],
      { encoding: 'utf8' }
    );
    assert.equal(made.status, 0, made.stderr);
    assert.match(made.stdout, /written/);
    // A: the run 0.7.0 marked "unknown" at a send is a writer not proven finished. K is readable now, and at work: the review is refused.
    let d = new Director(join(dir, 'settled.sqlite'));
    try {
      const first = d.all('attempt').find((x: any) => x.kind === 'execute' && x.resolution);
      assert.equal(first.writers.state, 'unknown');
      assert.equal(first.writers.by, 'send');
      const ad = new RemoteBoundary(project, manager),
        kWorks = { value: true },
        seen: string[] = [];
      const plain = ad.observe.bind(ad);
      ad.observe = async (t: string, runId: string, known: string[] = [], o?: any) => {
        if (runId !== first.runId) return plain(t, runId);
        seen.push(runId);
        return kWorks.value
          ? ({ runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ['K'] } as any)
          : ({ runId, status: 'completed', hasLiveChildren: false, history: 'complete', subagents: ['K'] } as any);
      };
      await assert.rejects(d.dispatchReview('T1', 'review', ad), /still at work/);
      assert.equal(ad.sends.length, 0);
      assert.equal(seen.length, 1);
      kWorks.value = false;
      await d.dispatchReview('T1', 'review', ad);
      assert.equal(ad.sends.length, 1);
      assert.equal(d.get('attempt', first.id).writers.state, 'quiet');
    } finally {
      d.close();
    }
    // B: the question 0.7.0 recorded is the baseline: no second alert for it. The coordinator then asks too: a new question, its session named.
    d = new Director(join(dir, 'asking.sqlite'));
    try {
      const a = d.all('attempt').at(-1),
        ad = new RemoteBoundary(project, manager);
      assert.equal(alerts(d).length, 1);
      assert.equal(a.asked, undefined);
      const see = (o: any) => {
        ad.observations.set(a.runId, {
          runId: a.runId,
          status: 'waiting',
          hasLiveChildren: true,
          reason: 'input_required',
          ...o
        } as any);
        return d.tick(ad, { notify: 'none' });
      };
      // By the first look of this version the coordinator has opened its own request too: K's is the one on record, the coordinator's is new.
      const both = {
        detail: [
          'the coordinator session worker is waiting for the owner',
          'sub-agent session K (helper K) is waiting for the owner'
        ],
        asking: ['worker', 'K'],
        questions: [{ session: 'worker' }, { session: 'K', mark: 4 }]
      };
      await see(both);
      await see(both);
      assert.equal(alerts(d).length, 2, "K's question is not told again");
      assert.deepEqual(alerts(d)[1].askingIn, ['worker']);
      assert.deepEqual(alerts(d)[1].detail, ['the coordinator session worker is waiting for the owner']);
    } finally {
      d.close();
    }
    // The fixture is the 0.7.0 engine as released.
    const sums = readFileSync(join(root, 'tests', 'fixtures', 'director-0.7.0', 'SHA256SUMS'), 'utf8');
    assert.match(sums, /^777ea064969c57ac51ec5479ad137068d3a06e85dd9e992304da5128c55b0a5b {2}director\.ts$/m);
    assert.match(text('CHANGELOG.md'), /0\.7\.0 is now the supported upgrade point/); // since the README split: the version history is in CHANGELOG.md
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------- D. Small things from the live trial
test('D1: a manager command that meets `instance busy` waits a few seconds and tries again before it fails', async () => {
  const { l, state, read } = managed(false);
  try {
    // Another process (as the relay does every few seconds) holds the record for 1.5 seconds.
    const holder = spawn(
      process.execPath,
      [
        '--no-warnings',
        '-e',
        `const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(${JSON.stringify(state)});db.exec('PRAGMA busy_timeout=2000');
      db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid,'holder');console.log('held');setTimeout(()=>{db.prepare("DELETE FROM lease WHERE token='holder'").run();db.close();},1500);`
      ],
      { stdio: ['ignore', 'pipe', 'inherit'] }
    );
    await new Promise<void>(r =>
      holder.stdout!.on('data', (b: Buffer) => {
        if (String(b).includes('held')) r();
      })
    );
    const done = await new Promise<{ status: number | null; stderr: string }>(r => {
      const p = spawn(join(l.mgr, 'director'), ['dispatch', '--task', 'T1'], {
        env: { ...process.env, T3_BIN: join(l.root, 't3'), FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' }
      });
      let err = '';
      p.stderr.on('data', (b: Buffer) => {
        err += b;
      });
      p.on('close', status => r({ status, stderr: err }));
    });
    assert.equal(done.status, 0, done.stderr);
    assert.doesNotMatch(done.stderr, /instance busy/);
    assert.equal(
      read(d => d.all('attempt').length),
      1,
      'the dispatch went out once'
    );
  } finally {
    l.cleanup();
  }
});

test("D2: the install script refuses while a manager's lease is held or a row cannot be read, and compares skills after install", () => {
  const install = join(root, 'docs', 'install', 'install-0.13.10.sh');
  assert.ok(existsSync(install), 'docs/install/install-0.13.10.sh');
  const sh = readFileSync(install, 'utf8');
  assert.match(sh, /^TARGET="0\.13\.10"$/m);
  assert.match(sh, /^HERE="\$\{PD_HERE:-/m);
  assert.match(sh, /diff -r "\$PKG\/skills" "\$S\/skills"/);
  const order = [
    '== 2. The managers, read only',
    '== 3. Patch a copy and test it',
    '== 4. The managers again',
    '== 5. Back up, then patch the installed package',
    '== 6. Refresh the managers'
  ].map(x => sh.indexOf(x));
  assert.ok(
    order.every((x, i) => x > 0 && (i === 0 || x > order[i - 1])),
    'the staged order is kept'
  );
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-preinstall-'))),
    m = join(dir, 'm'),
    state = join(m, 'instance', 'state.sqlite');
  try {
    mkdirSync(join(m, 'instance'), { recursive: true });
    writeFileSync(join(m, 'director'), '#!/bin/sh\n');
    new Director(state).close();
    const check = () =>
      spawnSync(process.execPath, ['--no-warnings', join(root, 'docs', 'install', 'preinstall-check.mjs'), m], {
        encoding: 'utf8',
        env: { ...process.env, PD_LEASE_WAIT_MS: '600' }
      });
    assert.equal(check().status, 0, 'nothing in flight');
    // A command holds the lease (a dispatch waiting on T3 before it records the attempt): refused.
    const db = new DatabaseSync(state);
    db.prepare('INSERT INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, 'mine');
    let r = check();
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stdout, /holds this manager's record/);
    db.exec('DELETE FROM lease');
    assert.equal(check().status, 0);
    // A row that cannot be read: refused, and named.
    db.prepare("INSERT INTO records(kind,id,value) VALUES('attempt','broken','{not json')").run();
    db.close();
    r = check();
    assert.equal(r.status, 3, r.stdout);
    assert.match(r.stdout, /attempt broken cannot be read/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
