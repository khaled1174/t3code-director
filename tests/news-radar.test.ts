// v0.4.4: what the first real project (news-radar, 3 December 2026) showed. Eight tasks were verified in two plans, and the
// owner was stopped once, by a run limit nobody had asked them about. The fixtures are that project's two plan files and its
// record as it stood at the stop (28 of 30 runs used, T5 needing one repair, T6 not started).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director, describePlan, worstCaseRuns } from '../src/director.ts';
import { sourcePolicy } from '../src/evidence.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const here = dirname(fileURLToPath(import.meta.url)),
  FX = join(here, 'fixtures/news-radar'),
  root = join(here, '..');
const json = (name: string) => JSON.parse(readFileSync(join(FX, name), 'utf8'));
const text = (path: string) => readFileSync(join(root, path), 'utf8');
const last = (f: any) => {
  const s = f.adapter.sends.at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt) };
};
const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const review = async (f: any, ok: boolean) => {
  await f.d.dispatchReview(f.d.all('attempt').at(-1).taskId, 'review', f.adapter);
  const a = f.d.all('attempt').at(-1),
    c = last(f).contract;
  f.adapter.finish(a, {
    taskId: c.taskId,
    attemptId: c.attemptId,
    status: ok ? 'pass' : 'fail',
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, ok])),
    findings: ok
      ? []
      : [
          {
            severity: 'blocking',
            criterion: c.criteria[0],
            claim: 'GET /??useful=1 is read as the filter',
            evidence: 'src/server.js:107'
          }
        ]
  });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
/** The real record at the stop, loaded into a fresh state file whose sessions point at a folder that exists here. */
function recordAtStop(workspace: string) {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'director-nr-'))),
    state = join(dir, 'state.sqlite'),
    d = new Director(state);
  for (const [kind, id, value] of json('record-at-t5-stop.json')) {
    if (kind === 'meta') continue;
    d.put(kind, id, kind === 'session' ? { ...value, workspace } : value);
  }
  d.setHome(dir); // the record as it stood in its own folder (v0.6.2 asks where a record with no home belongs)
  return {
    d,
    state,
    dir,
    cleanup() {
      d.close();
      rmSync(dir, { recursive: true, force: true });
    }
  };
}

test('item 29: the plan that stopped the owner is now flagged before approval, and a plan with no maxRuns gets the worst case', () => {
  const f = fixture();
  try {
    const v1 = json('plan-v1.json');
    assert.equal(v1.tasks.length, 8);
    assert.equal(v1.maxRuns, 30);
    assert.equal(worstCaseRuns(8, 2), 48);
    assert.equal(worstCaseRuns(2, 2), 12);
    assert.equal(worstCaseRuns(3, 0), 6);
    assert.equal(worstCaseRuns(100, 10), 1000);
    const summary = describePlan(v1, 'h');
    assert.match(summary, /WARNING: maxRuns=30 is below the worst case 48 \(8 tasks x 3 rounds x 2 runs\)/);
    assert.match(summary, /a limit the owner decides/);
    // The second plan of that project was sized by the owner's rule: no warning.
    const v11 = json('plan-v1.1.json');
    assert.equal(v11.maxRuns, 12);
    assert.doesNotMatch(describePlan(v11, 'h'), /below the worst case/);
    assert.doesNotMatch(describePlan({ ...v1, maxRuns: 48 }, 'h'), /below the worst case/);
    // Left out, the limit is the worst case: the only stop a limit then causes is a task past its repair limit.
    const open: any = plan(8);
    delete open.maxRuns;
    const h = f.d.setPlan(open);
    assert.equal(f.d.get('plan').spec.maxRuns, 48);
    assert.doesNotMatch(describePlan(f.d.get('plan').spec, h), /below the worst case/);
    const strict: any = { ...plan(4), title: 'no repairs', maxRepairs: 0 };
    delete strict.maxRuns;
    f.d.setPlan(strict);
    assert.equal(f.d.get('plan').spec.maxRuns, 8);
    const kept: any = { ...plan(4), title: 'owner chose', maxRuns: 9 };
    f.d.setPlan(kept);
    assert.equal(f.d.get('plan').spec.maxRuns, 9, 'a limit the owner chose is kept as given');
    assert.match(describePlan(f.d.get('plan').spec, 'h'), /WARNING: maxRuns=9 is below the worst case 24/);
    assert.throws(() => f.d.setPlan({ ...plan(2), title: 'bad', maxRepairs: 11 } as any), /invalid limits/);
    assert.throws(
      () => f.d.setPlan({ ...plan(2), title: 'bad2', maxRuns: undefined, maxRepairs: 1.5 } as any),
      /invalid limits/
    );
  } finally {
    f.cleanup();
  }
});

test('item 30: the plan summary says what observe and enforce do when a protected path changes', () => {
  const v1 = json('plan-v1.json');
  assert.equal(v1.protectedMode, 'observe');
  const seen = describePlan(v1, 'h');
  assert.match(seen, /Protected paths \(observe\): tests, scripts\/verify\.js/);
  assert.match(seen, /observe: .*recorded and marked on the task; the work continues and nothing stops/);
  assert.doesNotMatch(seen, /enforce: /);
  const enforced = describePlan({ ...v1, protectedMode: undefined }, 'h');
  assert.match(enforced, /enforce: .*stops the task for the owner \(protected_changed; exit: accept or abandon\)/);
  assert.doesNotMatch(enforced, /observe: /);
  const none = describePlan({ ...plan(1), protectedPaths: [] }, 'h');
  assert.doesNotMatch(none, /observe: |enforce: /);
});

test('item 27: "none" is not a team; no sub-agents is said by clearing the choice, and then the coordinator is told to do the work', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(2)));
    // The text the manager recorded live. It made all fourteen execute messages of the first plan say "delegate".
    for (const said of [
      "none: the coordinator does each task's work itself",
      'None',
      ' no sub-agents',
      'nobody',
      'N/A',
      'without',
      'بدون',
      'بلا وكلاء فرعيين',
      'لا أحد',
      'لا يوجد: المنسق ينفذ بنفسه'
    ])
      assert.throws(() => f.d.setTeam({ subagents: { text: said } }, 'بدون سب إيجنت'), /--no-subagents/, said);
    assert.equal(f.d.team().subagents, undefined, 'a refused text records nothing');
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'team_changed').length, 0);
    // Names that merely begin like "no" are still a team.
    for (const said of [
      'Nova 3 at high effort, one at a time',
      'Nonexistent Labs agent via skill lanes',
      'Codex gpt-6.2-sol, high effort'
    ]) {
      f.d.setTeam({ subagents: { text: said } }, 'كذا');
      assert.equal(f.d.team().subagents!.text, said);
    }
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(last(f).prompt, /Do not do this task's work yourself: delegate/);
    assert.ok(last(f).contract.team);
    await done(f);
    await review(f, true);
    // What the owner said on 3 December, recorded the way the engine understands it.
    f.d.setTeam({ subagents: null }, 'بدون سب إيجنت، المنسق ينفذ بنفسه');
    await f.d.dispatch('T2', null, f.adapter);
    assert.match(last(f).prompt, /Implement only this task; preserve unrelated work\./);
    assert.doesNotMatch(last(f).prompt, /delegate it to sub-agents|How to coordinate/);
    assert.equal(last(f).contract.team, undefined);
    // Per task as well.
    assert.throws(() => f.d.setTeam({ task: 'T2', subagents: { text: 'none' } }, 'x'), /--no-subagents/);
  } finally {
    f.cleanup();
  }
});

test('item 27, command line: --no-subagents clears, a "none" text is refused with the way out, and the two flags do not mix', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    let r = l.director('team', '--subagents', 'Codex gpt-6.2-sol at high effort', '--owner-said', 'كوديكس');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).team.subagents.text, 'Codex gpt-6.2-sol at high effort');
    r = l.director(
      'team',
      '--subagents',
      "none: the coordinator does each task's work itself",
      '--owner-said',
      'No sub-agents'
    );
    assert.equal(r.status, 1);
    assert.match(r.stderr, /team --no-subagents --owner-said/);
    assert.equal(
      JSON.parse(l.director('team').stdout).team.subagents.text,
      'Codex gpt-6.2-sol at high effort',
      'the refused change left the team as it was'
    );
    r = l.director('team', '--no-subagents', '--subagents', 'Codex', '--owner-said', 'x');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not both/);
    r = l.director('team', '--no-subagents');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /owner/);
    r = l.director('team', '--no-subagents', '--owner-said', 'بدون سب إيجنت، المنسق ينفذ بنفسه');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).team.subagents, undefined);
    assert.match(l.director('help').stdout, /--no-subagents/);
    assert.match(l.director('help').stdout, /v0\.13\.12/);
  } finally {
    l.cleanup();
  }
});

test('item 28: the run account is told before the limit is hit, with the exits that exist and no other', async () => {
  const f = fixture();
  try {
    const p: any = plan(3);
    p.maxRuns = 4;
    f.d.approve(f.d.setPlan(p));
    assert.deepEqual(f.d.runs(), { max: 4, used: 0, left: 4, needed: 6, short: true });
    assert.match(f.d.nextStep('T1'), /run limit cannot cover what is left \(4 of 4 runs left, at least 6 needed\)/);
    // v0.13.1 (B3): nothing is spent until the owner chose to spend what is left.
    await assert.rejects(f.d.dispatch('T1', null, f.adapter), /nothing spends a run until the owner chooses/);
    f.d.spend('spend the four');
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await review(f, true);
    await f.d.dispatch('T2', null, f.adapter);
    await done(f);
    await review(f, false);
    assert.equal(f.d.task('T2').state, 'needs_fix');
    assert.deepEqual(f.d.runs(), { max: 4, used: 4, left: 0, needed: 4, short: true });
    const next = f.d.brief('T2').next as string;
    assert.match(next, /0 of 4 runs left, at least 4 needed/);
    assert.match(next, /exactly these exits and no other/);
    assert.match(next, /abandon --reason/);
    // v0.5.0: the checks passed and only the reviewer's finding stands, so the owner may also take the task as it is.
    assert.match(
      next,
      /\(3\) if the owner takes T2 as it is, with the reviewer's finding on record: `\.\/director accept --task T2 --reason/
    );
    assert.doesNotMatch(next, /does not apply/);
    // v0.13.1 (B1): the decision is one sentence for the plan, whatever task it is asked about: its third exit is T2's, also under T3.
    assert.match(f.d.nextStep('T3'), /\(3\) if the owner takes T2 as it is/, 'the same exits under every task');
    assert.doesNotMatch(
      next,
      /dispatch --task T2/,
      'it does not tell the manager to send a repair the limit will refuse'
    );
    assert.deepEqual(f.d.brief('T2').runs, f.d.runs());
  } finally {
    f.cleanup();
  }
  // With room left, the same state gets the ordinary advice, and the direction goes by file.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(2)));
    await g.d.dispatch('T1', null, g.adapter);
    await done(g);
    await review(g, false);
    assert.deepEqual(g.d.runs(), { max: 10, used: 2, left: 8, needed: 4, short: false });
    assert.match(g.d.nextStep('T1'), /dispatch --task T1 --direction-file <file>/);
    assert.doesNotMatch(g.d.nextStep('T1'), /--direction "/);
    await g.d.dispatch('T1', null, g.adapter);
    assert.equal(g.d.runs()!.needed, 3, 'a run in flight still needs its review');
    await done(g);
    assert.equal(g.d.runs()!.needed, 3);
    await review(g, true);
    assert.match(g.d.nextStep('T1'), /dispatch --task T2 --direction-file <file>/);
    assert.deepEqual(g.d.runs(), { max: 10, used: 4, left: 6, needed: 2, short: false });
    // The account is the current plan's: a new plan starts from zero, whatever the one before it spent.
    await g.d.dispatch('T2', null, g.adapter);
    await done(g);
    assert.equal(g.d.runs()!.needed, 1, 'reported: only its review is left');
    await g.d.dispatchReview('T2', 'review', g.adapter);
    assert.equal(g.d.task('T2').state, 'verifying');
    assert.deepEqual(
      g.d.runs(),
      { max: 10, used: 6, left: 4, needed: 0, short: false },
      'a review in flight is already counted as used'
    );
    {
      const a = g.d.all('attempt').at(-1),
        c = last(g).contract;
      g.adapter.finish(a, {
        taskId: c.taskId,
        attemptId: c.attemptId,
        status: 'pass',
        sourceHash: c.sourceHash,
        criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
        findings: []
      });
      await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    }
    assert.equal(g.d.task('T2').state, 'verified_done');
    g.d.approve(g.d.setPlan({ ...plan(1), title: 'the next plan' }));
    assert.deepEqual(g.d.runs(), { max: 10, used: 0, left: 10, needed: 2, short: false });
    assert.equal(g.d.all('attempt').length, 6);
    // Exactly enough is enough: two tasks, four runs, nothing has failed yet.
    const e = fixture();
    try {
      const exact: any = { ...plan(2), title: 'exactly enough', maxRuns: 4 };
      e.d.approve(e.d.setPlan(exact));
      assert.deepEqual(e.d.runs(), { max: 4, used: 0, left: 4, needed: 4, short: false });
      assert.doesNotMatch(e.d.nextStep('T1'), /run limit cannot cover/);
    } finally {
      e.cleanup();
    }
  } finally {
    g.cleanup();
  }
});

test('items 28, 29 and 31 on the real record at the stop: the report names the limit, the exits and the fingerprint mode', () => {
  const project = realpathSync(mkdtempSync(join(tmpdir(), 'director-nr-project-')));
  const r = recordAtStop(project);
  try {
    assert.equal(r.d.task('T5').state, 'needs_fix');
    assert.equal(r.d.task('T6').state, 'ready');
    assert.deepEqual(r.d.runs(), { max: 30, used: 28, left: 2, needed: 4, short: true });
    r.d.close();
    const env = { ...process.env, DIRECTOR_NO_RELAY: '1' },
      report = () => spawnSync(bin, ['report', '--state', r.state], { encoding: 'utf8', env });
    let out = report();
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /التشغيلات: 28 من 30 \(الحد أقل من أسوأ حالة: 48\)/);
    assert.match(out.stdout, /الباقي \(2\) لا يكفي لإتمام الخطة حتى بلا أي إصلاح جديد \(يلزم 4 على الأقل\)/);
    assert.match(out.stdout, /abandon --reason/);
    assert.match(out.stdout, /لا يوجد accept بملاحظة المراجع لهذه الحالة/);
    assert.match(out.stdout, /T5: needs_fix/);
    // Team as recorded live, shown as it is; fingerprint mode for a folder that is not a repository, then for one that is.
    assert.match(out.stdout, /الوكلاء الفرعيون: none: the coordinator does each task's work itself/);
    assert.match(out.stdout, /البصمة: بلا Git؛ كل ملف داخل المشروع يُحسب/);
    assert.match(out.stdout, /\.gitignore لا أثر لها/);
    assert.equal(spawnSync('git', ['init', '-q', project], { encoding: 'utf8' }).status, 0);
    out = report();
    assert.match(out.stdout, /البصمة: وضع Git؛ ما تستثنيه \.gitignore لا يُحسب/);
    assert.doesNotMatch(out.stdout, /بلا Git/);
    rmSync(project, { recursive: true, force: true });
    out = report();
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /البصمة: مجلد المشروع غير مقروء الآن/);
  } finally {
    try {
      r.cleanup();
    } catch {
      rmSync(r.dir, { recursive: true, force: true });
    }
    rmSync(project, { recursive: true, force: true });
  }
});

test('item 31: the fingerprint mode is the one the fingerprint really uses', async () => {
  const f = fixture();
  try {
    assert.equal(sourcePolicy(f.project), 'filesystem');
    assert.equal(f.d.source(f.project).policy.startsWith('filesystem-source-v1'), true);
    // Without Git a run-time file is counted and .gitignore changes nothing; with Git the ignored folder is not counted.
    writeFileSync(join(f.project, '.gitignore'), 'data/\n');
    const before = f.d.source(f.project).hash;
    mkdirSync(join(f.project, 'data'));
    writeFileSync(join(f.project, 'data', 'news.sqlite'), 'run 1');
    assert.notEqual(f.d.source(f.project).hash, before, 'no Git: the database is drift');
    assert.equal(spawnSync('git', ['init', '-q', f.project]).status, 0);
    assert.equal(sourcePolicy(f.project), 'git');
    assert.equal(f.d.source(f.project).policy.startsWith('git-source-v1'), true);
    const git = f.d.source(f.project).hash;
    writeFileSync(join(f.project, 'data', 'news.sqlite'), 'run 2');
    assert.equal(f.d.source(f.project).hash, git, 'Git: the ignored database is not drift');
    assert.equal(sourcePolicy(join(f.project, 'missing')), 'unreadable');
  } finally {
    f.cleanup();
  }
});

test('item 32: a direction that the shell emptied is refused with the way out; a file always works', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const planFile = join(l.mgr, 'plans', 'p.json');
    writeFileSync(
      planFile,
      JSON.stringify({
        title: 'two',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    assert.doesNotMatch(l.director('report').stdout, /التشغيلات/, 'no plan, no run account');
    const hash = l.director('plan', '--file', planFile).stdout.trim();
    assert.equal(l.director('approve', '--hash', hash, '--owner-said', 'موافق').status, 0);
    assert.match(
      l.director('report').stdout,
      /التشغيلات: 0 من 6\n/,
      'one task, two repairs allowed: the limit is the worst case and is not flagged'
    );
    let r = l.director('dispatch', '--task', 'T1', '--direction', '');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /direction is empty/);
    assert.match(r.stderr, /--direction-file/);
    assert.match(r.stderr, /backticks/);
    r = l.director('dispatch', '--task', 'T1', '--direction', '   ');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /direction is empty/);
    r = l.director('dispatch', '--task', 'T1', '--direction');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /direction is empty/);
    const file = join(l.mgr, 'd1.md');
    writeFileSync(file, '');
    r = l.director('dispatch', '--task', 'T1', '--direction-file', file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /direction is empty/);
    r = l.director('dispatch', '--task', 'T1', '--direction-file', file, '--direction', 'x');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not both/);
    assert.equal(l.read().messages.W, undefined, 'nothing was sent by a refused command');
    // Backticks and $(...) in a file reach the coordinator as written.
    writeFileSync(
      file,
      DIRECTION.first('Then run `npm run fetch` once against the real config and report $(its counts).')
    );
    r = l.director('dispatch', '--task', 'T1', '--direction-file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      l.read().messages.W[0].text,
      /Then run `npm run fetch` once against the real config and report \$\(its counts\)\./
    );
    // A direction that begins with dashes is fine in a file; inline it would be the next flag swallowed as the text.
    assert.equal(l.director('collect', '--task', 'T1').status, 0);
    writeFileSync(file, '--- look at the README first ---\n' + DIRECTION.review());
    r = l.director('verify', '--task', 'T1', '--direction', '--thread');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /direction is empty/);
    r = l.director('verify', '--task', 'T1', '--direction-file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.equal(l.director('collect', '--task', 'T1').status, 0);
    const end = l.director('report').stdout;
    assert.match(end, /T1: verified_done/);
    assert.doesNotMatch(end, /التشغيلات/, 'a finished plan prints no run account');
  } finally {
    l.cleanup();
  }
});

test('items 27 to 33 in the words the manager reads', () => {
  const agents = text('templates/manager/AGENTS.md'),
    run = text('skills/director-run/SKILL.md'),
    planSkill = text('skills/director-plan/SKILL.md'),
    setup = text('skills/director-setup/SKILL.md'),
    docs = text('templates/manager/tool-docs.md');
  // v0.13.0: the method moved to the guides (docs/evidence/v0.13.0/test-changes.md); each sentence is asserted where it now lives.
  const start = text('templates/manager/guides/start.md'),
    stops = text('templates/manager/guides/stops.md'),
    guides = ['start', 'team', 'stops', 'map-and-skills'].map(g => text(`templates/manager/guides/${g}.md`));
  // 27: sub-agents are optional, and "none" is never a text.
  for (const t of [agents, start])
    assert.doesNotMatch(t, /It does not do the work itself: it hands each task to sub-agents/);
  assert.match(start, /without sub-agents it does each task's work itself/);
  assert.match(start, /\*\*Sub-agents:\*\* optional\./);
  assert.match(start, /team --no-subagents --owner-said/);
  assert.match(start, /Never write "none" as the sub-agents text/);
  // 28: no option without a command.
  assert.match(
    agents,
    /before you offer the owner an option, make sure `\.\/director` has a command for it in that state/
  );
  assert.match(
    stops,
    /`accept` exists for three things: source drift, a protected-path change, and a reviewer's blocking finding on work whose machine checks pass/
  );
  // 29: a limit that can stop the work is a decision.
  assert.match(agents, /A limit that can stop the work is the owner's decision, not a number in the summary/);
  assert.match(start, /Leave `maxRuns` out of the plan file/);
  assert.match(planSkill, /Leave `maxRuns` out/);
  assert.match(planSkill, /tasks × \(maxRepairs \+ 1\) × 2/);
  // 30: observe and enforce are explained where the manager plans, and in its reference.
  assert.match(planSkill, /`observe`: it is recorded .*nothing stops and the owner has nothing to decide/);
  assert.match(planSkill, /`enforce` \(the default\): the task stops for the owner as `protected_changed`/);
  assert.match(docs, /## Protected paths: observe and enforce/);
  // 31: the two fingerprint modes, with the very names the code skips, and the question the setup asks.
  // v0.13.4 (formatting, docs/DESIGN-0.13.4.md): the same declaration, with the formatter's spaces and one name per line allowed.
  const skipped = /const excluded\s*=\s*new Set\(\[([^\]]+)\]\)/
    .exec(text('src/evidence.ts'))![1]
    .split(',')
    .map(s => s.trim().slice(1, -1));
  assert.ok(skipped.length >= 8);
  for (const name of skipped)
    assert.ok(docs.includes('`' + name + '`'), `tool-docs.md does not name ${name}, which the fingerprint skips`);
  assert.match(docs, /\*\*No Git:\*\* every file in the project counts/);
  assert.match(docs, /A `\.gitignore` has no effect/);
  assert.match(setup, /\| Run-time files \|/);
  assert.match(setup, /they run `git init` themselves/);
  assert.match(setup, /Whether the project is a Git repository/);
  // 32: directions go by file. The only inline form left in the instructions is the warning against it.
  // v0.13.0: the warning has one home, the boundaries of AGENTS.md; the run skill keeps the method (--direction-file) and names no inline form.
  for (const [name, t, n] of [
    ['AGENTS.md', agents, 1],
    ['director-run', run, 0],
    ...guides.map((g, i) => [`guide ${i}`, g, 0])
  ] as [string, string, number][]) {
    if (n) assert.match(t, /--direction-file/, name);
    assert.equal(
      (t.match(/--direction "/g) ?? []).length,
      n,
      `${name}: ${n ? 'one mention of the inline form, the warning' : 'no inline form'}`
    );
  }
  assert.match(run, /--direction-file/);
  assert.match(agents, /Never pass a direction inline with `--direction "…"`/);
  assert.match(run, /Always pass it with `--direction-file`/);
  // 33: setup the project needs is planned, not asked about.
  for (const t of [agents, run]) assert.doesNotMatch(t, /candidate project skill: say so to the owner/);
  assert.match(run, /candidate project skill: write it in `notes\.md`/);
  assert.match(run, /Do not ask the owner whether to do this/);
  assert.match(run, /This is a report, not a question/);
  assert.match(agents, /which setup the next plan needs when it can be undone/);
  assert.match(setup, /Do not ask about a setup task separately/);
  // The manager folder a new project gets carries all of it.
  const dir = mkdtempSync(join(tmpdir(), 'director-new-'));
  try {
    assert.equal(spawnSync(bin, ['new', '--dir', join(dir, 'm')], { encoding: 'utf8' }).status, 0);
    assert.equal(readFileSync(join(dir, 'm', 'AGENTS.md'), 'utf8'), agents);
    assert.equal(readFileSync(join(dir, 'm', 'tool-docs.md'), 'utf8'), docs);
    assert.equal(readFileSync(join(dir, 'm', '.claude/skills/director-setup/SKILL.md'), 'utf8'), setup);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
