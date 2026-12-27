// v0.16.0 (docs/PLAN-0.14-0.17.md, "0.16.0: the work goes on"; docs/DESIGN-0.16.0.md): a stage runs to its end and the next one begins, with one
// message to the owner instead of many questions. Real SQLite files and repositories; the scripted T3 of the other tests.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describePlan } from '../src/director.ts';
import { describeMainPlan, EXIT_ROUNDS, normalizeMainPlan } from '../src/mainplan.ts';
import { neverFails, REMIND_AT } from '../src/mandate.ts';
import { ownerText, tellOwner } from '../src/tell.ts';
import * as G from '../src/delivery.ts';
import { closePr, ghCalls, mergePr, prs, scratch, sendReview, sendWork, setBase, sh } from './delivery-lab.ts';
import { heard, notifyOn } from './notice-lab.ts';
import { bin, lab } from './cli-lab.ts';
import {
  FAIL,
  MAIN,
  MAIN3,
  TEAM,
  approvals,
  carry,
  chat,
  collect,
  doTask,
  exitCheck,
  good,
  letters,
  notices,
  reply,
  reviewFails,
  step,
  submit,
  useUp,
  verdicts,
  world,
  type World
} from './mandate-lab.ts';

after(() => rmSync(scratch, { recursive: true, force: true }));
const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const cli = (x: World, ...args: string[]) =>
  spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src/cli.ts'), ...args, '--state', x.d.file],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );
const within = async (f: (x: World) => Promise<any>, o: any = {}) => {
  const x = await world({ main: MAIN3, ...o });
  try {
    await f(x);
  } finally {
    x.cleanup();
  }
};
/** A plan of this stage that the decider passes; its tasks are the ids given. */
const go = async (x: World, title: string, tasks: any[], stage: any = {}, over: any = {}) => {
  const id = x.d.mainPlan()!.stages.find(s => !s.closed)!.id,
    r = await submit(x, good(title, { stage: { id, closes: 'all of it', ...stage }, tasks, ...over }));
  assert.equal(x.d.get('control').approved, r.h, JSON.stringify(r.d));
  return r.h;
};
const t = (x: World, id: string) => x.d.task(id);
const entry = (x: World, id = 'L1') => x.d.get('review-list', id);
const clean = (x: World) => assert.equal(sh(x.project, 'status', '--porcelain'), '');
const relay = (x: World) => x.d.tick(x.adapter, { collect: true, notify: 'decisions', whenIdle: true });
const woken = (x: World) => x.adapter.sends.filter((s: any) => s.threadId === 'manager').map((s: any) => s.prompt);
const stages = (x: World) => x.d.mainPlan()!.stages.map((s: any) => s.closed?.via ?? null);
const runsOf = (x: World, stage = 'S1') => x.d.all('exit-run').filter((r: any) => r.stage === stage);

// ------------------------------------------------------------------ 1. the main plan
test("1a: exitChecks and ownerSees are read as a task's checks are, are part of the hash, and an older main plan keeps its own", () =>
  within(async x => {
    const S = MAIN3.stages[0],
      bad = (over: any) => () => normalizeMainPlan({ ...MAIN3, stages: [{ ...S, ...over }] });
    assert.throws(bad({ ownerSees: false }), /ownerSees of stage S1 is true, or left out/);
    assert.throws(bad({ exitChecks: [] }), /exitChecks of stage S1: a list of 1 to 20/);
    assert.throws(
      bad({
        exitChecks: [
          { id: 'a', argv: ['x'] },
          { id: 'a', argv: ['y'] }
        ]
      }),
      /an id is used twice/
    );
    assert.throws(bad({ exitChecks: [{ id: 'a', argv: [] }] }), /argv is the program/);
    assert.throws(bad({ exitChecks: [{ id: 'a', argv: ['x'], timeoutMs: 600001 }] }), /timeoutMs is 1 to 600000/);
    assert.throws(bad({ exitChecks: [{ id: 'a', argv: ['x'], cwd: '/' }] }), /and nothing else/);
    assert.throws(bad({ exitchecks: [] }), /unknown exitchecks/);
    // Nothing is added to a stage that has neither, so the hash of 0.13.14 to 0.15 stands.
    assert.deepEqual(Object.keys(normalizeMainPlan(MAIN).stages[0]), ['id', 'title', 'usable', 'exit']);
    assert.doesNotMatch(describeMainPlan(normalizeMainPlan(MAIN), 'h'), /closed by|WITHOUT you/);
    const h = x.d.setMainPlan({ ...MAIN3, title: 'again' }),
      other = x.d.setMainPlan({ ...MAIN3, title: 'again', stages: MAIN3.stages.map(s => ({ ...s, ownerSees: true })) });
    assert.notEqual(h, other);
    x.d.withdrawMainPlan();
    assert.equal(x.d.mandate()!.state, 'active', 'a draft changes nothing');
  }));

test('1d: an exit check that can never fail is refused with the main plan, and one behind a package script does not close its stage', async () => {
  const sh_ = (line: string, flag = '-c') => ['bash', flag, line];
  for (const argv of [
    ['true'],
    ['echo', 'done'],
    ['env', 'CI=1', 'true'],
    sh_('npm test || true'),
    sh_('npm test; echo done'),
    sh_('npm test | tee log.txt'),
    sh_('npm test\nexit 0'),
    sh_('cd app && npm test || exit 0'),
    sh_('echo a && echo b')
  ])
    assert.equal(neverFails(argv, ''), true, argv.join(' '));
  for (const argv of [
    [process.execPath, 'tests/exit.js', 'S1'],
    ['node', '-e', 'process.exit(1)'],
    ['npm', 'test'],
    sh_('npm test'),
    sh_('npm test && echo done'),
    sh_('echo go; npm test'),
    sh_('set -e; npm test; echo done'),
    sh_('npm test; echo done', '-ec'),
    sh_('npm test || exit 1'),
    sh_('false || npm test'),
    ['exit', '1']
  ])
    assert.equal(neverFails(argv, ''), false, argv.join(' '));
  assert.throws(
    () =>
      normalizeMainPlan({
        ...MAIN3,
        stages: [{ ...MAIN3.stages[0], exitChecks: [{ id: 'E', argv: sh_('npm test || true') }] }]
      }),
    /E can never fail .*so it proves nothing/
  );
  await within(
    async x => {
      writeFileSync(
        join(x.project, 'package.json'),
        JSON.stringify({ scripts: { accept: 'node nothing.js || true' } })
      );
      sh(x.project, 'add', '-A');
      sh(x.project, 'commit', '-q', '-m', 'a script');
      x.d.put('delivery', x.d.deliveryRecord().root, {
        ...x.d.deliveryRecord(),
        head: sh(x.project, 'rev-parse', 'HEAD')
      });
      await collect(x);
      assert.deepEqual([stages(x)[0], runsOf(x)[0].passed], [null, true]);
      assert.match(runsOf(x)[0].his, /ends well whatever the project is/);
    },
    { main: { ...MAIN3, stages: [{ ...MAIN3.stages[0], exitChecks: [{ id: 'E', argv: ['npm', 'run', 'accept'] }] }] } }
  );
});

test('1b: the summary says plainly which stages close without the owner, on which commands, and after how many failures they are asked', () => {
  const m = normalizeMainPlan({
      ...MAIN3,
      stages: [MAIN3.stages[0], { ...MAIN3.stages[1], ownerSees: true }, { ...MAIN.stages[0], id: 'S3' }]
    }),
    said = describeMainPlan(m, 'h');
  assert.match(
    said,
    /WARNING: DECISION for the owner: under a mandate of yours stage S1 closes WITHOUT you.*You close: S2, S3\. Exit checks that still fail after 3 plans that were to end the stage, or after 8 plans in all, become your question/
  );
  assert.match(
    said,
    /Stage S1:[\s\S]*closed by: the director under a mandate, without the owner, when these pass\n {6}runs \[S1 is there\]: \[/
  );
  assert.match(
    said,
    /Stage S2:[\s\S]*closed by: the owner, who looks at it first; these run before that\n {6}runs \[S2 is there\]/
  );
});

test('1c: a closed stage whose checks change in a new version is open again', () =>
  within(
    async x => {
      x.d.closeStage('S1', 'seen', chat);
      const next = (over: any) =>
        x.d.approveMainPlan(
          x.d.setMainPlan({
            ...MAIN3,
            title: `v${Math.random()}`,
            stages: [{ ...MAIN3.stages[0], ...over }, ...MAIN3.stages.slice(1)]
          }),
          chat
        );
      assert.ok(next({}).stages[0].closed);
      assert.ok(!next({ exitChecks: [exitCheck('other')] }).stages[0].closed);
    },
    { grant: false }
  ));

// ------------------------------------------------------------------ 2. only under an active mandate
test('2: with no mandate, in shadow, suspended or revoked, a spent task, a finished stage and a base are what 0.15 made of them', async () => {
  const ways: Record<string, (x: World) => Promise<any>> = {
    none: async () => {},
    shadow: async x => {
      await x.d.grantMandate({ shadow: true }, 'try it', x.adapter);
    },
    revoked: async x => {
      await x.d.grantMandate({}, 'go on', x.adapter);
      x.d.revokeMandate('no more');
    },
    suspended: async x => {
      await x.d.grantMandate({}, 'go on', x.adapter);
    }
  };
  for (const [name, set] of Object.entries(ways))
    await within(
      async x => {
        x.d.setTeam(TEAM, 'the same');
        await set(x);
        const plan = good('second', { tasks: [step('T1'), step('S1')] });
        x.d.approve(x.d.setPlan(plan), chat);
        assert.equal(x.d.deliveryRecord().stands, name === 'suspended' ? true : undefined, name);
        if (name === 'suspended') {
          const m = x.d.mandate();
          x.d.put('mandate', 'main', { ...m, state: 'suspended', why: 'review: full-access' });
          x.access.review = 'full-access';
        }
        const spent = await useUp(x, 'T1', 'other');
        assert.deepEqual(
          [spent.state, spent.reason, spent.held, spent.entry],
          ['awaiting_owner', 'repair_limit', undefined, undefined],
          name
        );
        assert.equal(
          notices(x, 'repair_limit').some((e: any) => e.type === 'needs_owner'),
          true,
          name
        );
        // A question can be written down while the mandate is suspended: it goes out when the mandate is back.
        const ask = () => x.d.ask({ text: 'which one', recommend: 'the first' });
        if (name === 'suspended') assert.equal(ask().id, 'Q1');
        else assert.throws(ask, /no mandate is in force/);
        x.d.accept('T1', 'as it is');
        assert.equal(t(x, 'T1').verification.kind, 'owner-accepted');
        assert.equal('via' in t(x, 'T1').acceptance, false);
        await collect(x);
        await doTask(x, 'S1');
        for (let i = 0; i < 3; i++) {
          x.clock.t += 11 * x.d.idleMs;
          await collect(x);
        }
        assert.deepEqual(stages(x), [null, null, null], name);
        for (const k of ['review-list', 'exit-run', ...(name === 'suspended' ? [] : ['question'])])
          assert.equal(x.d.all(k).length, 0, `${name}: ${k}`);
        assert.equal(letters(x).length, 0, name);
        assert.equal(x.d.stageOpen(), name === 'suspended', name);
      },
      { grant: false }
    );
});

// ------------------------------------------------------------------ 3. the review list
test("3a: repairs used up, checks pass, no danger: set aside as accepted by the mandate, on the list, and never in the owner's name", () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1'), step('S1', { dependsOn: ['T1'] })]);
    const done = await useUp(x, 'T1', 'other');
    assert.deepEqual(
      [done.state, done.acceptance.via, done.acceptance.entry, done.acceptance.was],
      ['accepted', 'mandate', 'L1', 'repair_limit']
    );
    assert.equal(done.verification.kind, 'mandate-accepted');
    assert.equal('reason' in done.acceptance, false, 'no words of the owner');
    const e = entry(x);
    assert.deepEqual(
      [e.id, e.taskId, e.planHash, e.stage, e.risk, e.source, e.held, e.decided],
      ['L1', 'T1', x.d.get('plan').hash, 'S1', 'other', done.lastFail.sourceHash, undefined, undefined]
    );
    assert.match(e.finding, /the empty input is wrong/);
    assert.equal(x.d.all('inbox').filter((e: any) => e.type === 'accepted').length, 1, 'the manager is told once');
    assert.equal(x.d.owedToOwner().length, 0, 'and the owner not yet');
    // Committed, and what waited for it starts.
    const said = sh(x.project, 'log', '-1', '--format=%B');
    assert.match(
      said,
      /Review: set aside under the owner's mandate with a reviewer's finding standing, in their review list \(L1\); the owner has not accepted it/
    );
    for (const text of [said, x.d.prBody(), cli(x, 'report').stdout, x.d.nextStep('T1', { type: 'accepted' })]) {
      assert.doesNotMatch(text, /accepted by the owner|قبلها المالك|قبلتها أنت/);
      assert.match(text, /set aside under the/.test(text) ? /set aside under the/ : /بالتفويض/);
    }
    assert.match(x.d.prBody(), /T1 used up its repairs and was set aside under the owner's mandate/);
    assert.match(x.d.nextStep('T1', { type: 'accepted' }), /never say that they did\. Then: .*dispatch --task S1/s);
    await doTask(x, 'S1');
    assert.deepEqual(stages(x), ['mandate', null, null], 'an entry to look at does not hold the stage');
  }));

test('3b: any doubt holds it: a danger, a risk nobody said, checks that fail or are none, another source than the one reviewed', async () => {
  const ways: Record<string, [(x: World) => Promise<any>, any?]> = {
    security: [x => useUp(x, 'T1', 'security')],
    data_loss: [x => useUp(x, 'T1', 'data_loss')],
    unsaid: [x => useUp(x, 'T1')],
    invented: [x => useUp(x, 'T1', 'harmless')],
    'the checks fail': [
      async x => {
        for (let n = 1; n < 4; n++) {
          await sendWork(x, 'T1', { 'T1.txt': `${n}` });
          await collect(x);
        }
      },
      { checks: [{ id: 'AC1', argv: [process.execPath, 'tests/exit.js', 'NEVER'] }] }
    ],
    'a record without risks': [
      async x => {
        const after = x.d.afterReview.bind(x.d);
        x.d.afterReview = (...a: any[]) => {
          const r = (after as any)(...a);
          if (r.lastFail) delete r.lastFail.risks;
          return r;
        };
        await useUp(x, 'T1', 'other');
      }
    ],
    'no machine check ran': [
      async x => {
        const get = x.d.get.bind(x.d);
        x.d.get = (k: string, id?: string) => {
          const v = get(k, id);
          return k === 'evidence' && v ? { ...v, results: [] } : v;
        };
        await useUp(x, 'T1', 'other');
        x.d.get = get;
      }
    ],
    'what judges was changed': [
      async x => {
        const after = x.d.afterExecution.bind(x.d);
        x.d.afterExecution = (...a: any[]) => ({ ...(after as any)(...a), protectedChanged: ['tests/ok.js'] });
        await useUp(x, 'T1', 'other');
      }
    ]
  };
  for (const [name, [how, over]] of Object.entries(ways))
    await within(async x => {
      await go(x, 'one', [step('T1', over)]);
      await how(x);
      const held = t(x, 'T1');
      assert.deepEqual([held.state, held.held, held.entry], ['awaiting_owner', true, 'L1'], name);
      assert.deepEqual([entry(x).held, entry(x).decided], [true, undefined], name);
      assert.equal(
        entry(x).risk,
        ['security', 'data_loss'].includes(name)
          ? name
          : name.includes('check ran') || name.includes('judges')
            ? 'other'
            : 'unsaid',
        name
      );
      clean(x);
    });
});

test('3c: a task that had stopped before the mandate was given, or while it was suspended, is taken up by it', () =>
  within(
    async x => {
      x.d.setTeam(TEAM, 'the same');
      x.d.approve(x.d.setPlan(good('second', { tasks: [step('T1'), step('T2')] })), chat);
      assert.equal((await useUp(x, 'T1', 'other')).reason, 'repair_limit');
      await x.d.grantMandate({}, 'go on', x.adapter);
      await collect(x);
      assert.equal(t(x, 'T1').acceptance.via, 'mandate');
      assert.equal(
        notices(x, 'repair_limit').every((e: any) => e.ownerNotified === 'in_list'),
        true
      );
      assert.match(x.d.nextStep(undefined), /T2/);
    },
    { grant: false }
  ));

// ------------------------------------------------------------------ 4. held
test('4a: a security finding holds what depends on it and nothing else, its work leaves the project, and the owner hears once, at the end', () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1'), step('T2', { dependsOn: ['T1'] }), step('T3', { dependsOn: ['T2'] }), step('S1')]);
    writeFileSync(join(x.project, 'app.txt'), 'x');
    rmSync(join(x.project, 'app.txt'));
    await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `${n}`, 'new/deep.txt': 'n', 'SPEC.md': 'changed' }));
    clean(x);
    assert.equal(existsSync(join(x.project, 'new')), false);
    assert.equal(readFileSync(join(x.project, 'SPEC.md'), 'utf8'), 'build the engine, then the gate\n');
    const kept = x.d.deliveryRecord().aside.T1;
    assert.equal(sh(x.project, 'show', `${kept.commit}:T1.txt`), '3');
    assert.equal(sh(x.project, 'rev-parse', kept.ref), kept.commit);
    assert.equal(
      sh(x.project, 'for-each-ref', '--format=%(refname)', 'refs/heads').includes('held'),
      false,
      'not among the branches'
    );
    // The manager goes on and is told not to ask; the owner is not told yet.
    assert.match(
      x.d.nextStep('T1', { type: 'held' }),
      /Everything else goes on, so do not ask them now.*question --task T1.*Then: .*dispatch --task S1/s
    );
    assert.match(x.d.nextStep(undefined), /dispatch --task S1/);
    await assert.rejects(x.d.dispatch('T2', null, x.adapter), /dependency not verified/);
    assert.deepEqual([letters(x).length, x.d.owedToOwner().length], [0, 0]);
    const again = x.d.ask({
      text: 'T1 can leak a token. Again, or as it is?',
      recommend: 'again: the fix is small',
      taskId: 'T1'
    });
    assert.equal(again.id, 'Q1');
    await collect(x);
    assert.equal(letters(x).length, 0, 'a question of the manager stops nothing and nobody');
    await doTask(x, 'S1');
    assert.equal(letters(x).length, 1);
    assert.deepEqual(letters(x)[0].waits, ['entry:L1:1', 'question:Q1']);
    for (let i = 0; i < 4; i++) {
      x.clock.t += 11 * x.d.idleMs;
      await collect(x);
    }
    assert.equal(letters(x).length, 1, 'once');
    assert.equal(
      x.d.all('inbox').filter((e: any) => e.type === 'manager_idle').length,
      0,
      'the manager is not blamed for the wait'
    );
    tellOwner(x.d);
    tellOwner(x.d);
    assert.deepEqual(
      heard(x as any).map(h => h.text),
      ['لا يمضي شيء دونك الآن. مهام محجوزة تنتظر قرارك: 1؛ أسئلة: 1. التفاصيل والتوصيات: ./director list']
    );
    assert.deepEqual(stages(x), [null, null, null], 'a held task holds the stage');
    assert.equal(runsOf(x).length, 0);
    // Something new, and only then, he is told again.
    x.d.ask({ text: 'and the colour?', recommend: 'blue' });
    await collect(x);
    assert.equal(letters(x).length, 2);
    // His decision settles the manager's question about it too.
    x.d.decideEntry('L1', 'fix', 'من جديد');
    assert.equal(x.d.get('question', 'Q1').answered.said, 'من جديد');
  }));

test("4b: --keep takes it: its work comes back on what was done since, its checks run again, and it is the owner's, in their words", () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('T2', { dependsOn: ['T1'] }), step('S1')]);
    await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `${n}`, 'new/deep.txt': 'n' }));
    await doTask(x, 'S1');
    const e = x.d.decideEntry('L1', 'keep', 'خذها، أعرف الخطر');
    assert.deepEqual([e.result, t(x, 'T1').reason], ['taking', 'taking_back']);
    assert.throws(() => x.d.retry('T1'), /cannot retry/);
    assert.throws(() => x.d.decideEntry('L1', 'fix', 'no'), /being put back/);
    const sent = x.adapter.sends.length;
    await collect(x);
    const done = t(x, 'T1');
    assert.deepEqual(
      [done.state, done.acceptance.reason, done.acceptance.via],
      ['accepted', 'خذها، أعرف الخطر', undefined]
    );
    assert.equal(done.verification.kind, 'owner-accepted');
    assert.equal(x.adapter.sends.length, sent, 'no agent ran');
    assert.equal(entry(x).result, 'taken');
    assert.equal(sh(x.project, 'show', 'HEAD:new/deep.txt'), 'n');
    assert.match(sh(x.project, 'log', '-1', '--format=%B'), /T1: write T1\.txt[\s\S]*accepted by the owner/);
    clean(x);
    // Known to the owner now: the next plan of the stage is not refused for it.
    await doTask(x, 'T2');
    assert.deepEqual(stages(x), ['mandate', null, null]);
  }));

test('4c: taken, and it does not fit on what was done since, or its checks fail there: it comes back to the list, and the owner is told again', async () => {
  await within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security', () => ({ 'S1.txt': 'mine' }));
    await doTask(x, 'S1', { 'S1.txt': 'theirs' });
    assert.equal(letters(x).length, 1);
    x.d.decideEntry('L1', 'keep', 'خذها');
    await collect(x);
    clean(x);
    assert.deepEqual([t(x, 'T1').held, entry(x).decided, entry(x).asked], [true, undefined, 2]);
    assert.match(entry(x).returned, /does not fit/);
    assert.equal(entry(x).before[0].said, 'خذها');
    assert.equal(letters(x).length, 2);
    assert.equal(readFileSync(join(x.project, 'S1.txt'), 'utf8'), 'theirs');
    // The other way out is still there.
    x.d.decideEntry('L1', 'fix', 'من جديد');
    assert.equal(t(x, 'T1').state, 'abandoned');
  });
  await within(async x => {
    // Its check passes while OTHER.txt is not there.
    const argv = [process.execPath, '-e', "process.exit(require('fs').existsSync('OTHER.txt')?1:0)"];
    await go(x, 'one', [step('T1', { checks: [{ id: 'AC1', argv }] }), step('S1', { files: ['OTHER.txt'] })]);
    await useUp(x, 'T1', 'security');
    await doTask(x, 'S1', { 'OTHER.txt': 'x' });
    x.d.decideEntry('L1', 'keep', 'خذها');
    await collect(x);
    await collect(x);
    clean(x);
    assert.equal(t(x, 'T1').held, true);
    assert.match(entry(x).returned, /its machine checks fail/);
    assert.deepEqual(
      [entry(x).risk, /the empty input is wrong/.test(entry(x).finding)],
      ['security', true],
      'what the review found is kept'
    );
    assert.match(cli(x, 'list').stdout, /أخذتها من قبل وعادت/);
  });
});

test('4d: --fix takes it out of the plan with what waited for it, stays open until a task names it, and the law asks for that task', () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('T2', { dependsOn: ['T1'] }), step('S1')]);
    await useUp(x, 'T1', 'security');
    await doTask(x, 'S1');
    assert.throws(() => x.d.decideEntry('L9', 'fix', 'x'), /no entry L9; it has L1/);
    assert.throws(() => x.d.decideEntry('L1', 'fix', ' '), /the owner's words/);
    x.d.decideEntry('L1', 'fix', 'أصلحوها');
    assert.deepEqual(
      ['T1', 'T2', 'S1'].map(id => t(x, id).state),
      ['abandoned', 'abandoned', 'verified_done']
    );
    await collect(x);
    clean(x);
    assert.equal(x.d.get('inbox', `plan-complete:${x.d.get('plan').hash}`).type, 'plan_complete');
    assert.equal(runsOf(x).length, 0, 'the stage does not end around it');
    assert.match(x.d.nextStep(undefined), /the owner wants L1 \(T1\) put right.*"answers": \["L1"\]/s);
    assert.match(cli(x, 'report').stdout, /"answers": \["L1"\]/);
    assert.throws(() => x.d.prepareAmendment({ tasks: [step('T9', { dependsOn: ['T2'] })] }), /would never start/);
    // A plan that leaves it out comes back at once and costs no run.
    const left = await submit(x, good('two', { tasks: [step('T5')] }));
    assert.equal(left.r.state, 'back');
    assert.match(left.d.criteria.as_agreed.evidence, /the owner decided that L1 be put right .*"answers": \["L1"\]/);
    assert.throws(
      () => x.d.setPlan(good('three', { tasks: [step('T5', { answers: ['L7'] })] })),
      /invalid answers in T5/
    );
    // One that names it is not held for the old danger either, and its decider is told that the owner wants it.
    const h = await go(x, 'three', [step('T5', { answers: ['L1'] })]);
    const asked = x.adapter.sends.findLast((s: any) => s.threadId === 'review' && s.prompt.includes('DECISION')).prompt;
    assert.match(
      asked,
      /"ownerFixes":\{"note":"the owner decided that each of these earlier findings be put right.*"task":"T5","entry":"L1"/
    );
    assert.equal(x.d.openFixes().length, 0);
    assert.throws(() => x.d.decideEntry('L1', 'keep', 'leave it'), /T5 already answers L1/);
    // Abandoned, it is open again.
    x.d.abandon('no');
    assert.deepEqual(
      x.d.openFixes().map((e: any) => e.id),
      ['L1']
    );
    assert.ok(h);
    x.d.decideEntry('L1', 'keep', 'لا داعي');
    assert.equal(x.d.openFixes().length, 0);
  }));

test('4e: an entry of finished work can be put right too, by an addition; and what cannot be taken is left out in so many words', async () => {
  await within(async x => {
    await go(x, 'one', [step('T1'), step('T2')]);
    await useUp(x, 'T1', 'other');
    x.d.decideEntry('L1', 'fix', 'أصلحوها');
    assert.equal(t(x, 'T1').state, 'accepted', 'its work stays');
    await doTask(x, 'T2');
    assert.equal(runsOf(x).length, 0);
    x.d.prepareAmendment({ tasks: [step('S1', { answers: ['L1'] })] });
    await x.d.decide(x.adapter);
    reply(x);
    await collect(x);
    await doTask(x, 'S1');
    assert.deepEqual(stages(x), ['mandate', null, null]);
  });
  await within(async x => {
    const never = { checks: [{ id: 'AC1', argv: [process.execPath, 'tests/exit.js', 'NEVER'] }] };
    await go(x, 'one', [step('T1', never), step('S1')]);
    for (let n = 1; n < 4; n++) {
      await sendWork(x, 'T1', { 'T1.txt': `${n}` });
      await collect(x);
    }
    await doTask(x, 'S1');
    assert.throws(
      () => x.d.accept('T1', 'take it'),
      /--decide L1 --keep.* leaves it out, because its machine checks do not pass; --fix has it done again/s
    );
    assert.match(cli(x, 'list').stdout, /فحوصها الآلية لا تنجح[\s\S]*--keep لتُترك خارج الخطة/);
    assert.equal(x.d.decideEntry('L1', 'keep', 'اتركوها').result, 'left_out');
    await collect(x);
    assert.deepEqual(stages(x), ['mandate', null, null], 'the stage ends by its checks without it');
    assert.equal(existsSync(join(x.project, 'T1.txt')), false);
  });
});

test('4f: `abandon` works on a held task as before, and an entry outlives its plan', () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security');
    x.d.decideEntry('L1', 'keep', 'آخذها');
    await collect(x);
    assert.equal(t(x, 'T1').acceptance.reason, 'آخذها');
    x.d.abandon('stop');
    await go(x, 'two', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security');
    x.d.abandon('stop');
    // Nobody can plan around the danger, so the owner is told although no task waits any more.
    await collect(x);
    assert.equal(letters(x).at(-1).waits[0], 'entry:L2:1');
    assert.equal((await submit(x, good('three', { tasks: [step('S1')] }))).d.criteria.no_open_danger.verdict, 'fail');
    x.d.decideEntry('L2', 'keep', 'لا داعي لها');
    await go(x, 'four', [step('S1')]);
  }));

test('4g: work that looks like a secret is not kept beside the branch either: delivery stops with its exit, and then goes on', () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `${n}`, 'deploy.pem': 'k' }));
    assert.equal(x.d.deliveryRecord().blocked.cause, 'secret');
    assert.equal(sh(x.project, 'for-each-ref', 'refs/director'), '');
    rmSync(join(x.project, 'deploy.pem'));
    await x.d.deliver();
    clean(x);
    assert.equal(x.d.deliveryRecord().blocked, null);
    await doTask(x, 'S1');
  }));

test('4h: stopped while the work was moved, and somebody changed a file meanwhile: nothing is thrown away, and delivery says so', () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security');
    // As a stop between the commit that keeps the work and the files going back leaves it.
    const rec = x.d.deliveryRecord(),
      kept = rec.aside.T1;
    sh(x.project, 'checkout', kept.commit, '--', '.');
    writeFileSync(join(x.project, 'SPEC.md'), 'written by the owner\n');
    writeFileSync(join(x.project, 'mine.txt'), 'mine');
    x.d.put('delivery', rec.root, { ...rec, dirtyBy: 'T1', aside: { T1: { ...kept, state: 'moving' } } });
    await collect(x);
    const b = x.d.deliveryRecord().blocked;
    assert.equal(b.cause, 'aside_failed');
    assert.match(b.detail.join('\n'), /neither the branch's nor T1's.*SPEC\.md, mine\.txt[\s\S]*git show/);
    assert.equal(readFileSync(join(x.project, 'SPEC.md'), 'utf8'), 'written by the owner\n');
    assert.equal(notices(x, 'delivery_blocked').length, 1, 'told at once');
    sh(x.project, 'checkout', 'HEAD', '--', 'SPEC.md');
    rmSync(join(x.project, 'mine.txt'));
    await x.d.deliver();
    clean(x);
    assert.equal(x.d.deliveryRecord().aside.T1.state, 'kept');
  }));

test("4h: what Finder writes is nobody's work: it is not kept beside the branch, and does not stop the move", () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    const junk = join(x.project, '.DS_Store');
    await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `try ${n}`, '.DS_Store': `${n}` }));
    const rec = x.d.deliveryRecord(),
      kept = rec.aside.T1;
    assert.equal(kept.state, 'kept');
    assert.doesNotMatch(sh(x.project, 'ls-tree', '-r', '--name-only', kept.commit), /DS_Store/);
    // Stopped while the work was moved, and Finder wrote again.
    sh(x.project, 'checkout', kept.commit, '--', '.');
    writeFileSync(junk, 'two');
    x.d.put('delivery', rec.root, { ...rec, dirtyBy: 'T1', aside: { T1: { ...kept, state: 'moving' } } });
    await collect(x);
    assert.equal(sh(x.project, 'status', '--porcelain'), '?? .DS_Store', 'it stays where Finder put it');
    assert.deepEqual([x.d.deliveryRecord().aside.T1.state, x.d.deliveryRecord().blocked], ['kept', null]);
  }));

test('4j: a `.DS_Store` that Finder wrote while nobody works stops neither the first send nor a later one; any other new file still does', () =>
  within(async x => {
    writeFileSync(join(x.project, '.DS_Store'), 'finder');
    assert.deepEqual(G.changes(x.project), []);
    await go(x, 'one', [step('T1'), step('S1')]);
    await sendWork(x, 'T1', { 'T1.txt': '1' });
    assert.equal(x.d.deliveryRecord().blocked ?? null, null);
    writeFileSync(join(x.project, 'mine.txt'), 'm');
    mkdirSync(join(x.project, 'deep'), { recursive: true });
    writeFileSync(join(x.project, 'deep/.DS_Store'), 'finder');
    assert.deepEqual(
      G.changes(x.project)
        .map(c => c.path)
        .filter(p => p !== 'T1.txt'),
      ['mine.txt']
    );
  }));

test('4i: an entry whose plan was abandoned still holds its stage until the owner decides on it', () =>
  within(async x => {
    await go(x, 'one', [step('T1', { checks: [{ id: 'AC1', argv: [process.execPath, 'tests/exit.js', 'NEVER'] }] })]);
    for (let n = 1; n < 4; n++) {
      await sendWork(x, 'T1', { 'T1.txt': `${n}` });
      await collect(x);
    }
    x.d.abandon('another way');
    await go(x, 'two', [step('S1')]);
    await doTask(x, 'S1');
    assert.deepEqual([stages(x)[0], runsOf(x).filter((r: any) => r.passed).length], [null, 0]);
    assert.deepEqual(letters(x).at(-1).waits, ['entry:L1:1']);
    assert.match(cli(x, 'report').stdout, /فحوص نهاية المرحلة S1 لا تُشغَّل الآن: L1 waits for the owner/);
    assert.equal(x.d.decideEntry('L1', 'keep', 'لا داعي').result, 'left_out');
    await collect(x);
    assert.equal(stages(x)[0], 'mandate');
  }));

// ------------------------------------------------------------------ 5. questions
test("5: a question has the manager's recommendation, stops nothing, is answered in the owner's words, and the answer wakes the manager", () =>
  within(async x => {
    await go(x, 'one', [step('T1')]);
    assert.throws(() => x.d.ask({ text: 'which?', recommend: ' ' }), /its recommendation/);
    assert.throws(() => x.d.ask({ text: 'which?', recommend: 'a', taskId: 'T9' }), /unknown task/);
    const q = x.d.ask({ text: 'which name?', recommend: 'the short one' });
    assert.deepEqual(
      [q.id, q.stage, q.text, q.recommend, q.answered],
      ['Q1', 'S1', 'which name?', 'the short one', undefined]
    );
    assert.throws(() => x.d.ask({ text: 'which name?', recommend: 'x' }), /open already \(Q1/);
    await doTask(x, 'T1');
    // The plan is over and the manager could write the next one: the question waits for that, a while.
    await collect(x);
    assert.equal(letters(x).length, 0);
    x.clock.t += x.d.idleMs + 1;
    await collect(x);
    assert.deepEqual(
      letters(x).map((l: any) => l.waits),
      [['question:Q1']]
    );
    assert.throws(() => x.d.answerQuestion('Q1', ''), /the owner's words/);
    x.d.answerQuestion('Q1', 'الطويل');
    assert.throws(() => x.d.answerQuestion('Q1', 'x'), /answered already: «الطويل»/);
    await relay(x);
    assert.match(woken(x).at(-1)!, /"question_answered".*the owner answered Q1 \("which name\?"\): «الطويل».*Then: /s);
  }));

// ------------------------------------------------------------------ 6. a stage closes by its checks
test('6a: the engine runs the exit checks once for each delivered commit and closes the stage on their evidence', () =>
  within(async x => {
    await go(x, 'one', [step('T1')]);
    await doTask(x, 'T1');
    for (let i = 0; i < 3; i++) {
      x.clock.t += x.d.stallMs + 1;
      await collect(x);
    }
    // It fails, as it should while the stage takes more than one plan, and that is no round.
    const [run] = runsOf(x);
    assert.equal(runsOf(x).length, 1);
    assert.deepEqual(
      [run.state, run.passed, run.round, run.tries, run.commit],
      ['done', false, 0, 1, sh(x.project, 'rev-parse', 'HEAD')]
    );
    assert.equal(x.d.all('check-job').filter((j: any) => j.stage).length, 1, 'once, not in a loop');
    assert.equal(notices(x, 'stage_exit_failed').length, 1);
    assert.match(notices(x, 'stage_exit_failed')[0].detail[0], /S1\.txt is missing/);
    assert.match(x.d.nextStep(undefined), /do not pass on the delivered branch yet \(S1 is there\).*"ends": true/s);
    assert.match(cli(x, 'main-plan').stdout, /Exit checks of stage S1 on director\/one[\s\S]*S1\.txt is missing/);
    await go(x, 'two', [step('S1')], { ends: true });
    await doTask(x, 'S1');
    const c = x.d.mainPlan()!.stages[0].closed!;
    assert.deepEqual([c.via, c.said, c.commit], ['mandate', undefined, sh(x.project, 'rev-parse', 'HEAD')]);
    assert.match(c.evidence, /^its exit checks passed on director\/two-\w+ at \w{12}: S1 is there \(exit 0, /);
    assert.equal(x.d.all('event').filter((e: any) => e.type === 'stage_closed').length, 1);
    assert.deepEqual(
      letters(x).map((l: any) => [l.reason, l.stage]),
      [['stage_closed', 'S1']]
    );
    assert.equal(x.d.mandate()!.state, 'active');
    assert.match(
      x.d.nextStep(undefined, letters(x)[0]),
      /stage S1 is closed \(by the director, under the mandate.*Then: .*stage S2 is open/s
    );
    assert.match(cli(x, 'list').stdout, /المرحلة S1 \(Part S1\): أُقفلت .*أقفلها المحرّك تحت التفويض/);
  }));

test("6b: checks that fail after a plan that was to end the stage: a bounded number of rounds, then the owner's question, and their answer opens it again", () =>
  within(async x => {
    for (let n = 1; n <= EXIT_ROUNDS; n++) {
      await go(x, `try ${n}`, [step('T1')], n === 1 ? { ends: true } : {});
      await doTask(x, 'T1');
      assert.equal(runsOf(x).at(-1).round, n);
    }
    const q = x.d.all('question')[0];
    assert.deepEqual([q.by, q.exit, q.stage], ['engine', 'S1', 'S1']);
    assert.match(q.text, /failed after 3 plans that were to end it[\s\S]*S1\.txt is missing/);
    assert.equal(letters(x).length, 1);
    const back = await submit(x, good('try 4', { tasks: [step('S1')] }));
    assert.match(
      back.d.criteria.in_stage.evidence,
      /did not pass in 3 rounds, or could not be judged, and it is the owner's question now \(Q1\)/
    );
    assert.match(cli(x, 'report').stdout, /list --answer Q1 --owner-said[^\n]*main-plan --close S1/);
    x.d.answerQuestion('Q1', 'جرّبوا طريقة أخرى');
    // The same commit is looked at once more after an answer: what the check needs may have been put right.
    await go(x, 'try 5', [step('S1')]);
    await doTask(x, 'S1');
    assert.deepEqual(stages(x), ['mandate', null, null]);
  }));

test('6c: a stage the owner sees first, and one without exit checks, are theirs to close', async () => {
  await within(
    async x => {
      await go(x, 'one', [step('S1')]);
      await doTask(x, 'S1');
      assert.deepEqual(
        [stages(x)[0], runsOf(x)[0].passed, runsOf(x)[0].his],
        [null, true, 'the main plan says that the owner looks at it first']
      );
      assert.deepEqual(
        letters(x).map((l: any) => l.waits[0].slice(0, 9)),
        ['close:S1:']
      );
      assert.match(ownerText(x.d, letters(x)[0]), /مرحلة نجحت فحوصها وإقفالها لك: S1/);
      assert.match(cli(x, 'list').stdout, /main-plan --close S1/);
      x.d.closeStage('S1', 'I looked', chat);
      assert.deepEqual(x.d.mainPlan()!.stages[0].closed!.said, 'نعم');
      await relay(x);
      assert.match(woken(x).at(-1)!, /"stage_closed".*closed \(by the owner\).*stage S2 is open/s);
      assert.equal(letters(x).length, 1);
    },
    { main: { ...MAIN3, stages: MAIN3.stages.map(s => ({ ...s, ownerSees: true })) } }
  );
  await within(
    async x => {
      notifyOn(x as any);
      await go(x, 'one', [step('T1')]);
      await doTask(x, 'T1');
      assert.equal(x.d.all('exit-run').length, 0);
      assert.equal(x.d.owedToOwner().length, 0, 'a complete plan is no message of its own');
      assert.match(x.d.nextStep(undefined), /stage S1 is open until the owner closes it.*question --text "Stage S1/s);
    },
    { main: MAIN }
  );
});

test('6d: what judged nothing is tried again and is no round: a program that does not start, a time limit once, a check that writes in the project', async () => {
  const main = (argv: string[], timeoutMs?: number) => ({
    ...MAIN3,
    stages: [
      { ...MAIN3.stages[0], exitChecks: [{ id: 'E', argv, ...(timeoutMs ? { timeoutMs } : {}) }] },
      ...MAIN3.stages.slice(1)
    ]
  });
  await within(
    async x => {
      for (let i = 0; i < 6; i++) {
        await collect(x);
        x.clock.t += x.d.stallMs + 1;
      }
      const [run] = runsOf(x);
      assert.deepEqual([run.state, run.tries], ['again', 3]);
      assert.match(x.d.get('question', 'Q1').text, /could not be judged in 3 tries.*could not be started \(ENOENT\)/s);
      assert.equal(letters(x).length, 1);
      x.d.answerQuestion('Q1', 'ثبّتّه');
      await collect(x);
      assert.equal(runsOf(x)[0].tries, 1);
    },
    { main: main(['/no/such/program']) }
  );
  await within(
    async x => {
      await collect(x);
      assert.equal(runsOf(x)[0].state, 'again');
      await collect(x);
      assert.equal(runsOf(x)[0].tries, 1, 'not at once');
      x.clock.t += x.d.stallMs + 1;
      await collect(x);
      assert.deepEqual([runsOf(x)[0].state, runsOf(x)[0].passed], ['done', false], 'the second time it is the work');
    },
    { main: main([process.execPath, '-e', 'setTimeout(()=>{},20000)'], 300) }
  );
  await within(
    async x => {
      await collect(x);
      assert.match(runsOf(x)[0].why, /the checks changed the project: left\.txt/);
      assert.equal(stages(x)[0], null);
      await collect(x);
      assert.equal(x.d.deliveryRecord().blocked.cause, 'unattributed', 'told at once, as any stop of delivery');
    },
    { main: main([process.execPath, '-e', "require('fs').writeFileSync('left.txt','x')"]) }
  );
});

test('6e: what judges the end of a stage is protected: by the law of its plans, and again before the engine closes on it', async () => {
  await within(async x => {
    const open = await submit(x, good('one', { protectedPaths: ['tests/ok.js'], tasks: [step('S1')] }));
    assert.match(
      open.d.criteria.checked.evidence,
      /the end of stage S1 is judged by tests\/exit\.js, which protectedPaths does not cover/
    );
    // A plan the owner approved themselves is not held to the law: the engine then does not close on a check that plan changed.
    x.d.approve(open.h, chat);
    await doTask(x, 'S1', { 'S1.txt': 'x', 'tests/exit.js': 'process.exit(0)\n' });
    assert.deepEqual([stages(x)[0], runsOf(x)[0].passed], [null, true]);
    assert.match(runsOf(x)[0].his, /tests\/exit\.js judges it, and the plan "one" changed it without protecting it/);
    assert.equal(letters(x)[0].waits[0].startsWith('close:S1'), true);
  });
});

test('6f: a check of a stage that left a process running stops everything, says so at once, and has its exit', () =>
  within(async x => {
    x.d.put('check-job', 'j1', {
      id: 'j1',
      stage: 'S1',
      run: 'none',
      taskId: null,
      state: 'started',
      pid: process.pid
    });
    const { spawn } = await import('node:child_process'),
      child = spawn(process.execPath, ['-e', 'setTimeout(()=>{},60000)'], { detached: true, stdio: 'ignore' });
    x.d.put('check-job', 'j1', { ...x.d.get('check-job', 'j1'), pid: child.pid });
    try {
      await collect(x);
      const [e] = notices(x, 'exit_check_process');
      assert.equal(e.type, 'needs_owner');
      assert.equal(x.d.mandateOver(e), false);
      assert.match(ownerText(x.d, e), /ما زالت تعمل/);
      assert.match(cli(x, 'report').stdout, /ترك عملية ما زالت تعمل/);
    } finally {
      process.kill(-child.pid!, 'SIGKILL');
    }
    await new Promise(r => setTimeout(r, 300));
    await collect(x);
    assert.equal(x.d.get('check-job', 'j1').state, 'interrupted');
    assert.equal(x.d.mandateOver(notices(x, 'exit_check_process')[0]), true);
    assert.equal(runsOf(x).length, 1, 'and the checks are run');
  }));

test("6g: what code can only guess about an exit check is the decider's to look at, and a stage that stands says why and how out", async () => {
  await within(
    async x => {
      writeFileSync(join(x.project, 'app.js'), 'process.exit(1)\n');
      sh(x.project, 'add', '-A');
      sh(x.project, 'commit', '-q', '-m', 'an app');
      x.d.put('delivery', x.d.deliveryRecord().root, {
        ...x.d.deliveryRecord(),
        head: sh(x.project, 'rev-parse', 'HEAD')
      });
      x.d.setPlan(good('one', { tasks: [step('T1')] }));
      await x.d.decide(x.adapter);
      assert.match(
        x.adapter.sends.at(-1).prompt,
        /"unsure":\["the end of stage S1, its check \[runs\], by which the director closes the stage: app\.js is run by the check, and may be the work itself or what judges it; app\.js not protected"/
      );
    },
    {
      main: {
        ...MAIN3,
        stages: [{ ...MAIN3.stages[0], exitChecks: [{ id: 'runs', argv: [process.execPath, 'app.js'] }] }]
      }
    }
  );
  await within(
    async x => {
      writeFileSync(join(x.project, 'mine.txt'), 'x');
      await collect(x);
      x.d.setTeam(TEAM, 'the same');
      await x.d.grantMandate({}, 'go on', x.adapter);
      await collect(x);
      assert.equal(runsOf(x).length, 0);
      assert.match(x.d.nextStep(undefined), /delivery is stopped \(unattributed\).*deliver --status/s);
      assert.match(cli(x, 'report').stdout, /فحوص نهاية المرحلة S1 لا تُشغَّل الآن: delivery is stopped \(unattributed\)/);
      rmSync(join(x.project, 'mine.txt'));
      await x.d.deliver();
      await collect(x);
      assert.equal(runsOf(x).length, 1);
    },
    { grant: false }
  );
});

// ------------------------------------------------------------------ 7. where the next plan starts
const pr = (over: any = {}) => ({ delivery: { mode: 'pr', base: 'main', ...over } });
test('7a: a pull request stands on the last one, says so, and nothing touches the base branch', () =>
  within(
    async x => {
      const main = sh(x.root + '/origin.git', 'rev-parse', 'main'),
        first = x.d.deliveryRecord();
      const h = x.d.setPlan(good('two', { ...pr(), tasks: [step('S1')] })),
        pf = x.d.deliveryPreflight({ fetch: true })!;
      assert.equal(pf.on!.branch, first.branch);
      assert.match(pf.warnings.join('\n'), /because origin\/main does not hold that work yet/);
      assert.match(
        describePlan(x.d.get('plan').spec, h, pf.on),
        /from director\/the-first\S+, the last plan's branch, whose work is not in main yet/
      );
      await x.d.decide(x.adapter);
      reply(x);
      await collect(x);
      await doTask(x, 'S1');
      const rec = x.d.deliveryRecord();
      assert.deepEqual([rec.start, rec.base], [first.head, first.branch]);
      const second = prs(x.root)[1];
      assert.equal(second.base, first.branch);
      assert.match(
        second.body,
        /This stands on https:\/\/github\.com\/acme\/demo\/pull\/1, which is not merged\. Merge that one first, and then this one into main/
      );
      assert.equal(sh(x.root + '/origin.git', 'rev-parse', 'main'), main);
      assert.deepEqual(stages(x), ['mandate', null, null]);
      // GitHub moves a request to main when the one it stood on is merged and its branch removed: that is not a stop.
      setBase(x.root, 2, 'main');
      sh(x.root + '/origin.git', 'update-ref', '-d', `refs/heads/${first.branch}`);
      await x.d.deliver();
      assert.deepEqual([x.d.deliveryRecord().blocked, x.d.deliveryRecord().base], [null, 'main']);
    },
    { first: good('the first', pr()) }
  ));

test('7b: merged meanwhile, by a merge or by a squash, the next plan starts from the base that holds the work; a merge undone or none, from the branch', async () => {
  const merge = (x: World, how: string) => {
    const rec = x.d.deliveryRecord(),
      c = join(x.root, 'owner');
    sh(x.root, 'clone', '-q', join(x.root, 'origin.git'), c);
    sh(c, 'config', 'user.name', 'Owner');
    sh(c, 'config', 'user.email', 'owner@example.invalid');
    writeFileSync(join(c, 'own.txt'), 'theirs');
    sh(c, 'add', '-A');
    sh(c, 'commit', '-q', '-m', 'own work');
    if (how === 'merge') sh(c, 'merge', '-q', '--no-ff', '-m', 'merge', `origin/${rec.branch}`);
    if (how !== 'merge' && how !== 'none') {
      sh(c, 'merge', '-q', '--squash', `origin/${rec.branch}`);
      if (how === 'part') sh(c, 'rm', '-q', '-f', sh(c, 'diff', '--cached', '--name-only').split('\n')[0]);
      sh(c, 'commit', '-q', '--allow-empty', '-m', 'squashed');
    }
    sh(c, 'push', '-q', 'origin', 'main');
    return rec;
  };
  for (const [how, stands] of [
    ['merge', false],
    ['squash', false],
    ['part', true],
    ['none', true]
  ] as const)
    await within(
      async x => {
        const last = merge(x, how);
        await go(x, 'two', [step('S1')], {}, pr());
        await doTask(x, 'S1');
        const rec = x.d.deliveryRecord();
        assert.equal(rec.base, stands ? last.branch : 'main', how);
        assert.equal(rec.start, stands ? last.head : sh(x.root + '/origin.git', 'rev-parse', 'main'), how);
        assert.equal(prs(x.root)[1].base, stands ? last.branch : 'main', how);
        assert.equal(/This stands on/.test(prs(x.root)[1].body), stands, how);
      },
      { first: good('the first', pr()) }
    );
});

test('7c: merged between the start of the next plan and its end: its request goes to the base; and a branch that is gone or moved is not guessed around', async () => {
  await within(
    async x => {
      const last = x.d.deliveryRecord();
      await go(x, 'two', [step('S1')], {}, pr());
      await sendWork(x, 'S1', { 'S1.txt': 'x' });
      await collect(x);
      sh(x.root + '/origin.git', 'update-ref', 'refs/heads/main', last.head);
      sh(x.root + '/origin.git', 'update-ref', '-d', `refs/heads/${last.branch}`);
      await sendReview(x, 'S1', true);
      await collect(x);
      const second = prs(x.root)[1];
      assert.equal(second.base, 'main');
      assert.doesNotMatch(second.body, /stands on|also holds/);
    },
    { first: good('the first', pr()) }
  );
  await within(async x => {
    const last = x.d.deliveryRecord();
    sh(x.project, 'switch', '-q', 'main');
    // Removed here: its commit still holds the work.
    sh(x.project, 'branch', '-q', '-D', last.branch);
    x.d.setPlan(good('two', { tasks: [step('S1')] }));
    assert.equal(x.d.deliveryPreflight()!.startRef, last.head);
    // Moved: neither it nor the base holds the work, and nobody guesses.
    sh(x.project, 'branch', last.branch, 'main');
    assert.match(x.d.deliveryPreflight()!.problems.join(), /was moved and does not hold the last plan's work/);
    sh(x.project, 'branch', '-q', '-D', last.branch);
    sh(x.project, 'reflog', 'expire', '--expire=now', '--all');
    sh(x.project, 'gc', '-q', '--prune=now');
    assert.match(x.d.deliveryPreflight()!.problems.join(), /is not in this repository any more/);
  });
});

test("7d: the owner's main checked out meanwhile does not become the start: the work does", () =>
  within(async x => {
    const last = x.d.deliveryRecord();
    sh(x.project, 'switch', '-q', 'main');
    await go(x, 'two', [step('S1')]);
    await doTask(x, 'S1');
    assert.equal(x.d.deliveryRecord().start, last.head);
    assert.equal(sh(x.project, 'rev-parse', 'main'), sh(x.project, 'rev-parse', `${last.start}`), 'main did not move');
  }));

// ------------------------------------------------------------------ 8. the manager is woken; an idle relay costs nothing
test('8a: a manager that writes no next plan is reminded within bounds, then the owner is told once; between, T3 is not asked anything', () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1')]);
    await doTask(x, 'T1');
    await relay(x);
    const before = woken(x).length;
    let asked = 0;
    for (const k of ['inspect', 'observe', 'reconcile'] as const) {
      const f = (x.adapter as any)[k].bind(x.adapter);
      (x.adapter as any)[k] = (...a: any[]) => (asked++, f(...a));
    }
    assert.equal(x.d.stageOpen(), true, 'the relay stays');
    assert.equal(x.d.asleep(), true);
    for (let i = 0; i < 9; i++) {
      x.clock.t += x.d.stallMs;
      await relay(x);
    }
    assert.deepEqual([asked, woken(x).length], [0, before], 'idle: nothing is read and nothing is sent');
    const idle = () => x.d.all('inbox').filter((e: any) => e.type === 'manager_idle');
    for (let i = 0; i < 200; i++) {
      x.clock.t += x.d.stallMs;
      await relay(x);
      tellOwner(x.d);
      if (idle().length < REMIND_AT.length) assert.equal(heard(x as any).length, 0);
    }
    assert.deepEqual(
      idle().map((e: any) => [e.nth, e.last]),
      [
        [1, false],
        [2, false],
        [3, true]
      ]
    );
    assert.equal(woken(x).length, before + 3);
    assert.match(woken(x).at(-1)!, /"manager_idle".*the mandate goes on/s);
    assert.deepEqual(
      heard(x as any).map(h => h.text),
      ['العمل واقف بين خطتين: لم يكتب المدير الخطة التالية للمرحلة S1 بعد تذكيره مرتين. افتح جلسته.']
    );
    // It wrote one: the count begins again.
    await go(x, 'two', [step('S1')]);
    assert.equal(x.d.mandateOver(idle()[0]), true);
  }));

test("8b: in the middle of a plan too: a task that waits for the manager, or a stop that is the manager's to end", () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1')]);
    await x.d.dispatch('T1', null, x.adapter);
    const a = x.d.get('attempt', t(x, 'T1').executionId);
    x.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'blocked_external', reason: 'external' });
    for (let i = 0; i < 130; i++) {
      x.clock.t += x.d.stallMs;
      await relay(x);
    }
    const idle = x.d.all('inbox').filter((e: any) => e.type === 'manager_idle');
    assert.deepEqual(
      idle.map((e: any) => [e.taskId, e.nth]),
      [
        ['T1', 1],
        ['T1', 2],
        ['T1', 3]
      ]
    );
    assert.equal(x.d.owedToOwner().filter((e: any) => e.type === 'manager_idle').length, 1);
  }));

test('8e: a reminder is timed from when the thing can be done: not while the owner stopped the work, nor before an allowance returns', () =>
  within(async x => {
    const idle = () => x.d.all('inbox').filter((e: any) => e.type === 'manager_idle').length;
    await go(x, 'one', [step('T1')]);
    await doTask(x, 'T1');
    await collect(x);
    x.d.pause();
    x.clock.t += 50 * x.d.idleMs;
    await collect(x);
    x.d.resume();
    await collect(x);
    assert.equal(idle(), 0, 'the pause does not count');
    x.clock.t += x.d.idleMs + 1;
    await collect(x);
    assert.equal(idle(), 1);
    await go(x, 'two', [step('T2')]);
    await x.d.dispatch('T2', null, x.adapter);
    const a = x.d.get('attempt', t(x, 'T2').executionId),
      retryAt = new Date(x.clock.t + 5 * 3600_000).toISOString();
    x.adapter.finish(a, { taskId: 'T2', attemptId: a.id, status: 'blocked_external', reason: 'quota', retryAt });
    for (let i = 0; i < 29; i++) {
      await collect(x);
      x.clock.t += x.d.idleMs;
    }
    assert.equal(idle(), 1, 'nothing can be done before the allowance is back');
    for (let i = 0; i < 4; i++) {
      x.clock.t += x.d.idleMs;
      await collect(x);
    }
    assert.equal(idle(), 2);
  }));

test('8c: what must not wait is told at once: a suspension, a stopped delivery, a run T3 does not show', () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1'), step('T2')]);
    await useUp(x, 'T1', 'security');
    assert.equal(x.d.owedToOwner().length, 0);
    x.access.worker = 'full-access';
    await assert.rejects(x.d.dispatch('T2', null, x.adapter), /suspended/);
    assert.deepEqual(
      x.d.owedToOwner().map((e: any) => e.reason),
      ['mandate_suspended']
    );
    x.access.worker = 'auto';
    x.clock.t += x.d.stallMs;
    await collect(x);
    writeFileSync(join(x.project, 'mine.txt'), 'x');
    await collect(x);
    assert.deepEqual(
      x.d
        .owedToOwner()
        .filter((e: any) => !x.d.mandateOver(e))
        .map((e: any) => e.reason),
      ['delivery_blocked']
    );
  }));

test('8d: taken back with something kept for the owner: they are told, and every exit still works', () =>
  within(async x => {
    await go(x, 'one', [step('T1'), step('S1')]);
    await useUp(x, 'T1', 'security');
    x.d.revokeMandate('يكفي');
    await collect(x);
    await collect(x);
    assert.deepEqual(
      letters(x).map((l: any) => l.waits),
      [['entry:L1:1']]
    );
    assert.match(cli(x, 'report').stdout, /list --decide L1 --keep/);
    x.d.decideEntry('L1', 'keep', 'خذها');
    x.d.approve(x.d.get('plan').hash, chat);
    await collect(x);
    assert.equal(t(x, 'T1').state, 'accepted');
    await doTask(x, 'S1');
    assert.deepEqual(stages(x), [null, null, null]);
    assert.equal(x.d.stageOpen(), false, 'the relay goes');
  }));

// ------------------------------------------------------------------ 9. the whole of it
test('9: a main plan of three stages is carried to its end with no owner act, one task failing on the way', () =>
  within(
    async x => {
      notifyOn(x as any);
      const base = sh(x.root + '/origin.git', 'rev-parse', 'main'),
        from = x.d.all('event').length;
      for (const id of ['S1', 'S2', 'S3']) {
        // S2 takes two plans, and in the second a task never satisfies its reviewer.
        if (id === 'S2') {
          await go(x, 'S2 begins', [step('A')], {}, pr());
          await doTask(x, 'A');
          tellOwner(x.d);
        }
        await go(x, `${id} ends`, [step('B'), step(id, { dependsOn: ['B'] })], { ends: true }, pr());
        if (id === 'S2') await useUp(x, 'B', 'other');
        else await doTask(x, 'B', { [`B-${id}.txt`]: 'b' });
        await doTask(x, id);
        tellOwner(x.d);
      }
      assert.deepEqual(stages(x), ['mandate', 'mandate', 'mandate']);
      assert.deepEqual([x.d.mandate()!.state, x.d.mandate()!.why], ['ended', 'every stage of the main plan is closed']);
      const since = x.d.all('event').slice(from);
      assert.equal(
        since.filter((e: any) => e.ownerSaid || e.via === 'chat' || e.via === 'terminal').length,
        0,
        'no act of the owner'
      );
      assert.equal(
        since.filter((e: any) => e.type === 'plan_approved').every((e: any) => e.via === 'mandate'),
        true
      );
      const told = heard(x as any).map(h => h.text);
      assert.equal(told.length, 3, told.join('\n'));
      assert.match(told[0], /^أُقفلت المرحلة S1/);
      assert.match(told[1], /^أُقفلت المرحلة S2.*للمراجعة متى شئت: 1/);
      assert.match(told[2], /^اكتمل العمل: .*للمراجعة متى شئت: 1/);
      // Nothing merged; each request stands on the one before.
      assert.equal(sh(x.root + '/origin.git', 'rev-parse', 'main'), base);
      const all = prs(x.root);
      assert.equal(all.length, 5);
      for (const [i, p] of all.entries()) assert.equal(p.base, i ? all[i - 1].head : 'main');
      for (const f of ['S1.txt', 'S2.txt', 'S3.txt']) assert.ok(existsSync(join(x.project, f)));
      const list = cli(x, 'list').stdout;
      assert.match(list, /لا شيء ينتظر قرارك[\s\S]*قائمة المراجعة، متى شئت: 1\n- L1: B \(المرحلة S2\)/);
      assert.match(x.d.nextStep(undefined), /every stage is closed; the mandate has ended/);
      assert.deepEqual([x.d.stageOpen(), x.d.mandateOwes()], [false, false], 'the relay goes');
      // After the end the list is still theirs.
      x.d.decideEntry('L1', 'keep', 'تمام');
      assert.match(cli(x, 'list').stdout, /قائمة المراجعة فارغة[\s\S]*L1 \(B\): تبقى كما هي \(«تمام»\)/);
    },
    { first: good('the first', pr()) }
  ));

// ------------------------------------------------------------------ 10. stopped at any write
/** Ends the process at its n-th write to the record, or its n-th Git command that changes the repository: that one and every later do not happen. */
const dieAt = (d: any, n: number) => {
  let seen = 0,
    dead = false,
    inside = false;
  const hit = () => {
    if (dead || ++seen === n) {
      dead = true;
      throw new Error('KILLED');
    }
  };
  const tx = d.tx.bind(d),
    put = d.put.bind(d);
  d.tx = (f: any, g?: any) => {
    if (inside) return tx(f, g);
    hit();
    inside = true;
    try {
      return tx(f, g);
    } finally {
      inside = false;
    }
  };
  d.put = (...a: any[]) => {
    if (!inside && !d.inTx) hit();
    return put(...a);
  };
  G.setGitTrace(argv => {
    if (/^(add|commit|commit-tree|update-ref|reset|read-tree|switch|push)$/.test(argv[1])) hit();
  });
  return () => {
    G.setGitTrace(null);
    return dead;
  };
};
/** From the same start, runs `road` with a stop at each write, then again as a new process until it is over; `judge` looks at the end. */
const sweep = async (
  make: () => Promise<World>,
  road: (x: World) => Promise<any>,
  judge: (x: World, label: string) => void
) => {
  let points = 0;
  // The road to the start is long: it is made once, and its folder and its scripted T3 are put back for each stop.
  const x = await make(),
    saved = `${x.root}-start`,
    sends = [...x.adapter.sends],
    seen = new Map(x.adapter.observations),
    clock = x.clock.t;
  x.d.close();
  cpSync(x.root, saved, { recursive: true });
  try {
    for (let n = 1; ; n++) {
      rmSync(x.root, { recursive: true, force: true });
      cpSync(saved, x.root, { recursive: true });
      x.adapter.sends = [...sends];
      x.adapter.observations = new Map(seen);
      x.clock.t = clock;
      x.again();
      const over = dieAt(x.d, n);
      try {
        await road(x);
      } catch (e: any) {
        if (e.message !== 'KILLED') throw e;
      }
      const died = over();
      if (!died) {
        judge(x, 'not stopped');
        return points;
      }
      points++;
      x.again();
      for (let i = 0; i < 6; i++) {
        x.clock.t += x.d.stallMs + 1;
        try {
          await road(x);
        } catch (e: any) {
          assert.doesNotMatch(String(e.stack), /TypeError|SQLITE|AssertionError/, `at write ${n}`);
        }
      }
      judge(x, `stopped at write ${n}`);
      x.d.close();
    }
  } finally {
    rmSync(saved, { recursive: true, force: true });
    x.cleanup();
  }
};
test(
  '10a: stopped at any write while a task is held and its work moved: one entry, one message, nothing lost',
  { timeout: 900000 },
  async () => {
    const points = await sweep(
      async () => {
        const x = await world({ main: MAIN3 });
        await go(x, 'one', [step('T1'), step('T2', { dependsOn: ['T1'] })]);
        for (let n = 1; n < 3; n++) {
          await sendWork(x, 'T1', { 'T1.txt': `${n}`, 'new/a.txt': `${n}` });
          await collect(x);
          await reviewFails(x, 'T1', 'security');
          await collect(x);
        }
        await sendWork(x, 'T1', { 'T1.txt': '3', 'new/a.txt': '3' });
        await collect(x);
        await reviewFails(x, 'T1', 'security');
        return x;
      },
      async x => {
        await collect(x);
        if (letters(x).length) await collect(x);
      },
      (x, label) => {
        assert.deepEqual(
          x.d.all('review-list').map((e: any) => [e.id, e.held, e.asked]),
          [['L1', true, 1]],
          label
        );
        assert.deepEqual(
          letters(x).map((l: any) => l.waits),
          [['entry:L1:1']],
          label
        );
        const kept = x.d.deliveryRecord().aside.T1;
        assert.equal(kept.state, 'kept', label);
        assert.equal(sh(x.project, 'show', `${kept.commit}:new/a.txt`), '3', label);
        assert.equal(sh(x.project, 'status', '--porcelain'), '', label);
        assert.equal(x.d.deliveryRecord().blocked, null, label);
      }
    );
    assert.ok(points >= 8, `${points} writes were reached`);
  }
);

test(
  "10b: stopped at any write while the owner's --keep is carried out: one commit of it, in their words",
  { timeout: 900000 },
  async () => {
    const points = await sweep(
      async () => {
        const x = await world({ main: MAIN3 });
        await go(x, 'one', [step('T1'), step('S1')]);
        await useUp(x, 'T1', 'security', n => ({ 'T1.txt': `${n}`, 'new/a.txt': `${n}`, 'SPEC.md': `${n}` }));
        await doTask(x, 'S1');
        return x;
      },
      async x => {
        if (!entry(x).decided) x.d.decideEntry('L1', 'keep', 'خذها');
        await collect(x);
        // A machine check of a task cut in the middle is the manager's to run again, as in every version.
        if (t(x, 'T1').reason === 'check_interrupted') x.d.retry('T1');
        await collect(x);
      },
      (x, label) => {
        assert.equal(t(x, 'T1').state, 'accepted', label);
        assert.equal(
          sh(x.project, 'log', '--format=%s', '--grep', '^Director-Task: T1$', `${x.d.deliveryRecord().start}..`),
          'T1: write T1.txt',
          label
        );
        assert.equal(sh(x.project, 'show', 'HEAD:new/a.txt'), '3', label);
        assert.equal(sh(x.project, 'status', '--porcelain'), '', label);
        assert.deepEqual(stages(x), ['mandate', null, null], label);
        assert.equal(letters(x).filter((l: any) => l.reason === 'stage_closed').length, 1, label);
      }
    );
    assert.ok(points >= 10, `${points} writes were reached`);
  }
);

test(
  '10c: stopped at any write while a finding is set aside and the last stage closes: one entry, one closing, one last message',
  { timeout: 900000 },
  async () => {
    const one = { ...MAIN3, stages: [MAIN3.stages[0]] };
    const points = await sweep(
      async () => {
        const x = await world({ main: one });
        await go(x, 'one', [step('S1')]);
        for (let n = 1; n < 4; n++) {
          await sendWork(x, 'S1', { 'S1.txt': `${n}` });
          await collect(x);
          await reviewFails(x, 'S1', 'other');
          if (n < 3) await collect(x);
        }
        return x;
      },
      async x => {
        await collect(x);
        await collect(x);
      },
      (x, label) => {
        assert.deepEqual(
          x.d.all('review-list').map((e: any) => [e.id, e.held]),
          [['L1', undefined]],
          label
        );
        assert.equal(x.d.all('event').filter((e: any) => e.type === 'stage_closed').length, 1, label);
        assert.deepEqual(
          letters(x).map((l: any) => l.reason),
          ['work_done'],
          label
        );
        assert.equal(x.d.mandate()!.state, 'ended', label);
        assert.equal(x.d.all('event').filter((e: any) => e.type === 'mandate_ended').length, 1, label);
        assert.equal(sh(x.project, 'rev-list', '--count', `${x.d.deliveryRecord().start}..`), '1', label);
      }
    );
    assert.ok(points >= 8, `${points} writes were reached`);
  }
);

// ------------------------------------------------------------------ 11. the command line, with the real adapter and a scripted `t3`
const office = (main: any) => {
  const l = lab(),
    git = (...a: string[]) => sh(l.project, ...a),
    said = ['--owner-said', 'نعم، امشِ'],
    file = (name: string, v: any) => {
      writeFileSync(join(l.mgr, name), JSON.stringify(v));
      return join(l.mgr, name);
    },
    run = (...a: string[]) => {
      const r = l.director(...a);
      assert.equal(r.status, 0, `${a.join(' ')}\n${r.stdout}\n${r.stderr}`);
      return r;
    },
    plan = (title: string, stage: string, tasks: any[], over: any = {}) =>
      good(title, {
        allowedModels: undefined,
        readiness: { summary: 'nothing needed', items: [] },
        stage: { id: stage, closes: 'all', ends: true },
        tasks,
        ...over
      }),
    /** One round of a task: the file its agent would have written, and the reviewer's verdict. */
    round = (id: string, files: Record<string, string>, fail?: string) => {
      run('dispatch', '--task', id);
      for (const [f, c] of Object.entries(files)) writeFileSync(join(l.project, f), c);
      run('collect', '--task', id);
      const v = l.faulty(
        fail ? { FAKE_T3_REVIEW_FAIL: 'the empty input is wrong', FAKE_T3_REVIEW_RISK: fail } : {},
        'verify',
        '--task',
        id
      );
      assert.equal(v.status, 0, v.stderr);
      return run('collect', '--task', id).stdout;
    };
  assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 'Owner');
  git('config', 'user.email', 'owner@example.invalid');
  mkdirSync(join(l.project, 'tests'));
  writeFileSync(join(l.project, 'tests', 'ok.js'), 'process.exit(0)\n');
  writeFileSync(
    join(l.project, 'tests', 'exit.js'),
    "process.exit(require('fs').existsSync(process.argv[2]+'.txt')?0:1)\n"
  );
  git('add', '-A');
  git('commit', '-q', '-m', 'the project');
  l.write(w => {
    for (const id of ['W', 'R']) w.threads[id].runtimeMode = 'auto';
  });
  run('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M');
  const m = run('main-plan', '--file', file('main.json', main));
  run('main-plan', '--approve', m.stdout.trim(), ...said);
  run('team', '--coordinator', 'agent A', '--reviewer', 'agent B', ...said);
  run(
    'approve',
    '--hash',
    run('plan', '--file', file('p1.json', plan('first', 'S1', [step('T1')]))).stdout.trim(),
    ...said
  );
  round('T1', { 'T1.txt': 'x' });
  return { ...l, git, said, file, run_: run, plan, round, mainSaid: m.stderr };
};

test('11a: the command line: three stages to their end with one task held on the way, the list, and one answer of the owner', () => {
  const l = office(MAIN3);
  try {
    assert.match(l.mainSaid, /stages S1, S2, S3 close WITHOUT you/);
    const grant = l.run_('mandate', '--grant', ...l.said).stdout;
    assert.match(grant, /مراحل تُقفل وحدها إذا نجحت فحوصها: S1, S2, S3/);
    assert.match(
      grant,
      /3 جولات لفحوص نهاية المرحلة \(أو 8 خطط لم تقل واحدة منها إنها تنهيها\) ثم سؤال لك؛ وتذكير المدير بعد 10 و40 و100 دقيقة/
    );
    const submitPlan = (title: string, stage: string, tasks: any[]) => {
      l.run_('plan', '--file', l.file('p.json', l.plan(title, stage, tasks)));
      assert.equal(JSON.parse(l.run_('collect').stdout).approved.via, 'mandate');
    };
    submitPlan('one', 'S1', [step('S1')]);
    l.round('S1', { 'S1.txt': 'x' });
    submitPlan('two', 'S2', [step('A'), step('B', { dependsOn: ['A'] }), step('S2')]);
    for (let n = 0; n < 3; n++) l.round('A', { 'A.txt': `${n}` }, 'security');
    const q = JSON.parse(
      l.run_('question', '--task', 'A', '--text', 'A may leak a token', '--recommend', 'fix it: one line').stdout
    );
    assert.match(q.next, /It stops nothing.*dispatch --task S2/s);
    l.round('S2', { 'S2.txt': 'x' });
    let list = l.run_('list').stdout;
    assert.match(list, /^مشروع my-app: ما تم، وما ينتظرك/);
    assert.match(list, /المرحلة S1 \(Part S1\): أُقفلت[\s\S]*المرحلة S2 \(Part S2\): جارية[\s\S]*ينتظر قرارك: 2/);
    assert.match(
      list,
      /- L1: المهمة A، خطر أمني[^\n]*تنتظر معها: B[\s\S]*توصية المدير: fix it: one line[\s\S]*list --decide L1 --keep/
    );
    assert.equal(JSON.parse(l.run_('list', '--json').stdout).waits.length, 2);
    for (const bad of [
      ['list', '--decide', 'L1', '--fix'],
      ['list', '--decide', 'L1', ...l.said],
      ['list', '--decide', 'L1', '--fix', '--keep', ...l.said],
      ['list', '--answer', 'Q1']
    ])
      assert.equal(l.director(...bad).status, 1, bad.join(' '));
    assert.match(
      l.run_('report').stdout,
      /A: awaiting_owner — repair_limit\n {3}← محجوزة لقرار المالك[^\n]*list --decide L1/
    );
    assert.match(
      l.run_('list', '--decide', 'L1', '--keep', '--owner-said', 'خذها').stdout,
      /its work goes back into the project/
    );
    l.run_('collect');
    l.round('B', { 'B.txt': 'x' });
    submitPlan('three', 'S3', [step('S3')]);
    l.round('S3', { 'S3.txt': 'x' });
    const s = JSON.parse(l.run_('status', '--json').stdout);
    assert.equal(s.mandate.state, 'ended');
    assert.deepEqual(
      s.mainPlan.stages.map((x: any) => x.closed.via),
      ['mandate', 'mandate', 'mandate']
    );
    assert.deepEqual(
      s.inbox.filter((e: any) => e.type === 'letter').map((e: any) => e.reason),
      ['stage_closed', 'list_waits', 'stage_closed', 'work_done']
    );
    list = l.run_('list').stdout;
    assert.match(list, /لا شيء ينتظر قرارك[\s\S]*L1 \(A\): أُخذت كما هي \(«خذها»\)/);
    assert.equal(l.git('log', '-1', '--format=%s', 'main'), 'the project');
  } finally {
    l.cleanup();
  }
});

test('11b: the relay stays between two plans, asks T3 nothing while idle, wakes the manager when an answer is recorded, and goes at the end', async () => {
  const l = office({ ...MAIN3, stages: [MAIN3.stages[0]] });
  const until = async (f: () => boolean, what: string) => {
    for (let i = 0; i < 150 && !f(); i++) await new Promise(r => setTimeout(r, 200));
    assert.ok(f(), `${what}\n${readFileSync(join(l.mgr, 'instance', 'relay.log'), 'utf8').slice(-2000)}`);
  };
  const alive = () => existsSync(join(l.mgr, 'instance', 'relay.json'));
  try {
    assert.equal(l.live('mandate', '--grant', ...l.said).status, 0);
    await until(alive, 'the relay starts with the mandate, though no task is open');
    l.live('question', '--text', 'which name?', '--recommend', 'the short one');
    await new Promise(r => setTimeout(r, 4000));
    assert.ok(alive(), 'and stays');
    assert.equal(l.live('list', '--answer', 'Q1', '--owner-said', 'الطويل').status, 0);
    await until(
      () => (l.read().messages.M ?? []).some((m: any) => /question_answered/.test(m.text)),
      'the answer wakes the manager'
    );
    l.live('plan', '--file', l.file('p.json', l.plan('two', 'S1', [step('S1')])));
    await until(
      () => (l.read().messages.M ?? []).some((m: any) => /mandate_approved/.test(m.text)),
      'the plan goes on'
    );
    l.live('dispatch', '--task', 'S1');
    writeFileSync(join(l.project, 'S1.txt'), 'x');
    await until(() => JSON.parse(l.director('status', '--json').stdout).tasks[0].checkEvidence, 'its checks ran');
    l.live('verify', '--task', 'S1');
    await until(() => (l.read().messages.M ?? []).some((m: any) => /work_done/.test(m.text)), 'the end is told');
    await until(() => !alive(), 'and the relay goes');
  } finally {
    l.director('watch', '--stop');
    l.cleanup();
  }
});

// ------------------------------------------------------------------ 12. a plan that comes back, the guides
test('12a: a plan the mandate did not pass is in the same message when something else waits, and by itself when nothing does', () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1')]);
    await doTask(x, 'T1');
    x.d.ask({ text: 'which name?', recommend: 'the short one' });
    await submit(x, good('drifts', { tasks: [step('T2')] }), verdicts({ in_stage: FAIL('not needed') }));
    await submit(x, good('drifts again', { tasks: [step('T2')] }), verdicts({ in_stage: FAIL('not needed') }));
    await collect(x);
    tellOwner(x.d);
    assert.equal(heard(x as any).length, 1);
    assert.match(heard(x as any)[0].text, /أسئلة: 1؛ خطة لم يُجِزها التفويض/);
    assert.match(cli(x, 'list').stdout, /خطة لم يُجِزها التفويض: in_stage: not needed[\s\S]*approve --hash [0-9a-f]{64}/);
  }));

test('12c: added tasks the mandate did not pass are asked about when the plan in force has nothing left to do', () =>
  within(async x => {
    notifyOn(x as any);
    await go(x, 'one', [step('T1'), step('T2')]);
    for (const id of ['A1', 'A2']) {
      x.d.prepareAmendment({ tasks: [step(id)] });
      await x.d.decide(x.adapter);
      reply(x, verdicts({ in_stage: FAIL('not needed') }));
      await collect(x);
    }
    assert.equal(notices(x, 'mandate_decision').length, 1);
    assert.equal(x.d.owedToOwner().length, 0, 'T1 and T2 can go on');
    await doTask(x, 'T1');
    assert.equal(x.d.owedToOwner().length, 0);
    await doTask(x, 'T2');
    assert.deepEqual(
      x.d.owedToOwner().map((e: any) => e.reason),
      ['mandate_decision']
    );
  }));

test("12b: every new stop has its exit in the report's table, and the manager's texts name what this version adds", () => {
  const src = read('src/cli.ts') + read('src/tell.ts');
  for (const k of [
    'held',
    'held_failing',
    'taking_back',
    'question',
    'exit_rounds',
    'stage_close',
    'exit_check_process',
    'list_fix',
    'manager_next'
  ])
    assert.match(src, new RegExp(`\\n {2}${k}:`), k);
  const plan = read('skills/director-plan/SKILL.md'),
    run = read('skills/director-run/SKILL.md');
  for (const w of ['exitChecks', 'ownerSees', '"ends": true', 'answers'])
    assert.ok(plan.includes(w), `director-plan: ${w}`);
  for (const w of ['./director question', './director list', 'review list', 'exit checks'])
    assert.ok(run.includes(w), `director-run: ${w}`);
  assert.match(read('skills/director-review/SKILL.md'), /ownerFixes/);
  assert.match(read('templates/manager/guides/start.md'), /exitChecks/);
  assert.doesNotMatch(read('templates/manager/guides/start.md'), /no stage is closed/);
  assert.match(read('templates/manager/guides/stops.md'), /list --decide/);
  assert.match(read('docs/GUIDE.md'), /list --decide/);
});
void [approvals, carry, closePr, ghCalls, mergePr];
