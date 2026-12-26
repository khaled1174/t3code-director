// v0.13.14: the main plan. In the field trial every plan was held to its own text and nothing held the plans to the order the owner's
// specification gave: the merge gate (stage 4) went before the first real agent (stage 1), which ran a week later.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { T3_MESSAGE_MAX } from '../src/director.ts';
import { describeMainPlan, describeStage, normalizeMainPlan } from '../src/mainplan.ts';
import { fixture } from './helpers.ts';
import { lab, bin } from './cli-lab.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const MAIN = {
  title: 'Swarm',
  source: 'SPEC.md, section 26',
  departures: 'none',
  stages: [
    {
      id: 'S1',
      title: 'Engine and runner',
      usable: 'run a small task with real agents',
      exit: 'a real agent finishes a task'
    },
    { id: 'S2', title: 'Comparison', usable: 'a measured answer', exit: 'the comparison is reported' },
    { id: 'S3', title: 'Merge gate', usable: 'merges that are checked', exit: 'a bad merge is refused' }
  ]
};
const plan = (title: string, stage?: string, over: any = {}): any => ({
  title,
  tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }],
  ...(stage ? { stage: { id: stage, closes: 'the runner' } } : {}),
  ...over
});
const chat = { via: 'chat' as const, said: 'نعم' };
const ready = (f: any, main: any = MAIN) => f.d.approveMainPlan(f.d.setMainPlan(main), chat);
const finish = (f: any) => f.d.abandon('done with it');

test('A: with a main plan, a plan names its stage and only the current stage is taken; a refusal records nothing', () => {
  const f = fixture();
  try {
    ready(f);
    assert.throws(
      () => f.d.setPlan(plan('no stage')),
      /plan refused: the main plan is at stage S1 .*this plan names no stage/
    );
    assert.throws(() => f.d.setPlan(plan('unknown', 'S9')), /has no stage S9; its stages are S1, S2, S3/);
    assert.throws(
      () => f.d.setPlan(plan('gate first', 'S3')),
      /at stage S1 .*this plan is for stage S3 .*it delays "run a small task with real agents".*--allow S3 --owner-said/s
    );
    assert.equal(f.d.get('plan'), null);
    const h = f.d.setPlan(plan('runner', 'S1'));
    f.d.approve(h, chat);
    assert.equal(f.d.get('control').approved, h);
    assert.equal(f.d.plansOfStage('S1'), 1);
  } finally {
    f.cleanup();
  }
});

test("B: leaving the order is the owner's decision on record, good for one approved plan", () => {
  const f = fixture();
  try {
    ready(f);
    f.d.allowStage('S3', chat);
    const e = f.d.all('event').find((x: any) => x.type === 'stage_out_of_order');
    assert.deepEqual([e.stage, e.ahead, e.said], ['S3', ['S1', 'S2'], 'نعم']);
    // A draft does not use it up; the owner may ask for changes.
    f.d.setPlan(plan('gate, draft', 'S3'));
    const h = f.d.setPlan(plan('gate', 'S3'));
    f.d.approve(h, chat);
    assert.equal(f.d.mainPlan()!.allowance!.usedBy, h);
    // Revoked and approved again: the same plan keeps its place.
    f.d.revoke();
    f.d.approve(h, chat);
    finish(f);
    assert.throws(() => f.d.setPlan(plan('gate again', 'S3')), /plan refused/);
    assert.throws(() => f.d.allowStage('S1', chat), /needs no decision/);
  } finally {
    f.cleanup();
  }
});

test('C: a stage is closed by the owner with evidence, never with its tasks open, and the next one becomes current', () => {
  const f = fixture();
  try {
    ready(f);
    f.d.approve(f.d.setPlan(plan('runner', 'S1')), chat);
    assert.throws(() => f.d.closeStage('S1', 'seen', chat), /open tasks in the plan in force: finish them, or abandon/);
    finish(f);
    assert.throws(() => f.d.closeStage('S1', ' ', chat), /evidence/);
    f.d.closeStage('S1', 'run 12 finished the task', chat);
    assert.throws(() => f.d.setPlan(plan('more runner', 'S1')), /for stage S1 .*which is closed/);
    f.d.setPlan(plan('compare', 'S2'));
    // The order is asked again at approval: a stage closed meanwhile refuses the draft.
    const h = f.d.get('plan').hash;
    const m = f.d.mainPlan()!;
    f.d.put('main-plan', 'main', {
      ...m,
      stages: m.stages.map((s: any) => (s.id === 'S2' ? { ...s, closed: { via: 'chat', evidence: 'x', at: '' } } : s))
    });
    assert.throws(() => f.d.approve(h, chat), /plan refused: .*stage S3/);
    assert.equal(f.d.get('control').approved, null);
  } finally {
    f.cleanup();
  }
});

test('D: a new version keeps a closed stage closed only while its text is the same, and an all-closed plan says what to do', () => {
  const f = fixture();
  try {
    ready(f);
    f.d.closeStage('S1', 'e', chat);
    f.d.closeStage('S2', 'e', chat);
    const next = {
      ...MAIN,
      stages: MAIN.stages.map(s => (s.id === 'S2' ? { ...s, exit: 'with a second model too' } : s))
    };
    const m = ready(f, next);
    assert.deepEqual(
      m.stages.map((s: any) => !!s.closed),
      [true, false, false]
    );
    f.d.closeStage('S2', 'e', chat);
    f.d.closeStage('S3', 'e', chat);
    assert.throws(
      () => f.d.setPlan(plan('more', 'S3')),
      /every stage of the main plan is closed.*new version of the main plan/s
    );
  } finally {
    f.cleanup();
  }
});

test('E: with no main plan a plan is taken as before; a draft waiting for the owner comes first and can be withdrawn', () => {
  const f = fixture();
  try {
    assert.throws(() => f.d.setPlan(plan('stage of nothing', 'S1')), /no main plan is approved/);
    const h = f.d.setMainPlan(MAIN);
    assert.throws(() => f.d.setPlan(plan('early')), /waits for the owner's approval .*--withdraw/);
    assert.throws(() => f.d.approveMainPlan('other', chat), /hash mismatch/);
    f.d.withdrawMainPlan();
    assert.throws(() => f.d.approveMainPlan(h, chat), /hash mismatch/);
    f.d.approve(f.d.setPlan(plan('plain')), chat);
    // A main plan recorded while a plan is running does not disturb it, and an amendment of it needs no stage.
    ready(f);
    f.d.approve(f.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'g', criteria: ['c'], checks: [] }] }), chat);
    assert.equal(f.d.currentTasks().length, 2);
    f.d.pause();
    f.d.resume();
  } finally {
    f.cleanup();
  }
});

test('F: the stages are checked whole, and the owner is asked about a departure and a late first use', () => {
  const bad = (over: any) => () => normalizeMainPlan({ ...MAIN, ...over });
  assert.throws(bad({ departures: undefined }), /departures/);
  assert.throws(bad({ stages: [] }), /1 to 30 stages/);
  assert.throws(bad({ stages: [MAIN.stages[0], MAIN.stages[0]] }), /named twice/);
  assert.throws(bad({ stages: [{ ...MAIN.stages[0], usable: '' }] }), /usable of stage S1/);
  assert.throws(bad({ stages: [{ ...MAIN.stages[0], done: true }] }), /unknown done/);
  assert.doesNotMatch(describeMainPlan(normalizeMainPlan(MAIN), 'h'), /WARNING/);
  const late = normalizeMainPlan({
    ...MAIN,
    departures: 'the gate goes first',
    stages: [{ ...MAIN.stages[0], usable: 'لا شيء' }, { ...MAIN.stages[1], usable: 'None yet' }, MAIN.stages[2]]
  });
  const said = describeMainPlan(late, 'h');
  assert.match(said, /WARNING: DECISION for the owner: these stages differ from the source: the gate goes first/);
  assert.match(
    said,
    /WARNING: DECISION for the owner: nothing can be used until stage S3 is closed \(2 stages before it\)/
  );
  assert.match(describeStage(null, undefined, 0), /^NOTE: no main plan is recorded/);
});

test('G: a task T3 would refuse for its length is refused with the plan and with an amendment, and names itself', () => {
  const f = fixture();
  try {
    const big = Array.from({ length: 13 }, (_, i) => `c${i}`),
      heavy = {
        id: 'BIG',
        goal: 'g',
        criteria: big,
        checks: big.map(id => ({ id, argv: ['python3', '-c', 'x'.repeat(9000)] }))
      };
    assert.throws(
      () => f.d.setPlan(plan('heavy', undefined, { tasks: [heavy] })),
      new RegExp(
        `plan refused: the message of BIG would be about \\d+ characters, and T3 takes at most ${T3_MESSAGE_MAX}`
      )
    );
    assert.equal(f.d.get('plan'), null);
    f.d.approve(f.d.setPlan(plan('fine')), chat);
    assert.throws(() => f.d.prepareAmendment({ tasks: [heavy as any] }), /the message of BIG/);
    assert.equal(f.d.amendment(), null);
  } finally {
    f.cleanup();
  }
});

test("H: a repair's findings give way when the message would pass T3's limit", async () => {
  const f = fixture();
  try {
    const checks = [{ id: 'c', argv: ['python3', '-c', 'x'.repeat(95000)] }];
    f.d.approve(
      f.d.setPlan(plan('near', undefined, { tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks }] })),
      chat
    );
    const t = f.d.task('T1');
    f.d.saveTask({ ...t, state: 'needs_fix', repairs: 1, findings: 'A finding that is long. '.repeat(3000) });
    await f.d.sendTask('T1', 'worker', 'execute', f.adapter);
    const sent = f.adapter.sends[0].prompt;
    assert.ok(sent.length <= T3_MESSAGE_MAX, String(sent.length));
    assert.match(sent, /A finding that is long\./);
  } finally {
    f.cleanup();
  }
});

test('I: the command line: the owner decides, the summary and the report open with the stage and what can be used', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    const a = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M');
    assert.equal(a.status, 0, a.stderr);
    const f = join(l.root, 'main.json'),
      p = join(l.root, 'plan.json');
    writeFileSync(f, JSON.stringify(MAIN));
    const r = l.director('main-plan', '--file', f),
      h = r.stdout.trim();
    assert.match(h, /^[0-9a-f]{64}$/, r.stderr);
    assert.match(r.stderr, /- Stage S1: Engine and runner\n {4}usable after it: run a small task/);
    assert.match(l.director('report').stdout, /خطة رئيسية تنتظر موافقة المالك/);
    assert.match(l.director('main-plan', '--approve', h).stderr, /approving the main plan is the owner's decision/);
    assert.equal(l.director('main-plan', '--approve', h, '--owner-said', 'نعم').status, 0);
    writeFileSync(p, JSON.stringify({ ...plan('gate', 'S3'), readiness: { summary: 'nothing needed', items: [] } }));
    assert.match(l.director('plan', '--file', p).stderr, /plan refused: the main plan is at stage S1/);
    assert.match(l.director('main-plan', '--allow', 'S3').stderr, /is the owner's decision/);
    assert.match(l.director('main-plan', '--allow', 'S3', '--owner-said', 'قدّمها').stdout, /ahead of S1, S2/);
    const out = l.director('plan', '--file', p);
    assert.match(out.stderr, /^Main plan: stage S3 \(3 of 3\)/m);
    assert.match(out.stderr, /OUT OF ORDER by the owner's decision \(«قدّمها»\): stage S1 waits/);
    assert.ok(out.stderr.indexOf('Main plan:') < out.stderr.indexOf('Plan: gate'), 'the position comes first');
    const rep = l.director('report').stdout.split('\n');
    assert.match(rep[1], /الخطة الرئيسية: المرحلة 1 من 3 — Engine and runner/);
    assert.match(rep[2], /تقدر تستخدم اليوم: لا شيء بعد/);
    assert.match(l.director('main-plan', '--close', 'S1', '--owner-said', 'نعم').stderr, /evidence/);
    assert.equal(l.director('main-plan', '--close', 'S1', '--evidence', 'run 12', '--owner-said', 'نعم').status, 0);
    assert.match(l.director('report').stdout, /تقدر تستخدم اليوم: run a small task with real agents/);
  } finally {
    l.cleanup();
  }
});

test('J: the manager is told to record the stages, to stay in them, and to report the stage before any count', () => {
  assert.match(
    read('templates/manager/AGENTS.md'),
    /\*\*The main plan is the project's order, and you do not leave it\.\*\*/
  );
  assert.match(
    read('templates/manager/AGENTS.md'),
    /say first the stage of the main plan and what the owner can use today, never a count of tasks alone/
  );
  assert.match(read('templates/manager/guides/start.md'), /## The main plan, before the first plan \(v0\.13\.14\)/);
  assert.match(read('skills/director-plan/SKILL.md'), /does the stage end without it\? If it does, leave it out/);
  assert.match(read('skills/director-run/SKILL.md'), /Open it with where the project is/);
  assert.match(read('templates/manager/tool-docs.md'), /## The main plan \(v0\.13\.14\)/);
});
