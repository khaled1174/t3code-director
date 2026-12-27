// v0.17.0: the interface. Every record here is invented. What is tested is what the page is given (the shaping of each screen, what waits
// for the owner case by case), that nothing is ever written, the server's refusals and headers, the snapshot, and that a text an agent
// wrote can never become markup.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import { createServer } from 'node:http';
import { connect } from 'node:net';
import {
  mkdtempSync,
  mkdirSync,
  rmSync,
  readdirSync,
  readFileSync,
  writeFileSync,
  realpathSync,
  existsSync,
  copyFileSync,
  renameSync,
  symlinkSync,
  statSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../src/director.ts';
import { EXIT } from '../src/tell.ts';
import { EXIT_EN, exitPair, FONTS, WORDS_FOR } from '../src/view.ts';
import { plan } from './helpers.ts';
import {
  projectsOf,
  refresh,
  shapeHome,
  shapeProject,
  shapePlan,
  shapeTask,
  bundle,
  snapshot,
  snapshotHtml,
  serve,
  split,
  locate,
  PROMPT_MAX,
  DEFAULT_PORT
} from '../src/view.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const chat = { via: 'chat' as const, said: 'نعم' };
const T0 = Date.parse('2030-03-01T08:00:00.000Z');
const at = (min: number) => new Date(T0 + min * 60000).toISOString();
const NOW = T0 + 600 * 60000;

/** A manager folder with its record in instance/, beside a project folder. */
function manager(name = 'mgr') {
  const root = mkdtempSync(join(realpathSync(tmpdir()), 'director-view-')),
    folder = join(root, name),
    project = join(root, 'project');
  mkdirSync(join(folder, 'instance'), { recursive: true });
  mkdirSync(project);
  const file = join(folder, 'instance', 'state.sqlite'),
    d = new Director(file);
  d.bind({
    environmentId: 'env',
    projectId: 'p',
    root: project,
    manager: { threadId: 'manager', projectId: 'm', workspace: folder },
    sessions: [
      { threadId: 'worker', projectId: 'p', workspace: project, role: 'executor' as const, model: 'model-a' },
      { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer' as const, model: 'model-b' }
    ]
  });
  d.setHome(join(folder, 'instance'));
  let open = true;
  return {
    root,
    folder,
    project,
    file,
    d,
    close() {
      if (open) d.close();
      open = false;
    },
    cleanup() {
      this.close();
      rmSync(root, { recursive: true, force: true });
    }
  };
}
type M = ReturnType<typeof manager>;
/** An event at a chosen time. The engine writes its own events at the real time: the last one of this type it wrote is given the time (and the fields) instead of a second one. */
function ev(m: M, type: string, time: string, data: any = {}) {
  const own = m.d
    .all('event')
    .filter(e => e.type === type && !String(e.time).startsWith('2030-'))
    .at(-1);
  if (own) m.d.put('event', own.id, { ...own, ...data, time });
  else m.d.put('event', `${type}:${time}`, { id: `${type}:${time}`, type, time, ...data });
}
const note = (m: M, id: string, v: any) => m.d.put('inbox', id, { id, ...v });
/** A run as the engine keeps it. `end` is writers.at; left out, the record has no end for it. */
function run(
  m: M,
  id: string,
  hash: string,
  taskId: string,
  kind: string,
  start: string,
  end: string | null,
  more: any = {}
) {
  m.d.put('attempt', id, {
    id,
    planHash: hash,
    taskId,
    threadId: kind === 'review' ? 'review' : 'worker',
    kind,
    marker: 'm',
    prompt: `prompt of ${id}`,
    state: 'terminal',
    outcome: 'completed',
    createdAt: start,
    ...(end ? { writers: { state: 'quiet', at: end, by: 'gate' } } : {}),
    ...more
  });
}
const setTask = (m: M, hash: string, id: string, over: any) =>
  m.d.put('task', `${hash}:${id}`, { ...m.d.get('task', `${hash}:${id}`), ...over });
const look = (ms: M[], o: any = { trust: true }) => {
  const ps = projectsOf(
    ms.map(m => m.folder),
    o
  );
  for (const p of ps) refresh(p);
  return ps;
};
const done = (ps: any[]) => ps.forEach(p => p.reader?.close());
/** The record's own texts of a wait, joined: what the page shows under its title. */
const body = (w: any): string => w.body.map((x: any) => x.text).join('\n');
/** One approved plan of two tasks with a first round on T1: an execution, its checks, a review that asked for a fix. */
function working(m: M, tasks = 2) {
  const h = m.d.setPlan(plan(tasks));
  ev(m, 'plan_prepared', at(0), { hash: h });
  m.d.approve(h, chat);
  ev(m, 'plan_approved', at(10), { hash: h, via: 'chat', ownerSaid: 'نعم، ابدأ' });
  run(m, 'a1', h, 'T1', 'execute', at(11), at(41));
  note(m, 'a1:r', { attemptId: 'a1', taskId: 'T1', type: 'reported_done', planHash: h, time: at(41) });
  note(m, 'a1:e', { attemptId: 'a1', taskId: 'T1', type: 'evidence_ready', planHash: h, time: at(42) });
  m.d.put('evidence', 'ev1', {
    id: 'ev1',
    taskId: 'T1',
    attemptId: 'a1',
    passed: true,
    sourceHash: 's',
    manifest: { files: Array.from({ length: 500 }, (_, i) => ({ path: `NEVER-READ-${i}` })) },
    results: [
      { id: 'AC1', exitCode: 0, timedOut: false, stdout: 'x'.repeat(5000) + 'END-OF-OUTPUT', stderr: '', ms: 700 }
    ]
  });
  run(m, 'a2', h, 'T1', 'review', at(43), at(50));
  note(m, 'a2', { attemptId: 'a2', taskId: 'T1', type: 'needs_fix', planHash: h, time: at(50) });
  return h;
}

test('home: a working project says its plan, what runs, the relay and where the time went; nothing waits', () => {
  const m = manager('alpha');
  try {
    const h = working(m);
    run(m, 'a3', h, 'T1', 'execute', at(60), null, { state: 'running', outcome: undefined });
    writeFileSync(
      join(dirname(m.file), 'relay.json'),
      JSON.stringify({ pid: process.pid, startedAt: at(11), by: 'launchd' })
    );
    const ps = look([m]),
      home = shapeHome(ps, NOW),
      p = home.projects[0];
    assert.equal(p.state, 'ok');
    assert.equal(p.slug, 'alpha');
    assert.equal(p.name, 'project');
    assert.equal(p.plan.state, 'running');
    assert.deepEqual([p.plan.done, p.plan.total], [0, 2]);
    assert.deepEqual(
      p.running.map((r: any) => [r.taskId, r.kind, r.role, r.model, r.since]),
      [['T1', 'execute', 'executor', 'model-a', at(60)]]
    );
    assert.deepEqual(p.relay, { state: 'alive', pid: process.pid, by: 'launchd', startedAt: at(11), needed: true });
    assert.deepEqual(p.waits, []);
    assert.equal(p.idle, null, 'a run is in flight');
    // The plan was shown at 0 and approved at 10: ten minutes are named as waiting for the owner's approval, and only those.
    assert.equal(p.plan.split.totals['owner:plan'], 10 * 60000);
    assert.equal(p.plan.split.totals.checks, 60000);
    assert.equal(p.plan.split.totals.work, (30 + 7 + 540) * 60000, 'the runs, the open one up to now');
    assert.equal(p.plan.split.totals.other, (1 + 1 + 10) * 60000, 'what the record does not explain');
    assert.equal(p.stage, null, 'no main plan: said as none, not invented');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('home: an approved plan with nothing in flight and nothing for the owner is said to stand still, since the last work', () => {
  const m = manager();
  try {
    working(m);
    const ps = look([m]),
      p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual(p.running, []);
    assert.deepEqual(p.idle, { since: at(50) });
    assert.deepEqual(p.relay, { state: 'off', needed: true });
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('the relay: one found dead marks the stretch since the last send, and the run that ended in it', () => {
  const m = manager();
  try {
    const h = working(m);
    // The relay started at 55, a run was sent at 60, and at 270 a command found the relay dead and saw the run over.
    run(m, 'a3', h, 'T1', 'execute', at(60), at(269));
    ev(m, 'relay_died', at(270), { pid: 4242, startedAt: at(55), foundAt: at(270) });
    writeFileSync(join(dirname(m.file), 'relay.json'), JSON.stringify({ pid: 2 ** 22 + 12345, startedAt: at(271) }));
    const ps = look([m]),
      key = shapeProject(ps[0], NOW).plans[0].key,
      pl = shapePlan(ps[0], key, NOW),
      blind = pl.items.find((i: any) => i.type === 'blind' && i.foundAt),
      r = pl.items.find((i: any) => i.id === 'a3');
    assert.deepEqual([blind.a, blind.b, blind.pid, blind.startedAt], [T0 + 60 * 60000, T0 + 270 * 60000, 4242, at(55)]);
    assert.deepEqual(r.unwatched, { from: T0 + 60 * 60000, to: T0 + 270 * 60000, pid: 4242 });
    assert.equal(
      pl.items.find((i: any) => i.id === 'a1').unwatched,
      null,
      'a run that ended before that relay started'
    );
    assert.equal(pl.plan.split.totals.unwatched, 209 * 60000, 'its time is not counted as work the engine watched');
    assert.equal(shapeTask(ps[0], key, 'T1', NOW).rounds[1].runs[0].unwatched.to, T0 + 270 * 60000);
    // And the relay on file now is dead too: the page says so, and that it is needed.
    assert.equal(shapeHome(ps, NOW).projects[0].relay.state, 'dead');
    assert.ok(pl.items.some((i: any) => i.id === 'blind:now' && i.b === null));
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a run with no end on record has none on the page; an older record that kept no gate time ends where its result was recorded', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(1));
    m.d.approve(h, chat);
    // As 0.13.0 and before left it: no writers, no planHash on the events, no plan_prepared.
    m.d.db.prepare("DELETE FROM records WHERE kind='event' AND json_extract(value,'$.type')='plan_prepared'").run();
    ev(m, 'plan_approved', at(1), { hash: h });
    run(m, 'o1', h, 'T1', 'execute', at(2), null);
    note(m, 'o1:r', { attemptId: 'o1', taskId: 'T1', type: 'reported_done', time: at(9) });
    run(m, 'o2', h, 'T1', 'review', at(10), null);
    const ps = look([m]),
      key = shapeProject(ps[0], NOW).plans[0].key,
      pl = shapePlan(ps[0], key, NOW),
      [x, y] = ['o1', 'o2'].map(id => pl.items.find((i: any) => i.id === id));
    assert.deepEqual([x.b, x.endBy], [T0 + 9 * 60000, 'result']);
    assert.deepEqual([y.b, y.endBy, y.running], [null, null, false], 'no end is drawn and none is guessed');
    assert.ok(!('access' in x), 'a record that never kept the access says nothing of it');
    assert.equal(pl.plan.prepared, null);
    const t = shapeTask(ps[0], key, 'T1', NOW);
    assert.equal(t.rounds[0].runs[0].resultKept, false);
    assert.equal(t.changed, null);
    assert.ok(!('changedAll' in t));
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('what waits for the owner: a main plan, a plan, an addition, a pause, each with since when and the words to say', () => {
  const m = manager();
  try {
    m.d.setMainPlan({
      title: 'Stages',
      source: 'SPEC',
      departures: 'none',
      stages: [{ id: 'S1', title: 'First', usable: 'none', exit: 'done' }]
    });
    ev(m, 'main_plan_prepared', at(1), { hash: m.d.mainPlanDraft()!.hash });
    let ps = look([m]),
      w = shapeHome(ps, NOW).projects[0].waits;
    assert.deepEqual(
      w.map((x: any) => [x.kind, x.since, x.say[0].ar, x.say[0].en]),
      [['main_plan', at(1), 'موافق على الخطة الرئيسية', 'I approve the main plan']]
    );
    done(ps);
    m.d.approveMainPlan(m.d.mainPlanDraft()!.hash, chat);
    const h = m.d.setPlan({ ...plan(1), stage: { id: 'S1', closes: 'all of it' } });
    ev(m, 'plan_prepared', at(5), { hash: h });
    ps = look([m]);
    w = shapeHome(ps, NOW).projects[0].waits;
    assert.deepEqual(
      w.map((x: any) => [x.kind, x.tier, x.since, body(x), x.planKey]),
      [['plan', 'owner', at(5), 'approved work', h.slice(0, 12)]]
    );
    assert.equal(shapeHome(ps, NOW).projects[0].plan.state, 'draft');
    done(ps);
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(6), { hash: h });
    m.d.pause();
    ps = look([m]);
    w = shapeHome(ps, NOW).projects[0].waits;
    assert.deepEqual(
      w.map((x: any) => [x.kind, x.say.map((y: any) => y.ar)]),
      [['paused', ['استأنف']]]
    );
    done(ps);
    m.d.resume();
    setTask(m, h, 'T1', { state: 'verified_done' });
    const am = m.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'more', criteria: ['c'], checks: [] }] });
    ev(m, 'amendment_prepared', at(30), { hash: am, added: ['T2'] });
    ps = look([m]);
    w = shapeHome(ps, NOW).projects[0].waits;
    assert.deepEqual(
      w.map((x: any) => [x.kind, x.since]),
      [['amendment', at(30)]],
      'the addition waits; the plan is not said to be complete beside it'
    );
    assert.match(w[0].title.ar, /T2/);
    assert.match(w[0].title.en, /An addition to the plan waits for your approval: T2/);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('what waits for the owner: a stopped task, by reason, with the exit the report gives; the manager moves first on what a retry settles', () => {
  const m = manager();
  try {
    const h = working(m, 5);
    m.d.put('evidence', 'ev1', {
      id: 'ev1',
      taskId: 'T1',
      attemptId: 'a1',
      passed: true,
      sourceHash: 's',
      results: []
    });
    setTask(m, h, 'T1', {
      state: 'awaiting_owner',
      reason: 'repair_limit',
      lastFail: { by: 'review', sound: true, evidenceId: 'ev1', sourceHash: 's' },
      quiescent: true
    });
    setTask(m, h, 'T2', {
      state: 'awaiting_owner',
      reason: 'repair_limit',
      lastFail: { by: 'checks' },
      quiescent: true
    });
    setTask(m, h, 'T3', { state: 'blocked_external', reason: 'quota', quiescent: true });
    setTask(m, h, 'T4', {
      state: 'blocked_external',
      reason: 'Which of the two formats does the owner want?',
      quiescent: true
    });
    setTask(m, h, 'T5', { state: 'blocked_external', reason: 'input_required', quiescent: false });
    note(m, 'n1', { taskId: 'T1', type: 'awaiting_owner', reason: 'repair_limit', planHash: h, time: at(55) });
    const ps = look([m]),
      p = shapeHome(ps, NOW).projects[0],
      by = (id: string) => [...p.waits, ...p.stops].find((x: any) => x.taskId === id);
    assert.deepEqual(
      p.waits.map((x: any) => x.taskId),
      ['T1', 'T2', 'T5']
    );
    assert.deepEqual(
      p.stops.map((x: any) => x.taskId),
      ['T3', 'T4']
    );
    assert.equal(by('T1').since, at(55));
    assert.deepEqual(
      by('T1').say.map((x: any) => [x.ar, x.en]),
      [
        ['اقبل T1 كما هي', 'Accept T1 as it is'],
        ['ألغِ الخطة', 'Abandon the plan']
      ],
      'each one sentence, with no quotation marks around it'
    );
    assert.match(by('T1').say[0].note.en, /finding stays on record/);
    assert.equal(
      by('T1').exit.ar,
      EXIT.repair_limit_acceptable.replace('ID', 'T1'),
      'the engine’s own answer, not a second one'
    );
    assert.deepEqual(
      by('T2').say.map((x: any) => x.en),
      ['Abandon the plan'],
      'accept is not offered when the checks failed'
    );
    assert.deepEqual(by('T2').exit, { ar: EXIT.repair_limit, en: EXIT_EN.repair_limit });
    assert.equal(by('T2').since, null, 'a moment that is not on record is not made up');
    assert.deepEqual(by('T3').exit, {
      ar: EXIT.quota.replace('ID', 'T3'),
      en: 'retry --task T3 once the quota is back'
    });
    assert.deepEqual([by('T3').does, by('T3').say], [[], []], 'nothing is his to do or say: it is the manager’s move');
    assert.match(by('T3').hint.en, /The manager’s move: it retries/);
    assert.equal(body(by('T4')), 'Which of the two formats does the owner want?');
    assert.deepEqual(by('T4').exit, { ar: 'retry --task T4', en: 'retry --task T4' });
    assert.match(by('T4').title.en, /^T4: stopped, and this is what the agent said$/);
    assert.deepEqual(by('T5').say, [], 'an answer in the T3 session is something he does, not words to the manager');
    assert.match(by('T5').does[0].en, /Open the agent’s session in T3 and answer/);
    assert.match(by('T5').does[0].ar, /T3/);
    assert.equal(p.idle, null, 'something waits, so the standstill has a name');
    // The plan screen names the same stop on the task, and the task screen carries the whole of it.
    const key = p.plan.key;
    assert.equal(shapePlan(ps[0], key, NOW).tasks[0].wait.tier, 'owner');
    assert.deepEqual(shapeTask(ps[0], key, 'T1', NOW).wait.exit, by('T1').exit);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('what waits for the owner: a delivery stop, runs that cannot cover the plan, and a finished plan whose merge and stage are the owner’s', () => {
  const m = manager();
  try {
    m.d.approveMainPlan(
      m.d.setMainPlan({
        title: 'Stages',
        source: 'SPEC',
        departures: 'none',
        stages: [{ id: 'S1', title: 'First', usable: 'none', exit: 'the report is printed' }]
      }),
      chat
    );
    const h = m.d.setPlan({ ...plan(2), maxRuns: 2, stage: { id: 'S1', closes: 'all' } });
    m.d.approve(h, chat);
    // The project folder of this test is not a repository, so the delivery is put on record as an approved plan would have it.
    m.d.put('plan', 'main', { hash: h, spec: { ...m.d.get('plan').spec, delivery: { mode: 'branch' } } });
    ev(m, 'plan_approved', at(1), { hash: h });
    run(m, 'r1', h, 'T1', 'execute', at(2), at(3));
    run(m, 'r2', h, 'T1', 'review', at(4), at(5));
    m.d.put('delivery', h, {
      root: h,
      mode: 'branch',
      branch: 'director/x',
      base: 'main',
      state: 'active',
      tasks: {},
      blocked: { cause: 'dirty', detail: ['the project has changes nobody made here'], at: at(6) }
    });
    let ps = look([m]),
      w = shapeHome(ps, NOW).projects[0].waits;
    assert.deepEqual(
      w.map((x: any) => [x.kind, x.since]),
      [
        ['delivery', at(6)],
        ['runs', null]
      ]
    );
    assert.deepEqual(w[0].exit, { ar: EXIT.delivery_blocked, en: EXIT_EN.delivery_blocked });
    assert.match(body(w[0]), /nobody made here/);
    assert.deepEqual(
      w[0].does.map((x: any) => x.en),
      ['Fix the cause yourself, in the repository']
    );
    assert.deepEqual(
      w[0].say.map((x: any) => x.en),
      ['Go on with the delivery']
    );
    assert.match(w[1].title.ar, /الباقي 0 من 2، والمطلوب 4/);
    assert.match(w[1].title.en, /0 of 2 left, 4 needed/);
    assert.deepEqual(
      w[1].say.map((x: any) => x.ar),
      ['ألغِ الخطة'],
      'with none left, spending is not offered'
    );
    done(ps);
    m.d.put('delivery', h, {
      root: h,
      mode: 'branch',
      branch: 'director/x',
      base: 'main',
      state: 'active',
      tasks: {},
      blocked: null
    });
    for (const id of ['T1', 'T2']) setTask(m, h, id, { state: 'verified_done' });
    note(m, 'pc', { type: 'plan_complete', planHash: h, time: at(20) });
    ps = look([m]);
    const p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual(
      p.waits.map((x: any) => [x.kind, x.since]),
      [['complete', at(20)]]
    );
    assert.match(p.waits[0].does[0].ar, /الدمج قرارك.*director\/x/);
    assert.match(p.waits[0].does[0].en, /The merge is yours.*director\/x/);
    assert.deepEqual(
      p.waits[0].say.map((x: any) => [x.ar, x.en]),
      [['أقفل المرحلة 1 (S1)', 'Close stage 1 (S1)']]
    );
    assert.deepEqual(p.waits[0].body, [
      { label: { ar: 'شرط المرحلة', en: 'The stage ends when' }, text: 'the report is printed' }
    ]);
    assert.deepEqual(p.ended, { state: 'complete', since: at(20) });
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a finished plan with no merge and no stage asks nothing of the owner: it is said to have ended, and since when', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(1));
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(1), { hash: h });
    setTask(m, h, 'T1', { state: 'verified_done' });
    note(m, 'pc', { type: 'plan_complete', planHash: h, time: at(9) });
    const ps = look([m]),
      p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual(p.waits, []);
    assert.deepEqual(p.ended, { state: 'complete', since: at(9) });
    assert.equal(p.idle, null);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('0.14 to 0.16: every kind is read when it is there, and nothing at all is said of it when it is not', () => {
  const m = manager();
  try {
    const h = working(m);
    let ps = look([m]),
      pr = shapeProject(ps[0], NOW),
      key = pr.plans[0].key;
    assert.deepEqual([pr.reviewList, pr.questions, pr.decisions], [[], [], []]);
    assert.ok(!('mandate' in pr));
    assert.ok(!('changedAll' in shapeTask(ps[0], key, 'T1', NOW)));
    assert.ok(shapePlan(ps[0], key, NOW).items.every((i: any) => !('access' in i) && i.lane !== 'decider'));
    assert.ok(pr.plans[0].approved.via === 'chat');
    done(ps);
    // The same record with what 0.14, 0.15 and 0.16 will keep (docs/PLAN-0.14-0.17.md).
    run(m, 'a3', h, 'T1', 'execute', at(60), at(70), {
      access: 'full-access',
      result: { status: 'reported_done', summary: 'second try', files: ['a.js'] }
    });
    run(m, 'a4', h, 'T1', 'review', at(71), at(75), {
      access: null,
      result: {
        status: 'fail',
        criteria: { AC1: false },
        findings: [
          { severity: 'blocking', claim: 'leaks a key', evidence: 'a.js:3', risk: 'security' },
          { severity: 'blocking', claim: 'no risk said' }
        ]
      }
    });
    setTask(m, h, 'T1', {
      changedAll: { files: ['a.js', 'b.js'], more: 3, outsidePlan: ['b.js'], unreported: ['b.js'] }
    });
    m.d.put('mandate', 'main', {
      state: 'suspended',
      mainPlan: 'x',
      said: 'go on',
      at: at(80),
      why: 'the reviewer session is full-access'
    });
    m.d.put('decision', 'd1', {
      id: 'd1',
      planHash: h,
      stage: 'S1',
      at: at(8),
      criteria: {
        in_stage: { verdict: 'pass', by: 'code', evidence: 'stage S1' },
        as_agreed: { verdict: 'fail', by: 'decider', evidence: 'changes the team' }
      },
      outcome: 'owner'
    });
    m.d.put('decision', 'd2', {
      id: 'd2',
      planHash: h,
      stage: 'S1',
      at: at(9),
      criteria: {},
      outcome: 'owner',
      shadow: true
    });
    m.d.put('review-list', 'r1', {
      id: 'r1',
      taskId: 'T2',
      planHash: h,
      stage: 'S1',
      finding: { claim: 'slow on big files', evidence: 'bench' },
      risk: 'other',
      at: at(90)
    });
    m.d.put('review-list', 'r2', {
      id: 'r2',
      taskId: 'T1',
      planHash: h,
      stage: 'S1',
      finding: 'old',
      risk: 'other',
      at: at(91),
      decided: { as: 'keep', said: 'خلّها', at: at(95) }
    });
    m.d.put('question', 'q1', { id: 'q1', stage: 'S1', text: 'CSV or JSON?', recommend: 'CSV', at: at(92) });
    m.d.put('question', 'q2', {
      id: 'q2',
      stage: 'S1',
      text: 'answered one',
      recommend: 'x',
      at: at(93),
      answered: { said: 'JSON', at: at(94) }
    });
    ps = look([m]);
    pr = shapeProject(ps[0], NOW);
    const kinds = pr.waits.map((x: any) => x.kind);
    // The decision is about a plan that is approved already: it waits for nobody (the draft's own test is further down).
    assert.deepEqual(kinds.sort(), ['mandate', 'question', 'review']);
    const of = (k: string) => pr.waits.find((x: any) => x.kind === k);
    assert.match(of('review').exit.en, /^list --decide r1 --fix\|--keep/);
    assert.match(body(of('review')), /slow on big files/);
    assert.deepEqual(
      of('review').say.map((x: any) => x.en),
      ['Fix T2', 'Keep T2 as it is']
    );
    assert.deepEqual(of('question').body, [
      { text: 'CSV or JSON?' },
      { label: { ar: 'توصية المدير', en: 'The manager recommends' }, text: 'CSV' }
    ]);
    assert.equal(body(of('mandate')), 'the reviewer session is full-access');
    assert.equal(pr.mandate.state, 'suspended');
    assert.deepEqual(
      pr.reviewList.map((r: any) => [r.id, r.risk, r.decided?.as ?? null, r.planKey]),
      [
        ['r1', 'other', null, key],
        ['r2', 'other', 'keep', key]
      ]
    );
    assert.equal(pr.decisions.length, 2);
    const pl = shapePlan(ps[0], key, NOW),
      t = shapeTask(ps[0], key, 'T1', NOW);
    assert.equal(pl.items.find((i: any) => i.id === 'a3').access, 'full-access');
    assert.equal(pl.items.find((i: any) => i.id === 'a4').access, null, 'kept and unknown: said as unknown');
    assert.equal(pl.items.find((i: any) => i.id === 'a1').access, null);
    assert.equal(pl.items.filter((i: any) => i.lane === 'decider').length, 2);
    assert.deepEqual(t.changedAll, { names: ['a.js', 'b.js'], more: 3, outsidePlan: ['b.js'], unreported: ['b.js'] });
    const [second] = t.rounds.slice(-1);
    assert.equal(second.runs[0].result.summary.text, 'second try');
    assert.deepEqual(
      second.runs[1].result.findings.map((f: any) => f.risk),
      ['security', 'unsaid'],
      'a blocking finding without a known risk is unsaid'
    );
    assert.equal(t.rounds[0].runs[1].resultKept, false, 'an earlier round of a record that kept none says so');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('plan_approved via mandate is shown as the mandate’s, never as the owner’s words', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(1));
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(1), { hash: h, via: 'mandate' });
    const ps = look([m]);
    assert.deepEqual(shapeProject(ps[0], NOW).plans[0].approved, { at: at(1), via: 'mandate', said: null });
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a task: what was asked, each round with its runs, the checks with a bounded end of their output, the prompt bounded', () => {
  const m = manager();
  try {
    const h = working(m);
    m.d.put('attempt', 'a1', { ...m.d.get('attempt', 'a1'), prompt: 'P'.repeat(20000), direction: 'do it well' });
    setTask(m, h, 'T1', {
      state: 'needs_fix',
      repairs: 1,
      executionId: 'a1',
      reviewId: 'a2',
      workerResult: { attemptId: 'a1', status: 'reported_done', summary: 'did it', files: ['x.js'] },
      lastReview: {
        attemptId: 'a2',
        status: 'fail',
        criteria: { AC1: false },
        findings: [
          { severity: 'blocking', claim: 'wrong at the edge', evidence: 'x.js:9', challenge: 'run with an empty file' }
        ]
      },
      changedFiles: ['x.js'],
      changedFilesMore: 2
    });
    const ps = look([m]),
      key = shapeProject(ps[0], NOW).plans[0].key,
      t = shapeTask(ps[0], key, 'T1', NOW);
    assert.equal(t.goal.text, 'produce correct result');
    assert.deepEqual(t.criteria, ['AC1']);
    assert.equal(t.maxRepairs, 2);
    assert.equal(t.rounds.length, 1);
    const [ex, rv] = t.rounds[0].runs;
    assert.deepEqual(
      [ex.kind, ex.a, ex.b, ex.endBy, ex.role, ex.model],
      ['execute', T0 + 11 * 60000, T0 + 41 * 60000, 'gate', 'executor', 'model-a']
    );
    assert.equal(ex.prompt.text.length, PROMPT_MAX);
    assert.equal(ex.prompt.left, 20000 - PROMPT_MAX);
    assert.equal(ex.direction.text, 'do it well');
    assert.equal(ex.result.summary.text, 'did it');
    assert.equal(ex.checks.passed, true);
    assert.equal(ex.checks.results[0].out.text.length, 2000);
    assert.ok(ex.checks.results[0].out.text.endsWith('END-OF-OUTPUT'), 'the end of the output, where a failure is');
    assert.equal(ex.checks.results[0].out.left, 5013 - 2000);
    assert.equal(rv.result.status, 'fail');
    assert.deepEqual(rv.result.criteria, [{ text: 'AC1', met: false }]);
    assert.equal(rv.result.findings[0].claim, 'wrong at the edge');
    assert.ok(!('risk' in rv.result.findings[0]), 'a version that kept no risk shows none');
    assert.deepEqual(t.changed, { names: ['x.js'], more: 2 });
    assert.equal(shapeTask(ps[0], key, 'nope', NOW), null);
    assert.equal(shapePlan(ps[0], 'nope', NOW), null);
    // The file list beside the check results is never read into the page.
    assert.doesNotMatch(JSON.stringify(bundle(ps, NOW)), /NEVER-READ/);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('plans: an addition stays under the plan it was added to, a replaced draft is not a plan, and the time between two plans is named', () => {
  const m = manager();
  try {
    const draft = m.d.setPlan({ ...plan(1), title: 'first draft' });
    ev(m, 'plan_prepared', at(0), { hash: draft });
    const h = m.d.setPlan({ ...plan(1), title: 'the plan' });
    ev(m, 'plan_prepared', at(2), { hash: h });
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(3), { hash: h });
    run(m, 'a1', h, 'T1', 'execute', at(4), at(6));
    setTask(m, h, 'T1', { state: 'verified_done' });
    const am = m.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'more', criteria: ['c'], checks: [] }] });
    ev(m, 'amendment_prepared', at(20), { hash: am, added: ['T2'] });
    m.d.approve(am, { via: 'chat', said: 'زِدها' });
    ev(m, 'plan_approved', at(50), { hash: am, amends: h, via: 'chat', ownerSaid: 'زِدها' });
    run(m, 'a2', am, 'T2', 'execute', at(51), at(55));
    setTask(m, am, 'T2', { state: 'verified_done' });
    note(m, 'pc', { type: 'plan_complete', planHash: am, time: at(56) });
    const next = m.d.setPlan({ ...plan(1), title: 'the next one' });
    ev(m, 'plan_prepared', at(200), { hash: next });
    const ps = look([m]),
      pr = shapeProject(ps[0], NOW);
    assert.deepEqual(
      pr.plans.map((p: any) => [p.title, p.state, p.amendments, p.total]),
      [
        ['the plan', 'complete', 1, 2],
        ['the next one', 'draft', 0, 1]
      ]
    );
    assert.equal(pr.plans[0].key, h.slice(0, 12), 'one address for the plan, whatever was added to it');
    assert.deepEqual(pr.gaps, [
      { after: h.slice(0, 12), before: next.slice(0, 12), a: T0 + 56 * 60000, b: T0 + 200 * 60000, named: true }
    ]);
    const pl = shapePlan(ps[0], pr.plans[0].key, NOW);
    assert.deepEqual(pl.plan.amendments[0].approved.said, 'زِدها');
    assert.equal(pl.plan.split.totals['owner:amendment'], 30 * 60000, 'shown at 20, approved at 50');
    assert.equal(pl.tasks.length, 2);
    assert.equal(pl.items.filter((i: any) => i.type === 'run').length, 2);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('split: at each moment the first that holds, work before checks before waiting, and the rest is other', () => {
  const s = split(
    [
      { a: 10, b: 30, cat: 'work' },
      { a: 20, b: 50, cat: 'owner', why: 'stop' },
      { a: 45, b: 60, cat: 'checks' },
      { a: 80, b: null, cat: 'unwatched' }
    ],
    0,
    100
  );
  assert.deepEqual(s.segs, [
    [0, 10, 'other'],
    [10, 30, 'work'],
    [30, 45, 'owner:stop'],
    [45, 60, 'checks'],
    [60, 80, 'other'],
    [80, 100, 'unwatched']
  ]);
  assert.deepEqual(s.totals, { other: 30, work: 20, 'owner:stop': 15, checks: 15, unwatched: 20 });
});

const HOSTILE = '</script><img src=x onerror=alert(1)>\u202E<b>تجربة</b>\u2028';
test('a hostile text in every field that can hold one stays text: in the data, in the snapshot, and the page never writes markup', () => {
  const m = manager();
  try {
    m.d.approveMainPlan(
      m.d.setMainPlan({
        title: HOSTILE,
        source: HOSTILE,
        departures: HOSTILE,
        stages: [{ id: 'S1', title: HOSTILE, usable: HOSTILE, exit: HOSTILE }]
      }),
      { via: 'chat', said: HOSTILE }
    );
    const h = m.d.setPlan({ ...plan(2), title: HOSTILE, stage: { id: 'S1', closes: HOSTILE } });
    ev(m, 'plan_prepared', at(0), { hash: h });
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(1), { hash: h, via: 'chat', ownerSaid: HOSTILE });
    run(m, 'a1', h, 'T1', 'execute', at(2), at(3), {
      prompt: HOSTILE,
      direction: HOSTILE,
      team: { how: HOSTILE },
      resolution: { as: 'finished', basis: 'owner', reason: HOSTILE }
    });
    run(m, 'a2', h, 'T1', 'review', at(4), at(5));
    m.d.put('evidence', 'e1', {
      id: 'e1',
      taskId: 'T1',
      attemptId: 'a1',
      passed: false,
      results: [{ id: HOSTILE, exitCode: 1, stdout: HOSTILE, stderr: HOSTILE, spawnError: HOSTILE }]
    });
    setTask(m, h, 'T1', {
      goal: HOSTILE,
      criteria: [HOSTILE],
      files: [HOSTILE],
      guidance: HOSTILE,
      state: 'blocked_external',
      reason: HOSTILE,
      detail: [HOSTILE],
      workerResult: { attemptId: 'a1', status: HOSTILE, summary: HOSTILE, files: [HOSTILE] },
      lastReview: {
        attemptId: 'a2',
        status: 'fail',
        criteria: { [HOSTILE]: false },
        findings: [{ severity: 'blocking', claim: HOSTILE, evidence: HOSTILE, challenge: HOSTILE, criterion: HOSTILE }]
      },
      changedFiles: [HOSTILE],
      advisories: [{ claim: HOSTILE, evidence: HOSTILE, challenge: HOSTILE }],
      acceptance: { reason: HOSTILE, was: HOSTILE, at: at(9) }
    });
    ev(m, 'owner_resolution', at(6), { taskId: 'T1', reason: HOSTILE, note: HOSTILE, error: HOSTILE, why: HOSTILE });
    ev(m, 'team_changed', at(7), {
      change: { coordinator: HOSTILE, subagents: { text: HOSTILE } },
      ownerSaid: HOSTILE
    });
    m.d.put('team', 'main', {
      tasks: {},
      coordinator: HOSTILE,
      reviewer: HOSTILE,
      subagents: { text: HOSTILE },
      chosenFor: h
    });
    m.d.put('session', 'worker', { ...m.d.get('session', 'worker'), model: HOSTILE });
    m.d.put('review-list', 'r1', {
      id: 'r1',
      taskId: 'T2',
      planHash: h,
      stage: HOSTILE,
      finding: HOSTILE,
      risk: HOSTILE,
      at: at(8)
    });
    m.d.put('question', 'q1', { id: 'q1', stage: 'S1', text: HOSTILE, recommend: HOSTILE, at: at(8) });
    m.d.put('mandate', 'main', { state: 'suspended', why: HOSTILE, at: at(8) });
    const ps = look([m]),
      data = bundle(ps, NOW),
      json = JSON.stringify(data),
      seen = json.split(JSON.stringify(HOSTILE).slice(1, -1)).length - 1;
    assert.ok(seen >= 40, `the text reached the page's data in every place it was planted (${seen})`);
    const html = snapshotHtml(data);
    assert.equal(html.match(/<script/g)!.length, 2, 'the data block and the page’s own script, and no third');
    assert.equal(html.match(/<\/script>/g)!.length, 2);
    assert.doesNotMatch(html, /<img|<b>/, 'no markup from the record anywhere in the file');
    const block = html.match(/<script type="application\/json" id="snapshot">(.*?)<\/script>/s)![1];
    assert.doesNotMatch(block, /<|\u2028|\u2029/);
    assert.deepEqual(JSON.parse(block), JSON.parse(json), 'and the data is whole');
    assert.match(block, /\u202E/, 'a direction mark is data like any other; the page isolates each text (dir="auto")');
    done(ps);
    // The page builds every node itself and puts texts in as text nodes.
    const js = readFileSync(join(ROOT, 'src/view/view.js'), 'utf8');
    assert.doesNotMatch(
      js,
      /innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function|srcdoc|DOMParser/
    );
    assert.doesNotMatch(js, /setAttribute\(\s*['"]on|\.on[a-z]+\s*=\s*['"`]/, 'no handler is ever made from a text');
    const css = readFileSync(join(ROOT, 'src/view/view.css'), 'utf8');
    assert.doesNotMatch(
      // The one address in the page is the name of the SVG namespace, which nothing fetches.
      js.replace("'http://www.w3.org/2000/svg'", '') + css + readFileSync(join(ROOT, 'src/view/index.html'), 'utf8'),
      /https?:\/\/|@import/,
      'nothing is fetched from anywhere'
    );
    // The only files the stylesheet names are the page's own fonts, by the names the server serves.
    assert.deepEqual([...new Set([...css.matchAll(/url\(([^)]*)\)/g)].map(m => m[1]))].sort(), [...FONTS].sort());
  } finally {
    m.cleanup();
  }
});

test('the owner’s notification command and topic never reach the page', () => {
  const m = manager();
  try {
    working(m);
    m.d.put('owner-notify', 'main', {
      on: true,
      argv: ['curl', '-d', 'x', 'TOPIC-SECRET-1'],
      since: at(0),
      ownerSaid: 'TOPIC-SECRET-2'
    });
    ev(m, 'owner_notify_changed', at(5), {
      on: true,
      argv: ['TOPIC-SECRET-3'],
      ownerSaid: 'TOPIC-SECRET-4',
      command: 'TOPIC-SECRET-5'
    });
    ev(m, 'owner_notify_failed', at(6), { error: 'TOPIC-SECRET-6', argv: ['TOPIC-SECRET-7'] });
    ev(m, 'plan_approved', at(7), { hash: 'x', argv: ['TOPIC-SECRET-8'], env: { KEY: 'TOPIC-SECRET-9' } });
    const ps = look([m]);
    assert.doesNotMatch(JSON.stringify(bundle(ps, NOW)), /TOPIC-SECRET/);
    assert.equal(ps[0].reader!.get('owner-notify'), null, 'not even read');
    done(ps);
  } finally {
    m.cleanup();
  }
});

const hashFolder = (dir: string, skip: (f: string) => boolean = () => false): string => {
  const out: string[] = [];
  const walk = (d: string) => {
    for (const e of readdirSync(d, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const p = join(d, e.name);
      if (e.isDirectory()) walk(p);
      else
        out.push(
          `${p.slice(dir.length)} ${skip(p) ? 'skipped' : createHash('sha256').update(readFileSync(p)).digest('hex')}`
        );
    }
  };
  walk(dir);
  return out.join('\n');
};
const get = (url: string, o: any = {}) =>
  fetch(url, o).then(async r => ({ status: r.status, headers: r.headers, text: await r.text() }));

test('nothing is written: with the record closed no file appears beside it, and with it open not one byte of it changes', async () => {
  const m = manager();
  try {
    const h = working(m);
    m.close();
    assert.deepEqual(readdirSync(dirname(m.file)), ['state.sqlite'], 'nobody has it open: no -wal, no -shm');
    const before = hashFolder(m.root);
    const s = await serve({ files: [m.folder], port: 0, trust: true });
    try {
      assert.equal(s.projects[0].mode, 'still');
      for (const path of [
        '',
        'view.js',
        'view.css',
        'api/home',
        'api/p/mgr',
        `api/p/mgr/plan/${h.slice(0, 12)}`,
        `api/p/mgr/plan/${h.slice(0, 12)}/task/T1`
      ])
        assert.equal((await get(s.url + path)).status, 200, path);
    } finally {
      await s.close();
    }
    const out = join(m.root, 'snap.html');
    snapshot({ files: [m.folder], out, trust: true });
    rmSync(out);
    assert.equal(hashFolder(m.root), before);
    // Now with a writer holding it (as the relay does): the page reads beside it and changes nothing. The -shm file is SQLite's shared
    // memory, which every reader marks; its bytes are not the record.
    const d = new Director(m.file);
    d.event('touch', {});
    const held = hashFolder(m.root, f => f.endsWith('-shm'));
    const s2 = await serve({ files: [m.folder], port: 0, trust: true });
    try {
      assert.equal(s2.projects[0].mode, 'shared');
      assert.equal((await get(s2.url + 'api/p/mgr')).status, 200);
    } finally {
      await s2.close();
    }
    assert.equal(
      hashFolder(m.root, f => f.endsWith('-shm')),
      held
    );
    d.close();
  } finally {
    m.cleanup();
  }
});

test('the server: this address only, GET only, a strict content policy, no CORS, no way out of its three files', async () => {
  const m = manager();
  const s = await (async () => {
    working(m);
    return serve({ files: [m.folder], port: 0, trust: true });
  })();
  try {
    assert.match(s.url, /^http:\/\/127\.0\.0\.1:\d+\/$/);
    assert.equal((s.server.address() as any).address, '127.0.0.1');
    const page = await get(s.url);
    assert.equal(page.status, 200);
    assert.match(page.text, /<html lang="ar" dir="rtl" data-theme="dark">/);
    const csp = page.headers.get('content-security-policy')!;
    assert.match(csp, /default-src 'none'/);
    assert.match(csp, /frame-ancestors 'none'/);
    assert.doesNotMatch(csp, /unsafe|\*|https?:/);
    for (const path of ['', 'view.js', 'view.css', 'api/home', 'api/nothing']) {
      const r = await get(s.url + path);
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff', path);
      assert.equal(r.headers.get('cache-control'), 'no-store', path);
      assert.equal(r.headers.get('access-control-allow-origin'), null, path);
      assert.ok(r.headers.get('content-security-policy'), path);
    }
    assert.match((await get(s.url + 'view.js')).headers.get('content-type')!, /^text\/javascript/);
    assert.match((await get(s.url + 'api/home')).headers.get('content-type')!, /^application\/json/);
    for (const method of ['POST', 'PUT', 'DELETE', 'PATCH', 'HEAD', 'OPTIONS']) {
      const r = await fetch(s.url + 'api/home', { method });
      assert.equal(r.status, 405, method);
      assert.equal(r.headers.get('allow'), 'GET');
    }
    // Another name for this address (a page elsewhere whose name was re-pointed here) is refused before anything is read.
    const raw = (host: string, extra = '') =>
      new Promise<string>((ok, no) => {
        const c = connect(s.port, '127.0.0.1', () =>
          c.write(`GET /api/home HTTP/1.1\r\nHost: ${host}\r\n${extra}Connection: close\r\n\r\n`)
        );
        let b = '';
        c.on('data', (x: Buffer) => (b += x));
        c.on('end', () => ok(b));
        c.on('error', no);
      });
    assert.match(await raw('evil.example'), /^HTTP\/1\.1 403/);
    assert.match(await raw(`evil.example:${s.port}`), /^HTTP\/1\.1 403/);
    assert.match(await raw(`127.0.0.1:${s.port + 1}`), /^HTTP\/1\.1 403/);
    assert.match(await raw(`127.0.0.1:${s.port}`), /^HTTP\/1\.1 200/);
    assert.match(await raw(`localhost:${s.port}`), /^HTTP\/1\.1 200/);
    assert.match(await raw(`127.0.0.1:${s.port}`, 'Origin: http://evil.example\r\n'), /^HTTP\/1\.1 403/);
    assert.match(await raw(`127.0.0.1:${s.port}`, 'Sec-Fetch-Site: cross-site\r\n'), /^HTTP\/1\.1 403/);
    for (const path of [
      '../package.json',
      '..%2f..%2fpackage.json',
      'view/../../package.json',
      'view.ts',
      'api/p/nobody',
      'api/p/mgr/plan/zzz',
      '%E0%A4%A'
    ])
      assert.ok([400, 404].includes((await get(s.url + path)).status), path);
  } finally {
    await s.close();
    m.cleanup();
  }
});

test('live: nothing is sent while the record stands, and one message follows a change', async () => {
  const m = manager();
  working(m);
  const s = await serve({ files: [m.folder], port: 0, trust: true, pollMs: 40 });
  try {
    const res = await fetch(s.url + 'api/events');
    assert.match(res.headers.get('content-type')!, /^text\/event-stream/);
    const reader = res.body!.getReader(),
      dec = new TextDecoder();
    let got = '';
    const until = async (re: RegExp, ms: number) => {
      const stop = Date.now() + ms;
      while (!re.test(got) && Date.now() < stop) {
        const r = await Promise.race([reader.read(), new Promise<null>(ok => setTimeout(() => ok(null), 60))]);
        if (r && !r.done) got += dec.decode(r.value);
      }
      return re.test(got);
    };
    assert.ok(await until(/data: 1\n/, 2000), 'the version it starts at');
    const v1 = (await (await fetch(s.url + 'api/home')).json()).v;
    await new Promise(ok => setTimeout(ok, 250));
    assert.doesNotMatch(got, /data: 2/, 'an unchanged record sends no update');
    m.d.event('paused', {});
    assert.ok(await until(/data: 2\n/, 3000), 'a change is told once');
    assert.equal((await (await fetch(s.url + 'api/home')).json()).v, v1 + 1);
    await reader.cancel();
  } finally {
    await s.close();
    m.cleanup();
  }
});

test('the port: the next free one when the default is busy; an asked port that is busy is an error that names it', async () => {
  const busy = createServer();
  const taken = await new Promise<boolean>(ok => {
    busy.once('error', () => ok(false));
    busy.listen(DEFAULT_PORT, '127.0.0.1', () => ok(true));
  });
  const m = manager();
  try {
    working(m);
    const s = await serve({ files: [m.folder], trust: true });
    try {
      assert.ok(
        s.port > DEFAULT_PORT && s.port <= DEFAULT_PORT + 50,
        'something holds the default (this test or another program): the next free one'
      );
      await assert.rejects(
        serve({ files: [m.folder], trust: true, port: s.port }),
        new RegExp(`port ${s.port} is in use`)
      );
    } finally {
      await s.close();
    }
  } finally {
    if (taken) await new Promise(ok => busy.close(ok));
    m.cleanup();
  }
});

test('the snapshot: one file with the page and its data, private, refused inside the target project and beside the record', () => {
  const m = manager();
  try {
    const h = working(m),
      out = join(m.root, 'out', 'snap.html');
    mkdirSync(dirname(out));
    const r = snapshot({ files: [m.folder], out, trust: true }),
      html = readFileSync(out, 'utf8');
    assert.equal(r.file, out);
    assert.equal(r.bytes, Buffer.byteLength(html));
    assert.doesNotMatch(html, /<link|src=/, 'nothing left to fetch');
    const csp = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)![1];
    assert.match(csp, /default-src 'none'; script-src 'sha256-[^']+'; style-src 'sha256-[^']+'/);
    assert.doesNotMatch(csp, /unsafe/);
    const js = html.match(/<script>(.*?)<\/script>/s)![1];
    assert.ok(
      csp.includes(createHash('sha256').update(js).digest('base64')),
      'the policy names exactly the script in the file'
    );
    const data = JSON.parse(html.match(/id="snapshot">(.*?)<\/script>/s)![1]);
    assert.equal(data.snapshot, true);
    assert.deepEqual(Object.keys(data.projects), ['mgr']);
    assert.deepEqual(Object.keys(data.projects.mgr.plans), [h.slice(0, 12)]);
    assert.deepEqual(Object.keys(data.projects.mgr.plans[h.slice(0, 12)].tasks), ['T1', 'T2']);
    if (process.platform !== 'win32') assert.equal((statSync(out).mode & 0o777).toString(8), '600');
    assert.throws(
      () => snapshot({ files: [m.folder], out: join(m.project, 'snap.html'), trust: true }),
      /not written inside the target project/
    );
    mkdirSync(join(m.project, 'deep'));
    assert.throws(
      () => snapshot({ files: [m.folder], out: join(m.project, 'deep', 'snap.html'), trust: true }),
      /not written inside the target project/
    );
    assert.throws(
      () => snapshot({ files: [m.folder], out: join(dirname(m.file), 'snap.html'), trust: true }),
      /not written beside a record/
    );
    assert.deepEqual(readdirSync(m.project), ['deep']);
    assert.deepEqual(readdirSync(join(m.project, 'deep')), []);
  } finally {
    m.cleanup();
  }
});

test('several managers: a missing record, a file that is no record and a copied folder are each said as such, and the others still show', async () => {
  const good = manager('good'),
    copied = manager('original');
  try {
    working(good);
    working(copied);
    copied.close();
    const copy = join(copied.root, 'copy', 'instance');
    mkdirSync(copy, { recursive: true });
    copyFileSync(copied.file, join(copy, 'state.sqlite'));
    const junk = join(good.root, 'junk');
    mkdirSync(join(junk, 'instance'), { recursive: true });
    writeFileSync(join(junk, 'instance', 'state.sqlite'), 'this is not a database');
    const empty = join(good.root, 'empty');
    mkdirSync(join(empty, 'instance'), { recursive: true });
    new Director(join(empty, 'instance', 'state.sqlite')).close();
    const none = join(good.root, 'none');
    const s = await serve({
      files: [none, junk, good.folder, dirname(copy), empty, copied.folder, good.folder],
      port: 0
    });
    try {
      const home = await (await fetch(s.url + 'api/home')).json();
      assert.deepEqual(
        home.projects.map((p: any) => [p.slug, p.state]),
        [
          ['none', 'missing'],
          ['junk', 'unreadable'],
          ['good', 'ok'],
          ['copy', 'copy'],
          ['empty', 'empty'],
          ['original', 'ok']
        ],
        'in the order asked, one named twice shown once'
      );
      assert.ok(
        home.projects.every(
          (p: any) => p.state === 'ok' || (p.problem.ar.length > 5 && /^[\x20-\x7e’]+$/.test(p.problem.en))
        )
      );
      assert.equal(home.projects[2].plan.state, 'running');
      const broken = await (await fetch(s.url + 'api/p/copy')).json();
      assert.equal(broken.state, 'copy');
      assert.ok(!('plans' in broken), 'nothing of a refused record is shown');
      assert.ok(!existsSync(join(none, 'instance')), 'a folder with no record is not made');
      assert.deepEqual(readdirSync(join(junk, 'instance')), ['state.sqlite']);
    } finally {
      await s.close();
    }
  } finally {
    good.cleanup();
    copied.cleanup();
  }
});

test('where a record is: FOLDER/instance/state.sqlite, FOLDER/state.sqlite, or the file itself', () => {
  const m = manager();
  try {
    assert.equal(locate(m.folder), m.file);
    assert.equal(locate(m.file), m.file);
    const flat = join(m.root, 'flat');
    mkdirSync(flat);
    writeFileSync(join(flat, 'state.sqlite'), '');
    assert.equal(locate(flat), join(flat, 'state.sqlite'));
  } finally {
    m.cleanup();
  }
});

test('the command: view --snapshot writes the file for this manager and --also adds another; the help names it', () => {
  const a = manager('one'),
    b = manager('two');
  try {
    working(a);
    working(b);
    a.close();
    b.close();
    const cli = join(ROOT, 'src/cli.ts'),
      out = join(a.root, 'snap.html'),
      go = (...args: string[]) =>
        spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...args], {
          encoding: 'utf8',
          env: { ...process.env, DIRECTOR_NO_RELAY: '1', DIRECTOR_LAUNCHCTL: 'off' }
        });
    const r = go('view', '--state', a.file, '--also', b.folder, '--snapshot', out);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Snapshot written: .*snap\.html \(2 managers/);
    assert.match(r.stderr, /^Writing the snapshot of 2 managers/, 'said before the reading, apart from the result');
    assert.equal(r.stdout.trim().split('\n').length, 1, 'stdout is the one line of the result');
    const data = JSON.parse(readFileSync(out, 'utf8').match(/id="snapshot">(.*?)<\/script>/s)![1]);
    assert.deepEqual(
      data.home.projects.map((p: any) => [p.slug, p.state]),
      [
        ['one', 'ok'],
        ['two', 'ok']
      ]
    );
    const inside = go('view', '--state', a.file, '--snapshot', join(a.project, 's.html'));
    assert.equal(inside.status, 1);
    assert.match(inside.stderr, /not written inside the target project/);
    assert.match(go('view', '--state', a.file, '--port', 'x').stderr, /view --port N/);
    assert.match(go('help').stdout, /^  view \[--also FOLDER\[,FOLDER\]\] \[--port N\] \| view --snapshot FILE/m);
    assert.deepEqual(readdirSync(dirname(a.file)), ['state.sqlite'], 'the command left nothing beside the record');
  } finally {
    a.cleanup();
    b.cleanup();
  }
});

/** Leaves the record as a command that ended leaves it when nothing else holds it open: one file, nothing beside it. */
function settle(m: M) {
  m.d.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
  m.close();
  for (const x of ['-wal', '-shm']) rmSync(m.file + x, { force: true });
}

test('a command that opens the record, writes and closes between two looks is seen, and so is a record replaced by another file', () => {
  const m = manager(),
    other = manager('other');
  try {
    settle(m);
    const ps = look([m]);
    assert.equal(ps[0].mode, 'still');
    assert.deepEqual(shapeHome(ps, NOW).projects[0].waits, []);
    const again = new Director(m.file),
      h = again.setPlan(plan(1));
    again.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    again.close();
    for (const x of ['-wal', '-shm']) rmSync(m.file + x, { force: true });
    assert.equal(refresh(ps[0]), true);
    assert.equal(ps[0].mode, 'still', 'the case is the one with no file beside the record');
    assert.deepEqual(
      shapeHome(ps, NOW).projects[0].waits.map((w: any) => w.kind),
      ['plan'],
      'a plan that waits is never said as "nothing waits"'
    );
    const third = new Director(m.file);
    third.approve(h, chat);
    third.db.exec('PRAGMA wal_checkpoint(TRUNCATE)');
    third.close();
    for (const x of ['-wal', '-shm']) rmSync(m.file + x, { force: true });
    refresh(ps[0]);
    assert.deepEqual(shapeHome(ps, NOW).projects[0].waits, []);
    assert.equal(refresh(ps[0]), false, 'and a record that stands is not read again');
    // Another file under the same name.
    other.d.setPlan(plan(1));
    settle(other);
    renameSync(other.file, m.file);
    assert.equal(refresh(ps[0]), true);
    assert.deepEqual(
      shapeHome(ps, NOW).projects[0].waits.map((w: any) => w.kind),
      ['plan']
    );
    done(ps);
  } finally {
    m.cleanup();
    other.cleanup();
  }
});

test('a send under way is not a stop: the task waits for the owner only once the engine has asked', () => {
  const m = manager();
  try {
    const h = working(m);
    run(m, 'a3', h, 'T1', 'execute', at(60), null, { state: 'prepared', outcome: undefined });
    setTask(m, h, 'T1', { state: 'delivery_unknown', reason: null });
    let ps = look([m]),
      p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual([p.waits, p.stops], [[], []]);
    assert.equal(p.idle, null);
    assert.equal(shapePlan(ps[0], p.plan.key, NOW).tasks[0].state, 'sending');
    assert.equal(shapeTask(ps[0], p.plan.key, 'T1', NOW).state, 'sending');
    done(ps);
    note(m, 'stalled:a3', {
      attemptId: 'a3',
      taskId: 'T1',
      type: 'needs_owner',
      reason: 'delivery_unknown',
      planHash: h,
      time: at(61)
    });
    ps = look([m]);
    p = shapeHome(ps, NOW).projects[0];
    assert.equal(p.waits.length, 1);
    assert.match(p.waits[0].title.ar, /لم يثبت أن الطلب وصل/);
    assert.doesNotMatch(p.waits[0].title.ar, /قاله الوكيل/);
    assert.equal(shapeTask(ps[0], p.plan.key, 'T1', NOW).state, 'delivery_unknown');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('the engine’s own reasons are never shown as an agent’s words, and a retry is said where the exit is a retry', () => {
  const m = manager();
  try {
    const h = working(m);
    for (const reason of [
      'cancelled',
      'invalid_result',
      'invalid_or_failed_result',
      'run_unavailable',
      'receipt_unavailable',
      'check_process_unresolved'
    ]) {
      setTask(m, h, 'T1', { state: 'blocked_external', reason });
      const ps = look([m]),
        w = shapeHome(ps, NOW).projects[0].stops[0];
      assert.doesNotMatch(w.title.ar, /قاله الوكيل/, reason);
      assert.doesNotMatch(w.title.en, /the agent said/, reason);
      assert.notEqual(body(w), reason);
      done(ps);
    }
    setTask(m, h, 'T1', { state: 'awaiting_owner', reason: 'review_inconclusive' });
    let ps = look([m]);
    assert.deepEqual(shapeHome(ps, NOW).projects[0].waits[0].say, [{ ar: 'أعد المحاولة على T1', en: 'Retry T1' }]);
    done(ps);
    // A worker's word that is also a name every object has.
    setTask(m, h, 'T1', { state: 'blocked_external', reason: 'constructor' });
    ps = look([m]);
    assert.equal(body(shapeHome(ps, NOW).projects[0].stops[0]), 'constructor');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a damaged record hides only its own project, on the page and in the snapshot', () => {
  const m = manager('good'),
    bad = manager('bad');
  try {
    working(m);
    working(bad);
    bad.d.db.prepare("UPDATE records SET value = '{not json' WHERE kind = 'event'").run();
    const ps = look([m, bad]),
      home = shapeHome(ps, NOW);
    assert.deepEqual(
      home.projects.map((p: any) => p.state),
      ['ok', 'unreadable']
    );
    const all = bundle(ps, NOW);
    assert.equal(all.projects.good.project.state, 'ok');
    assert.equal(Object.keys(all.projects.good.plans).length, 1);
    assert.equal(all.projects.bad.project.state, 'unreadable');
    done(ps);
  } finally {
    m.cleanup();
    bad.cleanup();
  }
});

test('the snapshot never writes over a file: not a note, and not a record behind a link', () => {
  const m = manager();
  try {
    working(m);
    settle(m);
    const before = readFileSync(m.file),
      notes = join(m.root, 'notes.md'),
      link = join(m.root, 'page.html');
    writeFileSync(notes, 'mine');
    symlinkSync(m.file, link);
    for (const out of [notes, link])
      assert.throws(() => snapshot({ files: [m.folder], out, trust: true }), /not written over: choose a new name/);
    assert.equal(readFileSync(notes, 'utf8'), 'mine');
    assert.ok(readFileSync(m.file).equals(before));
  } finally {
    m.cleanup();
  }
});

test('an approval taken back is waited for since it was taken back; one folder named twice is one project; only a web address is a link', () => {
  const m = manager();
  try {
    const h = working(m);
    m.d.revoke();
    ev(m, 'revoked', at(70));
    const link = join(m.root, 'same');
    symlinkSync(m.folder, link);
    const ps = projectsOf([m.folder, link], { trust: true });
    assert.equal(ps.length, 1);
    refresh(ps[0]);
    assert.equal(shapeHome(ps, NOW).projects[0].waits[0].since, at(70));
    done(ps);
    m.d.put('delivery', h, { mode: 'pr', branch: 'b', pr: { url: 'javascript:alert(1)' }, tasks: {} });
    const again = look([m]);
    assert.ok(!JSON.stringify(shapeProject(again[0], NOW)).includes('javascript:'));
    done(again);
  } finally {
    m.cleanup();
  }
});

test('two languages: every exit of the engine has its English, and a new one without it fails here', () => {
  assert.deepEqual(
    Object.keys(EXIT).filter(k => !Object.hasOwn(EXIT_EN, k)),
    [],
    'add the English of this exit to EXIT_EN in src/view.ts'
  );
  assert.deepEqual(
    Object.keys(EXIT_EN).filter(k => !Object.hasOwn(EXIT, k)),
    [],
    'an English exit with no exit in the engine'
  );
  for (const k of Object.keys(EXIT)) {
    assert.match(EXIT_EN[k], /^[\x20-\x7e’…→—]+$/, `${k}: English only`);
    // The commands are the same in both: every command word of the Arabic is in the English.
    for (const cmd of EXIT[k].match(/\b(resolve|retry|accept|abandon|deliver|tick)\b|--[a-z-]+/g) ?? [])
      assert.ok(EXIT_EN[k].includes(cmd), `${k}: the English names ${cmd} too`);
  }
  // The exits the table does not hold (exitHint's own fallbacks) have their English as well.
  assert.deepEqual(exitPair({ id: 'T7', state: 'blocked_external', reason: 'a worker’s own words', quiescent: true }), {
    ar: 'retry --task T7',
    en: 'retry --task T7'
  });
  assert.match(
    exitPair({ id: 'T7', state: 'blocked_external', reason: 'words', quiescent: false })!.en,
    /^waits for work in flight to go quiet; if it takes long: resolve --task T7$/
  );
  assert.match(
    exitPair({ id: 'T7', state: 'delivery_unknown', reason: null })!.en,
    /--as not-delivered.*\(if it is not settled by itself\)$/
  );
  assert.equal(exitPair({ id: 'T7', state: 'abandoned', reason: 'abandoned' }), null);
  assert.equal(exitPair({ id: 'T7', state: 'ready', reason: null }), null);
});

test('two languages: every text of ours is a pair, and a text from the record is sent once, as it is', () => {
  const m = manager();
  try {
    const h = working(m, 2);
    setTask(m, h, 'T1', { state: 'blocked_external', reason: 'هل أستخدم الصيغة القديمة؟', quiescent: true });
    setTask(m, h, 'T2', {
      state: 'awaiting_owner',
      reason: 'git_changed',
      detail: ['a commit: abc123'],
      quiescent: true
    });
    const ps = look([m]),
      p = shapeHome(ps, NOW).projects[0],
      pair = (x: any) =>
        x &&
        typeof x.ar === 'string' &&
        typeof x.en === 'string' &&
        x.ar &&
        x.en &&
        /[\u0600-\u06ff]/.test(x.ar) &&
        !/[\u0600-\u06ff]/.test(x.en);
    for (const w of [...p.waits, ...p.stops]) {
      assert.ok(pair(w.title), 'title');
      for (const x of [...w.does, ...w.say]) assert.ok(pair(x), 'does and say');
      for (const x of w.say) {
        assert.doesNotMatch(x.ar + x.en, /[«»"“”]/, 'words to say carry no quotation marks');
        assert.ok(!x.note || pair(x.note));
      }
      assert.ok(!w.hint || pair(w.hint));
      for (const x of w.body) assert.equal(typeof x.text, 'string');
    }
    const q = p.stops[0];
    assert.deepEqual(
      q.body,
      [{ text: 'هل أستخدم الصيغة القديمة؟' }],
      'the agent’s words, in the agent’s language, once'
    );
    const g = p.waits.find((w: any) => w.taskId === 'T2');
    assert.deepEqual(
      g.does.map((x: any) => x.en),
      ['Review what the detail names before you decide']
    );
    assert.deepEqual(
      g.say.map((x: any) => [x.ar, x.en]),
      [
        ['اقبل T2', 'Accept T2'],
        ['ألغِ الخطة', 'Abandon the plan']
      ]
    );
    assert.deepEqual(g.body, [{ text: 'a commit: abc123' }]);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('last work: the last thing the work recorded, not the last thing written to the record', () => {
  const m = manager();
  try {
    const h = working(m);
    setTask(m, h, 'T1', { state: 'verified_done' });
    // Weeks later the manager folder is refreshed and a relay starts: the record changes, the work does not.
    ev(m, 'relay_launchd', at(40000), { ok: true });
    ev(m, 't3_read_as', at(40001), { version: '9', as: '8' });
    const ps = look([m]),
      p = shapeHome(ps, NOW).projects[0];
    assert.equal(p.lastWork, at(50), 'the review that ended at 50');
    assert.equal(p.lastChange, at(40001));
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('the steps of a task: a group for each round, each step named for what the record says, the owner’s wait joined with the decision', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(3));
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(1), { hash: h });
    const told = (id: string, taskId: string, type: string, time: string, more: any = {}) =>
      note(m, `${id}:${type}`, { attemptId: id, taskId, type, planHash: h, time, ...more });
    const checks = (id: string, taskId: string, codes: number[]) =>
      m.d.put('evidence', 'ev:' + id, {
        id: 'ev:' + id,
        taskId,
        attemptId: id,
        passed: codes.every(c => c === 0),
        results: codes.map((c, i) => ({ id: 'AC' + i, exitCode: c, timedOut: false, stdout: '', stderr: '', ms: 1000 }))
      });
    // T1: a run that stopped with the agent's question, the answer, checks that failed, a repair, a review that failed (result not kept),
    // a repair, a review that failed with its findings kept on the task, the owner waited for and accepting.
    run(m, 'x1', h, 'T1', 'execute', at(2), at(5));
    told('x1', 'T1', 'blocked_external', at(5), { reason: 'Which format do you want?' });
    run(m, 'x2', h, 'T1', 'execute', at(6), at(9));
    told('x2', 'T1', 'reported_done', at(9));
    told('x2', 'T1', 'needs_fix', at(10), { reason: 'checks_failed' });
    checks('x2', 'T1', [0, 1]);
    run(m, 'x3', h, 'T1', 'execute', at(11), at(14));
    told('x3', 'T1', 'reported_done', at(14));
    told('x3', 'T1', 'evidence_ready', at(15));
    checks('x3', 'T1', [0, 0]);
    run(m, 'x4', h, 'T1', 'review', at(16), at(18));
    told('x4', 'T1', 'needs_fix', at(18));
    run(m, 'x5', h, 'T1', 'execute', at(19), at(22));
    told('x5', 'T1', 'reported_done', at(22));
    told('x5', 'T1', 'evidence_ready', at(23));
    checks('x5', 'T1', [0, 0]);
    run(m, 'x6', h, 'T1', 'review', at(24), at(26));
    told('x6', 'T1', 'awaiting_owner', at(26), { reason: 'repair_limit' });
    ev(m, 'owner_accepted_findings', at(200), { taskId: 'T1' });
    setTask(m, h, 'T1', {
      state: 'accepted',
      lastReview: {
        attemptId: 'x6',
        status: 'fail',
        criteria: {},
        findings: [
          { severity: 'blocking', claim: 'a' },
          { severity: 'blocking', claim: 'b' },
          { severity: 'non_blocking', claim: 'c' }
        ]
      },
      acceptance: { reason: 'خذها كما هي', was: 'repair_limit', at: at(200) }
    });
    // T2: one clean round, its end seen while the relay was dead. T3: a run in flight, and a review with no end on record before it.
    run(m, 'y1', h, 'T2', 'execute', at(300), at(400));
    told('y1', 'T2', 'reported_done', at(400));
    told('y1', 'T2', 'evidence_ready', at(401));
    checks('y1', 'T2', [0]);
    ev(m, 'relay_died', at(402), { pid: 7, startedAt: at(290), foundAt: at(402) });
    run(m, 'y2', h, 'T2', 'review', at(403), at(410), { result: { status: 'fail', criteria: {}, findings: [] } });
    note(m, 'y2', { attemptId: 'y2', taskId: 'T2', type: 'needs_fix', planHash: h, time: at(410) });
    run(m, 'z1', h, 'T3', 'execute', at(420), null);
    run(m, 'z2', h, 'T3', 'execute', at(430), null, { state: 'running', outcome: undefined });
    const ps = look([m]),
      pl = shapePlan(ps[0], h.slice(0, 12), NOW),
      of = (id: string) => pl.tasks.find((t: any) => t.id === id).story,
      t1 = of('T1');
    assert.deepEqual(
      t1.map((g: any) => (g.kind === 'round' ? g.steps.map((s: any) => `${s.type}:${s.result}`).join(' ') : g.kind)),
      [
        'execute:asked',
        'answer:reported checks:fail',
        'repair:reported checks:pass review:fail',
        'repair:reported checks:pass review:fail',
        'owner'
      ]
    );
    assert.deepEqual(
      t1.filter((g: any) => g.kind === 'round').map((g: any) => g.n),
      [1, 2, 3, 4]
    );
    assert.equal(t1[0].steps[0].reason, 'Which format do you want?', 'the question, in the agent’s words');
    assert.deepEqual(t1[1].steps[1].checks, { all: 2, failed: 1, ms: 2000 });
    assert.equal(t1[2].steps[2].blocking, null, 'this version kept no findings for that round: not known, and never 0');
    assert.equal(t1[3].steps[2].blocking, 2, 'the last round’s findings are on the task');
    assert.deepEqual(
      t1.flatMap((g: any) => g.steps ?? []).map((s: any) => s.i),
      [0, 1, 2, 3, 4, 5, 6, 7, 8],
      'one index for each step, in order'
    );
    assert.deepEqual(t1[4], {
      kind: 'owner',
      a: T0 + 26 * 60000,
      b: T0 + 200 * 60000,
      waited: 174 * 60000,
      decision: 'accepted',
      said: 'خذها كما هي',
      was: 'repair_limit',
      via: null
    });
    const t2 = of('T2');
    assert.deepEqual(
      t2[0].steps.map((s: any) => [s.type, s.result, !!s.unwatched, s.blocking]),
      [
        ['execute', 'reported', true, undefined],
        ['checks', 'pass', false, undefined],
        ['review', 'fail', false, 0]
      ],
      'a kept result with no blocking finding is a known 0'
    );
    assert.deepEqual(
      [t2[0].steps[0].role, t2[0].steps[0].model, t2[0].steps[0].endBy],
      ['executor', 'model-a', 'gate']
    );
    const t3 = of('T3');
    assert.deepEqual(
      t3.map((g: any) => g.steps.map((s: any) => [s.type, s.result, s.b, !!s.running])),
      [[['execute', 'none', null, false]], [['retry', 'running', null, true]]],
      'a run with no result on record is said as such, and what follows it is a retry, not a repair'
    );
    assert.deepEqual(
      pl.tasks.map((t: any) => t.story.length),
      [5, 1, 2]
    );
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('the page still reads the changed data: two-language texts, what he does apart from what he says, three minutes before red', () => {
  const js = readFileSync(join(ROOT, 'src/view/view.js'), 'utf8');
  assert.match(js, /const tx = v =>/);
  assert.match(js, /w\.does/);
  assert.match(js, /180000/);
  assert.match(js, /lastWork/);
  assert.doesNotMatch(js, /lastChange/);
});

test('two languages on the page: every word of ours is in both tables, key for key, and no key is used that neither has', () => {
  const js = readFileSync(join(ROOT, 'src/view/view.js'), 'utf8'),
    block = js.slice(js.indexOf('/*I18N*/') + 8, js.indexOf('/*END*/')),
    W = new Function(`${block}; return WORDS;`)() as { ar: Record<string, string>; en: Record<string, string> },
    ar = Object.keys(W.ar),
    en = Object.keys(W.en);
  assert.ok(ar.length > 250, `the table was read (${ar.length} keys)`);
  assert.deepEqual(
    ar.filter(k => !(k in W.en)),
    [],
    'Arabic words with no English'
  );
  assert.deepEqual(
    en.filter(k => !(k in W.ar)),
    [],
    'English words with no Arabic'
  );
  for (const k of ar) {
    assert.ok(W.ar[k].length > 0 && W.en[k].length > 0, k);
    assert.deepEqual(
      (W.ar[k].match(/\{\d\}/g) ?? []).sort(),
      (W.en[k].match(/\{\d\}/g) ?? []).sort(),
      `${k}: the same places to fill in both`
    );
    if (!['months', 'comma'].includes(k) && !k.startsWith('u_'))
      assert.doesNotMatch(W.en[k], /[\u0600-\u06ff]/, `${k}: English is English`);
  }
  // Every key the page asks for by name exists; the ones built from a value of the record have their own prefixes.
  const used = new Set([...js.slice(js.indexOf('/*END*/')).matchAll(/\bt\('([A-Za-z_+-]+)'/g)].map(m => m[1]));
  assert.deepEqual(
    [...used].filter(k => !k.endsWith('_') && !(k in W.ar)),
    [],
    'a word the page uses and the tables lack'
  );
  for (const prefix of ['s_', 'p_', 'st_', 'r_', 'c_', 'f_', 'b_', 'm_', 'risk_', 'ver_', 'res_'])
    assert.ok(
      ar.some(k => k.startsWith(prefix)),
      prefix
    );
  for (const s of [
    'ready',
    'running',
    'sending',
    'reported_done',
    'needs_fix',
    'verified_done',
    'accepted',
    'awaiting_owner',
    'blocked_external',
    'abandoned',
    'delivery_unknown'
  ])
    assert.ok(`s_${s}` in W.ar, `a task state without a word: ${s}`);
  for (const s of ['execute', 'repair', 'answer', 'retry', 'checks', 'review', 'owner', 'wait'])
    assert.ok(`st_${s}` in W.ar, `a step without a word: ${s}`);
  for (const s of ['running', 'reported', 'asked', 'stopped', 'settled', 'pass', 'fail', 'not_sent', 'none'])
    assert.ok(`r_${s}` in W.ar, `a result without a word: ${s}`);
  for (const s of ['finished', 'stopped', 'not-delivered'])
    assert.ok(`r_settled_${s}` in W.ar, `a settlement without a word: ${s}`);
  // What the server names in words on the page's side: the mandate's conditions, a pull request's state, a session's access.
  for (const k of WORDS_FOR.criteria) assert.ok(`crit_${k}` in W.ar, `a condition without a word: ${k}`);
  for (const k of ['pr_open', 'pr_closed', 'pr_merged', 'acc_auto', 'acc_auto-accept-edits', 'acc_approval-required'])
    assert.ok(k in W.ar, k);
  // A value the page has no word for is said as unknown, never shown as its code.
  assert.match(js, /const tv = \(prefix, v\) => word\(prefix \+ v\) \?\? word\(prefix \+ 'other'\) \?\? '';/);
  for (const prefix of ['s_', 'p_', 'm_', 'ver_', 'res_', 'acc_', 'crit_', 'ev_'])
    assert.ok(`${prefix}other` in W.ar, `${prefix}other`);
  // Counted nouns are counted as Arabic counts them.
  const tn = new Function(
    'W',
    `const t = (k, ...a) => W[k].replace(/\\{(\\d)\\}/g, (_m, i) => String(a[i] ?? ''));
     ${js.match(/const tn = \(k, n, shown, \.\.\.more\) => .*;/)![0]}
     return tn;`
  )(W.ar);
  assert.deepEqual(
    [1, 2, 3, 10, 11, 40, 103].map(n => tn('tasks', n)),
    ['مهمة واحدة', 'مهمتان', '3 مهام', '10 مهام', '11 مهمة', '40 مهمة', '103 مهام']
  );
  assert.deepEqual(
    [tn('blocking', 3), tn('files', 3), tn('chars', 1), tn('chars', 1234, '1,234')],
    ['3 ملاحظات مانعة', '3 ملفات', 'حرف واحد', '1,234 حرفًا']
  );
  assert.deepEqual(
    [1, 2, 5, 40].map(n => tn('tasksOf', n, null, 0)),
    ['0 من مهمة واحدة', '0 من مهمتين', '0 من 5 مهام', '0 من 40 مهمة']
  );
  // A closing bracket belongs to the Latin piece it closes; one that closes an Arabic remark does not.
  const pieces = new Function(
    `const S = { lang: 'ar' }, h = (_s, _a, x) => [x];
     ${js.slice(js.indexOf('const LATIN ='), js.indexOf('return out;', js.indexOf('function ours(')))} return out; }
     return x => ours(x).filter(Array.isArray).map(y => y[0]);`
  )();
  assert.deepEqual(pieces('أقفل المرحلة 5 (R)'), ['5 (R)']);
  assert.deepEqual(pieces('T8: وكيل يسأل (في T3) وينتظر'), ['T8', 'T3']);
  assert.equal(W.ar.repairsUsed, 'الإصلاحات: {0} من {1} مسموحة');
  assert.equal(W.en.repairsUsed, '{0} repairs used, {1} allowed');
  assert.deepEqual(
    [W.en.st_answer, W.en.exit, W.en.f_open, W.ar.f_open],
    ['After the answer', 'The engine’s way out', 'Open', 'مفتوحة']
  );
  // A text of ours takes the page's direction; only a text from the record is laid out by its own first letter.
  assert.doesNotMatch(js, /\{ dir: 'auto' \}, (x\.what|tx\()/);
  assert.match(js, /h\('span\.what', null, ours\(x\.what\)\)/);
  // "Copied" is said from what happened, and what is taken as the owner's is never the mandate's.
  assert.match(js, /writeText\(ds\.copy\)\.then\(\(\) => said\(ds\.copy, null\), select\)/);
  assert.match(js, /solo\.via === 'mandate' \? 'reasonOnRecord' : 'said'/);
  assert.match(js, /unread \? h\('div\.warnline\.unread'/);
  // The language and the look are kept between visits, inside try and catch; the first visit is Arabic and dark.
  assert.match(js, /lang: pref\('lang', \['ar', 'en'\], 'ar'\), theme: pref\('theme', \['dark', 'light'\], 'dark'\)/);
  assert.match(js, /try \{\s*const v = localStorage\.getItem/);
  assert.match(js, /try \{\s*localStorage\.setItem/);
  assert.match(
    js,
    /const web = u => \(typeof u === 'string' && \/\^https\?:\\\/\\\/\/i\.test\(u\) \? u : null\)/,
    'only a web address becomes a link'
  );
  assert.equal(
    [...js.matchAll(/href: (?!href\(|web\(|'#|to\b|x\.to\b|p\.plan \?)/g)].length,
    0,
    'every link is one of ours or passed through web()'
  );
});

test('the fonts: four files of the page’s own, served by name with the policy, with their licence, inside the snapshot as data', async () => {
  const m = manager();
  working(m);
  const s = await serve({ files: [m.folder], port: 0, trust: true });
  try {
    let total = 0;
    for (const f of FONTS) {
      const r = await fetch(s.url + f),
        body = Buffer.from(await r.arrayBuffer());
      assert.equal(r.status, 200, f);
      assert.equal(r.headers.get('content-type'), 'font/woff2');
      assert.equal(r.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(body.subarray(0, 4).toString('latin1'), 'wOF2', f);
      assert.deepEqual(body, readFileSync(join(ROOT, 'src/view', f)));
      total += body.length;
    }
    assert.equal(FONTS.length, 4);
    assert.ok(total <= 150 * 1024, `the fonts are ${total} bytes in all`);
    assert.match(readFileSync(join(ROOT, 'src/view/plex-OFL.txt'), 'utf8'), /SIL Open Font License, Version 1\.1/);
    const csp = (await fetch(s.url)).headers.get('content-security-policy')!;
    assert.match(csp, /font-src 'self'/);
    assert.doesNotMatch(csp, /data:|unsafe|\*/);
    for (const path of ['plex-OFL.txt', 'plex-arabic-700.woff2', 'view.ts', 'index.html.bak'])
      assert.equal((await fetch(s.url + path)).status, 404, path);
    const html = snapshotHtml(bundle(s.projects, NOW)),
      policy = html.match(/http-equiv="Content-Security-Policy" content="([^"]+)"/)![1];
    assert.match(policy, /font-src data:/);
    assert.doesNotMatch(html, /url\(plex-/, 'no font left to fetch');
    assert.equal(html.match(/url\(data:font\/woff2;base64,/g)!.length, 4);
    const style = html.match(/<style>(.*?)<\/style>/s)![1];
    assert.ok(
      policy.includes(createHash('sha256').update(style).digest('base64')),
      'the policy names exactly the style in the file'
    );
  } finally {
    await s.close();
    m.cleanup();
  }
});

test('home gives the open plan’s tasks with their state now, and a stage is said by its position everywhere', () => {
  const m = manager();
  try {
    m.d.approveMainPlan(
      m.d.setMainPlan({
        title: 'Stages',
        source: 'SPEC',
        departures: 'none',
        stages: [
          { id: 'A', title: 'First', usable: 'none', exit: 'x' },
          { id: 'R', title: 'Real', usable: 'none', exit: 'the report is printed' }
        ]
      }),
      chat
    );
    m.d.closeStage('A', 'done', chat);
    const h = m.d.setPlan({ ...plan(3), stage: { id: 'R', closes: 'all' } });
    m.d.approve(h, chat);
    setTask(m, h, 'T1', { state: 'verified_done' });
    setTask(m, h, 'T2', { state: 'needs_fix' });
    m.d.put('question', 'q1', { id: 'q1', stage: 'R', text: '?', recommend: 'x', at: at(5) });
    const ps = look([m]),
      p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual(p.plan.tasks, [
      { id: 'T1', state: 'verified_done' },
      { id: 'T2', state: 'needs_fix' },
      { id: 'T3', state: 'ready' }
    ]);
    assert.deepEqual(p.plan.stage, { index: 2, of: 2, id: 'R', title: 'Real' });
    assert.deepEqual([p.stage.index, p.stage.of], [2, 2]);
    assert.deepEqual(p.waits[0].title, {
      ar: 'سؤال من المدير (المرحلة 2 (R))',
      en: 'A question from the manager (stage 2 (R))'
    });
    assert.deepEqual(shapeProject(ps[0], NOW).plans[0].stage, { index: 2, of: 2, id: 'R', title: 'Real' });
    assert.deepEqual(shapePlan(ps[0], h.slice(0, 12), NOW).plan.stage, { index: 2, of: 2, id: 'R', title: 'Real' });
    done(ps);
  } finally {
    m.cleanup();
  }
});

// ---------------------------------------------------------------------------------------------------------------------------------------
// What an independent review of the page found false: each is a statement the page made that the record does not make.
// ---------------------------------------------------------------------------------------------------------------------------------------
/** The steps of one task on the plan screen, and the same runs on the task's own screen. */
function both(ps: any[], key: string, id: string) {
  const steps = shapePlan(ps[0], key, NOW)
      .tasks.find((t: any) => t.id === id)
      .story.flatMap((g: any) => g.steps ?? []),
    runs = shapeTask(ps[0], key, id, NOW).rounds.flatMap((r: any) => r.runs);
  return { steps, runs };
}
test('a review is a pass or a fail only when the engine took it as one: a stop is a stop with its reason, on every screen', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(6));
    m.d.approve(h, chat);
    const key = h.slice(0, 12),
      round = (n: number, told: any, last: any = null, more: any = {}) => {
        const id = `T${n}`;
        run(m, `e${n}`, h, id, 'execute', at(n * 10), at(n * 10 + 2));
        note(m, `e${n}`, { attemptId: `e${n}`, taskId: id, type: 'reported_done', planHash: h, time: at(n * 10 + 2) });
        run(m, `r${n}`, h, id, 'review', at(n * 10 + 3), at(n * 10 + 5), more);
        if (told) note(m, `r${n}`, { attemptId: `r${n}`, taskId: id, planHash: h, time: at(n * 10 + 5), ...told });
        if (last) setTask(m, h, id, { lastReview: { attemptId: `r${n}`, ...last } });
      };
    // The provider failed: no verdict was given.
    round(1, { type: 'blocked_external', reason: 'provider_error' });
    // The reviewer said pass and the engine refused it: the reply is kept as a pass, and the task stopped.
    round(2, { type: 'awaiting_owner', reason: 'review_inconclusive' }, { status: 'pass', criteria: {}, findings: [] });
    round(3, { type: 'verified_done', reason: null }, { status: 'pass', criteria: {}, findings: [] });
    round(
      4,
      { type: 'needs_fix', reason: null },
      { status: 'fail', criteria: {}, findings: [{ severity: 'blocking', claim: 'x' }, { severity: 'non_blocking' }] }
    );
    round(5, { type: 'awaiting_owner', reason: 'repair_limit' });
    // The owner settled it: no verdict.
    round(6, null, null, { resolution: { as: 'finished', basis: 'owner' }, outcome: 'owner_finished' });
    const ps = look([m]),
      of = (n: number) => both(ps, key, `T${n}`),
      review = (n: number) => [of(n).steps.at(-1), of(n).runs.at(-1).came];
    for (const x of review(1)) {
      assert.equal(x.result, 'stopped');
      assert.deepEqual(x.why, { ar: 'خطأ من مزوّد الموديل', en: 'an error from the model’s provider' });
      assert.ok(!('blocking' in x), 'it is not a review that failed');
    }
    for (const x of review(2)) {
      assert.equal(x.result, 'stopped', 'a pass the engine refused is not a pass');
      assert.match(x.why.en, /could not reach a verdict/);
    }
    for (const x of review(3)) assert.equal(x.result, 'pass');
    for (const x of review(4)) assert.deepEqual([x.result, x.blocking], ['fail', 1]);
    for (const x of review(5))
      assert.deepEqual([x.result, x.blocking], ['fail', null], 'the count is unknown, never 0');
    for (const x of review(6)) assert.deepEqual([x.result, x.resolved], ['settled', 'finished']);
    // The same answer in both places, for every run of the plan.
    for (let n = 1; n <= 6; n++) {
      const { steps, runs } = of(n);
      assert.deepEqual(
        steps.filter((s: any) => s.type !== 'checks').map((s: any) => [s.attemptId, s.result, s.why ?? null]),
        runs.map((r: any) => [r.attemptId, r.came.result, r.came.why ?? null])
      );
    }
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a run the owner settled is said as settled; a task with no machine check has no checks step; a check that did not start failed', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(3));
    m.d.approve(h, chat);
    const key = h.slice(0, 12);
    run(m, 'e1', h, 'T1', 'execute', at(1), at(5), { resolution: { as: 'stopped', basis: 'owner' } });
    note(m, 'stalled:e1', {
      attemptId: 'e1',
      taskId: 'T1',
      type: 'needs_owner',
      reason: 'delivery_unknown',
      planHash: h,
      time: at(3)
    });
    run(m, 'e2', h, 'T2', 'execute', at(10), at(15));
    note(m, 'e2', { attemptId: 'e2', taskId: 'T2', type: 'reported_done', planHash: h, time: at(15) });
    m.d.put('evidence', 'v2', { id: 'v2', taskId: 'T2', attemptId: 'e2', passed: true, sourceHash: 's', results: [] });
    run(m, 'e3', h, 'T3', 'execute', at(20), at(25));
    note(m, 'e3', { attemptId: 'e3', taskId: 'T3', type: 'reported_done', planHash: h, time: at(25) });
    m.d.put('evidence', 'v3', {
      id: 'v3',
      taskId: 'T3',
      attemptId: 'e3',
      passed: false,
      sourceHash: 's',
      results: [
        { id: 'A', exitCode: 0, ms: 5 },
        { id: 'B', exitCode: null, spawnError: 'ENOENT', ms: 1 },
        { id: 'C', exitCode: 2, ms: 3 }
      ]
    });
    const ps = look([m]);
    assert.deepEqual(
      [both(ps, key, 'T1').steps[0].result, both(ps, key, 'T1').steps[0].resolved],
      ['settled', 'stopped']
    );
    assert.deepEqual(
      both(ps, key, 'T2').steps.map((s: any) => s.type),
      ['execute'],
      'no checks ran: no checks step, and never "-1/0"'
    );
    assert.deepEqual(both(ps, key, 'T3').steps[1].checks, { all: 3, failed: 2, ms: 9 });
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('the engine told the owner that a task has no session: it waits for the owner until that task is sent', () => {
  const m = manager();
  try {
    const h = working(m),
      tell = () =>
        note(m, `no-session:${h}:T2:executor:1`, {
          taskId: 'T2',
          type: 'needs_owner',
          reason: 'no_eligible_session',
          detail: ['no active executor session registered for this workspace'],
          planHash: h,
          time: at(70)
        });
    let ps = look([m]),
      p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual(p.waits, []);
    assert.ok(p.idle, 'nothing waits and nothing runs');
    done(ps);
    tell();
    ps = look([m]);
    p = shapeHome(ps, NOW).projects[0];
    assert.deepEqual(
      p.waits.map((w: any) => [w.kind, w.taskId, w.since, body(w)]),
      [['session', 'T2', at(70), 'no active executor session registered for this workspace']]
    );
    assert.match(p.waits[0].title.en, /^T2: there is no session it can be sent to$/);
    assert.equal(p.idle, null, 'it is not a standstill nobody explains');
    done(ps);
    run(m, 'a9', h, 'T2', 'execute', at(80), null, { state: 'running', outcome: undefined });
    ps = look([m]);
    assert.deepEqual(shapeHome(ps, NOW).projects[0].waits, [], 'sent since: the notice is over');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('under a mandate a draft is the mandate’s to decide: said as what is happening, one wait when it is the owner’s, and none for another plan', () => {
  const m = manager();
  try {
    const old = m.d.setPlan({ ...plan(1), title: 'First draft' }),
      h = m.d.setPlan({ ...plan(2), title: 'Second draft' });
    ev(m, 'plan_prepared', at(1), { hash: h });
    const key = h.slice(0, 12),
      mandate = (state: string) => m.d.put('mandate', 'main', { state, mainPlan: 'x', said: 'go on', at: at(0) }),
      decision = (id: string, planHash: string, outcome: string, more: any = {}) =>
        m.d.put('decision', id, {
          id,
          planHash,
          stage: null,
          at: at(3),
          outcome,
          criteria: {
            in_stage: { verdict: 'pass', by: 'code', evidence: 'yes' },
            as_agreed: {
              verdict: outcome === 'go' ? 'pass' : 'fail',
              by: 'decider',
              evidence: 'it names another model'
            }
          },
          ...more
        }),
      home = () => {
        const ps = look([m]),
          p = shapeHome(ps, NOW).projects[0];
        done(ps);
        return p;
      };
    assert.deepEqual(
      home().waits.map((w: any) => w.kind),
      ['plan'],
      'no mandate: the owner approves'
    );
    mandate('shadow');
    assert.deepEqual(
      home().waits.map((w: any) => w.kind),
      ['plan'],
      'in shadow the owner still approves'
    );
    mandate('active');
    let p = home();
    assert.deepEqual([p.waits, p.stops], [[], []], 'the draft does not wait for the owner');
    assert.deepEqual(p.deciding, { what: 'plan', state: 'wanted', since: null, planKey: key });
    run(m, 'dx', h, 'DECISION', 'decide', at(2), null, { state: 'running', outcome: undefined, threadId: 'review' });
    p = home();
    assert.deepEqual([p.deciding.state, p.deciding.since], ['deciding', at(2)]);
    assert.deepEqual(
      p.running.map((r: any) => [r.kind, r.role]),
      [['decide', 'decider']]
    );
    assert.deepEqual(p.waits, []);
    m.d.put('attempt', 'dx', { ...m.d.get('attempt', 'dx'), state: 'terminal', outcome: 'completed' });
    // It came back to the manager: the manager's move, with the reasons in words.
    decision('d1', h, 'back');
    p = home();
    assert.deepEqual(p.waits, []);
    assert.deepEqual(
      p.stops.map((w: any) => [w.kind, w.tier, w.planKey]),
      [['decision_back', 'manager', key]]
    );
    assert.deepEqual(p.stops[0].body, [
      { text: 'Second draft' },
      {
        label: { ar: 'لم يتحقق شرط «لا تغيّر ما اتُّفق عليه»', en: 'Not met, “it changes nothing that was agreed”' },
        text: 'it names another model'
      }
    ]);
    assert.equal(p.deciding.state, 'back');
    // The owner's question: one wait for one thing.
    decision('d2', h, 'owner');
    p = home();
    assert.deepEqual(
      p.waits.map((w: any) => [w.kind, w.key, w.planKey, w.say[0].en]),
      [['decision', 'decision:d2', key, 'I approve the plan']]
    );
    assert.equal(p.stops.length, 0);
    assert.ok(!('deciding' in p));
    // Answered, or about a plan that is no longer the one in the record: it waits for nobody.
    m.d.put('decision', 'd2', { ...m.d.get('decision', 'd2'), owner: 'refused' });
    decision('d0', old, 'owner');
    p = home();
    assert.deepEqual(p.waits, [], 'a decision about another plan waits for nobody');
    // With the mandate gone the draft is the owner's again, as one wait.
    mandate('revoked');
    assert.deepEqual(
      home().waits.map((w: any) => w.kind),
      ['plan']
    );
  } finally {
    m.cleanup();
  }
});

test('what the mandate did is the mandate’s: the time before its approval, and a task it set aside', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(1));
    ev(m, 'plan_prepared', at(0), { hash: h });
    m.d.approve(h, chat);
    ev(m, 'plan_approved', at(10), { hash: h, via: 'mandate' });
    run(m, 'a1', h, 'T1', 'execute', at(11), at(20));
    setTask(m, h, 'T1', {
      state: 'accepted',
      acceptance: { reason: 'set aside under the mandate', at: at(30), via: 'mandate', was: 'repair_limit' }
    });
    const ps = look([m]),
      pl = shapePlan(ps[0], h.slice(0, 12), NOW);
    assert.equal(pl.plan.split.totals.decider, 10 * 60000);
    assert.ok(!('owner:plan' in pl.plan.split.totals), 'the owner was not waited for');
    assert.equal(pl.tasks[0].story.find((g: any) => g.kind === 'owner').via, 'mandate');
    assert.equal(shapeTask(ps[0], h.slice(0, 12), 'T1', NOW).acceptance.via, 'mandate');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a plan whose tasks are all settled is complete, with or without a notice of it', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(2));
    m.d.approve(h, chat);
    setTask(m, h, 'T1', { state: 'verified_done' });
    setTask(m, h, 'T2', { state: 'accepted' });
    const h2 = m.d.setPlan({ ...plan(1), title: 'next' });
    m.d.approve(h2, chat);
    const ps = look([m]);
    assert.deepEqual(
      shapeProject(ps[0], NOW).plans.map((p: any) => p.state),
      ['complete', 'running'],
      'not "replaced": nothing was left unfinished'
    );
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('every wait has a key of its own from the record; a closed pull request is said as closed', () => {
  const m = manager();
  try {
    const h = m.d.setPlan(plan(1));
    m.d.approve(h, chat);
    m.d.put('plan', 'main', { hash: h, spec: { ...m.d.get('plan').spec, delivery: { mode: 'pr' } } });
    setTask(m, h, 'T1', { state: 'verified_done' });
    m.d.put('delivery', h, {
      root: h,
      mode: 'pr',
      branch: 'director/x',
      base: 'main',
      state: 'done',
      tasks: {},
      pr: { url: 'https://example.test/pr/1', state: 'CLOSED' }
    });
    for (const id of ['q1', 'q2']) m.d.put('question', id, { id, stage: null, text: id, recommend: 'x', at: at(5) });
    const ps = look([m]),
      pr = shapeProject(ps[0], NOW),
      keys = pr.waits.map((w: any) => w.key);
    assert.deepEqual(keys, [`complete:${h.slice(0, 12)}`, 'question:q1', 'question:q2']);
    assert.equal(new Set(keys).size, keys.length);
    const c = pr.waits[0];
    assert.match(c.does[0].en, /closed without merging/);
    assert.doesNotMatch(c.does[0].en, /merge it yourself/);
    assert.equal(c.link, 'https://example.test/pr/1');
    assert.equal(pr.delivery.prState, 'closed');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('a record that cannot be read says why on its own screens; one that was locked is read again when the lock passes', async () => {
  const m = manager('good'),
    bad = manager('bad');
  working(m);
  const hb = working(bad);
  bad.d.db.prepare("UPDATE records SET value = '{not json' WHERE kind = 'event'").run();
  const s = await serve({ files: [m.folder, bad.folder], port: 0, trust: true, pollMs: 40 });
  try {
    for (const path of [
      'api/p/bad',
      `api/p/bad/plan/${hb.slice(0, 12)}`,
      `api/p/bad/plan/${hb.slice(0, 12)}/task/T1`
    ]) {
      const res = await fetch(s.url + path),
        d = await res.json();
      assert.equal(res.status, 200, path);
      assert.equal(d.state, 'unreadable', path);
      assert.match(d.problem.en, /^The record could not be read: /, path);
    }
    // A lock: the read fails once, the page is told, and the next read is whole again.
    const res = await fetch(s.url + 'api/events'),
      reader = res.body!.getReader(),
      dec = new TextDecoder();
    let got = '';
    const until = async (re: RegExp, ms: number) => {
      const stop = Date.now() + ms;
      while (!re.test(got) && Date.now() < stop) {
        const r = await Promise.race([reader.read(), new Promise<null>(ok => setTimeout(() => ok(null), 60))]);
        if (r && !r.done) got += dec.decode(r.value);
      }
      return re.test(got);
    };
    assert.ok(await until(/data: \d+\n/, 2000));
    const good = s.projects[0],
      real = good.reader!.get.bind(good.reader);
    let once = true;
    good.reader!.get = (...a: [string, string?]) => {
      if (once) {
        once = false;
        throw new Error('database is locked');
      }
      return real(...a);
    };
    good.cache.clear();
    const locked = await (await fetch(s.url + 'api/home')).json();
    assert.equal(locked.projects[0].state, 'locked');
    const seen = got.match(/data: \d+/g)!.length;
    assert.ok(
      await until(new RegExp(`(data: \\d+\\n\\n[^]*){${seen + 1}}`), 3000),
      'the page is told to read again, though the record did not change'
    );
    assert.equal((await (await fetch(s.url + 'api/home')).json()).projects[0].state, 'ok');
    await reader.cancel();
  } finally {
    await s.close();
    m.cleanup();
    bad.cleanup();
  }
});

test('a record is opened on its three files: a write-ahead file that was replaced is another file, and it is opened again', () => {
  const m = manager();
  try {
    working(m);
    const ps = look([m]),
      p = ps[0];
    assert.equal(p.mode, 'shared');
    assert.deepEqual(
      p.opened.split(':').map(Number),
      ['', '-wal', '-shm'].map(x => statSync(m.file + x).ino)
    );
    const first = p.reader;
    assert.equal(refresh(p), false);
    assert.equal(p.reader, first, 'unchanged: the same connection');
    copyFileSync(m.file + '-shm', m.file + '-shm.new');
    renameSync(m.file + '-shm.new', m.file + '-shm');
    refresh(p);
    assert.notEqual(p.reader, first, 'opened again on the files that are there now');
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('the snapshot reads every task in one pass, and gives each task what its own screen gives', () => {
  const m = manager();
  try {
    const h = working(m),
      key = h.slice(0, 12);
    let ps = look([m]);
    const alone = ['T1', 'T2'].map(id => shapeTask(ps[0], key, id, NOW));
    done(ps);
    ps = look([m]);
    const all = bundle(ps, NOW);
    assert.deepEqual(
      ['T1', 'T2'].map(id => all.projects[ps[0].slug].plans[key].tasks[id]),
      alone
    );
    assert.equal(alone[0].rounds[0].runs[0].checks.results[0].out.text.endsWith('END-OF-OUTPUT'), true);
    done(ps);
  } finally {
    m.cleanup();
  }
});

test('no code of the engine reaches the page: every event, reason and delivery cause its source can write has words, in both languages', () => {
  const src = ['director.ts', 'delivery.ts', 'cli.ts', 'mainplan.ts', 't3.ts', 'tell.ts', 'evidence.ts']
      .map(f => readFileSync(join(ROOT, 'src', f), 'utf8'))
      .join('\n'),
    all = (re: RegExp, g = 1) => [...new Set([...src.matchAll(re)].map(x => x[g]))].sort(),
    events = all(/\.event\(\s*(?:[a-z.]+ \? )?'([a-z_]+)'/g),
    reasons = [
      ...all(/\breason: '([a-z_]+)'/g),
      ...all(/attention\(\s*(?:\{[^}]*\}|[^,()]+),\s*'([a-z_]+)'/g),
      'invalid_or_failed_result',
      'cancelled'
    ],
    causes = [
      ...all(/delivery(?:Block|Hold)\(\s*(?:t,\s*)?'([a-z_]+)'/g),
      ...all(/\b(?:block|stop)\('([a-z_]+)'/g),
      // A cause chosen between two: both are causes.
      ...[...src.matchAll(/deliveryBlock\([^,;[\]]*\? '([a-z_]+)' : '([a-z_]+)',/g)].flatMap(x => [x[1], x[2]]),
      ...(src.match(/cause: ('[a-z_]+'(?: \| '[a-z_]+')+);/)?.[1].match(/[a-z_]+/g) ?? [])
    ],
    page = readFileSync(join(ROOT, 'src/view/view.js'), 'utf8'),
    words = (lang: 'ar' | 'en') =>
      new Set(
        [
          ...page
            .split(`    ${lang}: {`)[1]
            .split('\n    }')[0]
            .matchAll(/^\s+'?([\w+-]+)'?: /gm)
        ].map(x => x[1])
      );
  assert.ok(
    events.length > 60 && events.includes('plan_approved') && events.includes('relay_died'),
    'the list is read'
  );
  assert.ok(reasons.includes('repair_limit') && reasons.includes('no_eligible_session'));
  assert.ok(causes.includes('unattributed') && causes.includes('pr_closed') && causes.includes('secret'));
  for (const lang of ['ar', 'en'] as const) {
    const w = words(lang);
    assert.deepEqual(
      events.filter(e => !w.has(`ev_${e}`)),
      [],
      `events with no ${lang} words`
    );
  }
  assert.deepEqual(
    [...new Set(reasons)].filter(r => !WORDS_FOR.reasons.includes(r)),
    [],
    'reasons with no words'
  );
  assert.deepEqual(
    [...new Set(causes)].filter(c => !WORDS_FOR.causes.includes(c)),
    [],
    'delivery causes with no words'
  );
  // And what the page is given for them is words, never the code.
  const m = manager();
  try {
    const h = working(m);
    m.d.put('plan', 'main', { hash: h, spec: { ...m.d.get('plan').spec, delivery: { mode: 'branch' } } });
    m.d.put('delivery', h, {
      root: h,
      mode: 'branch',
      branch: 'director/x',
      base: 'main',
      state: 'active',
      tasks: {},
      blocked: { cause: 'hook_changed_files', detail: ['a hook changed files'], at: at(60) }
    });
    ev(m, 'retry_requested', at(55), { taskId: 'T1', reason: 'quota' });
    const ps = look([m]),
      w = shapeHome(ps, NOW).projects[0].waits.find((x: any) => x.kind === 'delivery'),
      e = shapeTask(ps[0], h.slice(0, 12), 'T1', NOW).events.find((x: any) => x.type === 'retry_requested');
    assert.deepEqual(w.body[0].ours, {
      ar: 'خطّاف في Git غيّر ملفات بعد التثبيت',
      en: 'a Git hook changed files after the commit'
    });
    assert.doesNotMatch(JSON.stringify(w), /hook_changed_files/);
    assert.deepEqual([e.reason, e.why.en], [undefined, 'the agent is out of quota']);
    done(ps);
  } finally {
    m.cleanup();
  }
});
