// v0.18.0: one permission, once. On 29 December 2026 one live trial of a project cost its owner four questions, and a fifth was coming: may it
// run, write the permission in the other session, approve the plan, approve the plan that replaces it. The mandate had no place for "this is
// allowed, up to there", and a plan that a program's own demand had stopped was his to close.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DECIDE_PROTOCOL, NEVER_ALLOWED, normalizeUses, readAtMost, REPLACES } from '../src/mandate.ts';
import { promptContract } from './helpers.ts';
import { scratch, sendWork, sh } from './delivery-lab.ts';
import {
  chat,
  collect,
  deciders,
  FAIL,
  good,
  notices,
  reviewFails,
  submit,
  verdicts,
  world,
  carry,
  type World
} from './mandate-lab.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url)),
  read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');
after(() => rmSync(scratch, { recursive: true, force: true }));
const within = async (f: (x: World) => Promise<any>, o: any = {}) => {
  const x = await world(o);
  try {
    await f(x);
  } finally {
    x.cleanup();
  }
};
const WORDS = 'شغّل Claude الحقيقي بتسجيل دخولي على النسخة المنفصلة فقط، وبحد 11 جلسة';
const uses = (most: number, spent: number, over: any = {}) => ({
  uses: [{ allowance: 'A1', most, spent, read: 'trials/live/report.json', ...over }]
});
const contractOf = (x: World) => promptContract(deciders(x).at(-1).prompt);
/** The agent says that something outside stands in its way; `over` is what else the report holds. */
const blocked = async (x: World, reason = 'the program refused every write as a sensitive file', over: any = {}) => {
  const a = await x.d.dispatch('T1', null, x.adapter);
  x.adapter.finish(x.d.get('attempt', a.id), {
    taskId: 'T1',
    attemptId: a.id,
    status: 'blocked_external',
    reason,
    files: ['trials/settings.json'],
    ...over
  });
  await collect(x);
};

// ------------------------------------------------------------------ 1. the allowance
test('1: what the owner allowed reaches the decider in their own words, with its bound and what was drawn before', () =>
  within(async x => {
    const a = x.d.allowMandate(WORDS, { atMost: '11 live sessions' });
    assert.deepEqual([a.id, a.stage, a.atMost], ['A1', 'S1', { n: 11, of: 'live sessions' }]);
    // A plan that does not name it is judged as before, and the decider is not told that anything is allowed.
    await submit(x, good('no live run'));
    assert.equal(contractOf(x).allowed, undefined);
    await carry(x);
    const { d } = await submit(x, good('the live draft', uses(3, 1)));
    assert.equal(d.outcome, 'go');
    const c = contractOf(x);
    assert.equal(c.allowed.never, NEVER_ALLOWED);
    assert.equal(c.allowed.list[0].ownerSaid, WORDS);
    assert.deepEqual(c.allowed.list[0].thisPlan, uses(3, 1).uses[0]);
    assert.deepEqual(c.allowed.list[0].earlierPlans, []);
    await carry(x);
    await submit(x, good('the live run', uses(7, 4)));
    const again = contractOf(x).allowed.list[0].earlierPlans;
    assert.deepEqual(
      again.map((p: any) => [p.title, p.most, p.spent, p.tasks.length]),
      [['the live draft', 3, 1, 1]]
    );
  }));

test('1b: code holds the number: over the bound, less than was spent before, or no number at all sends the plan back', () =>
  within(async x => {
    x.d.allowMandate(WORDS, { atMost: '11 live sessions' });
    const back = async (over: any, why: RegExp) => {
      const n = deciders(x).length,
        { r, d } = await submit(x, good('live', over));
      assert.equal(r.state, 'back');
      assert.match(d.criteria.reversible.evidence, why);
      assert.equal(deciders(x).length, n, 'the decider was not asked');
    };
    await back(uses(11, 1), /1 spent and up to 11 more is over the 11 live sessions/);
    await back({ uses: [{ allowance: 'A1' }] }, /say in "uses" the "most"/);
    await back({ uses: [{ allowance: 'A2' }] }, /no such allowance is open for this stage \(open: A1\)/);
    assert.equal((await submit(x, good('the first', uses(4, 5)))).d.outcome, 'go');
    await carry(x);
    await back(uses(2, 3), /an earlier plan already said 5/);
  }));

test('1c: an allowance answers the question that waited: the changed plan is judged, and the owner is not asked once more', () =>
  within(async x => {
    const no = verdicts({ reversible: FAIL('it runs with the sign-in of the owner') });
    assert.equal((await submit(x, good('live, first'), no)).d.outcome, 'back');
    assert.equal((await submit(x, good('live, second'), no)).d.outcome, 'owner');
    assert.equal(notices(x, 'mandate_decision').length, 1);
    x.d.allowMandate(WORDS, { atMost: '11 live sessions' });
    assert.equal(x.d.mandateOver(notices(x, 'mandate_decision')[0]), true, 'the notice speaks of nothing any more');
    const { r, d } = await submit(x, good('live, third', uses(8, 0)));
    assert.deepEqual([r.state, d.outcome], ['sent', 'go']);
    assert.equal(x.d.get('control').approved, x.d.get('plan').hash);
  }));

test('1c2: also when the question had passed on to a later version of the plan', () =>
  within(async x => {
    const no = verdicts({ reversible: FAIL('it runs with the sign-in of the owner') });
    await submit(x, good('live, first'), no);
    await submit(x, good('live, second'), no);
    assert.equal((await submit(x, good('live, reworded'))).r.state, 'owner', 'it carries the question on');
    x.d.allowMandate(WORDS, { atMost: '11 live sessions' });
    const { r, d } = await submit(x, good('live, with the allowance', uses(8, 0)));
    assert.deepEqual([r.state, d.outcome], ['sent', 'go']);
  }));

test('1d: it lasts as long as its stage and its mandate, stays when the mandate is given again, and only the owner withdraws it', () =>
  within(async x => {
    x.d.allowMandate(WORDS);
    x.d.allowMandate('اقرأ مجلد التجارب', { stage: 'all' });
    await x.d.grantMandate({}, 'مرة ثانية', x.adapter);
    assert.deepEqual(
      x.d.allowances().map(a => a.id),
      ['A1', 'A2']
    );
    assert.throws(() => x.d.withdrawAllowance('A1', ' '), /the owner's to take back/);
    await submit(x, good('live', { uses: [{ allowance: 'A1' }] }));
    assert.throws(() => x.d.withdrawAllowance('A1', 'لا'), /the plan in force works under A1/);
    x.d.withdrawAllowance('A2', 'لا أريده');
    await carry(x);
    x.d.closeStage('S1', 'seen', chat);
    assert.deepEqual(x.d.allowances(), []);
    assert.equal(
      (await submit(x, { ...good('later', { uses: [{ allowance: 'A1' }] }), stage: { id: 'S2', closes: 'x' } })).r
        .state,
      'back'
    );
    x.d.revokeMandate('خلاص');
    assert.throws(() => x.d.allowMandate(WORDS), /no mandate is in force/);
  }));

test('1e: words are never cut, and what is not an allowance is refused before anything is recorded', () =>
  within(async x => {
    assert.throws(() => x.d.allowMandate('ا'.repeat(2001)), /they are never cut/);
    assert.throws(() => x.d.allowMandate(''), /the owner's to give/);
    assert.throws(() => x.d.allowMandate(WORDS, { stage: '9' }), /no open stage 9/);
    assert.throws(() => x.d.allowMandate(WORDS, { atMost: 'eleven' }), /a whole number and what it counts/);
    assert.equal(x.d.mandate()!.allows, undefined);
    assert.deepEqual(readAtMost(' 11 live sessions '), { n: 11, of: 'live sessions' });
    for (const bad of [[], [{ allowance: 'B1' }], [{ allowance: 'A1', most: -1 }], [{ allowance: 'A1', max: 1 }], {}])
      assert.throws(() => normalizeUses(bad), /invalid uses/);
    assert.throws(() => normalizeUses([{ allowance: 'A1' }, { allowance: 'A1' }]), /invalid uses/);
    // While the decider reads, nothing it was shown changes.
    x.d.setPlan(good('being read'));
    await x.d.decide(x.adapter);
    assert.throws(() => x.d.allowMandate(WORDS), /is being decided/);
  }));

test('1f: an allowance taken back before the approval undoes the decision', () =>
  within(async x => {
    x.d.allowMandate(WORDS);
    const h = x.d.setPlan(good('live', { uses: [{ allowance: 'A1' }] }));
    await x.d.decide(x.adapter);
    x.d.withdrawAllowance('A1', 'غيّرت رأيي');
    const a = x.d.decidingRun(),
      c = promptContract(a.prompt);
    x.adapter.finish(a, {
      taskId: 'DECISION',
      attemptId: a.id,
      status: 'decided',
      planHash: c.planHash,
      criteria: verdicts()
    });
    await collect(x);
    assert.notEqual(x.d.get('control').approved, h);
    assert.match(x.d.standing(h).criteria.reversible.evidence, /no such allowance is open/);
  }));

// ------------------------------------------------------------------ 2. a plan that could not be carried out
test('2: the manager closes a plan that something outside stopped, and the decider reads what the new one replaces', () =>
  within(async x => {
    await submit(x, good('as it was thought'));
    const gone = x.d.get('plan').hash;
    await blocked(x);
    assert.equal(x.d.task('T1').state, 'blocked_external');
    assert.equal(x.d.replaceRefused(), null);
    assert.match(x.d.nextStep('T1'), /abandon --replace --reason/);
    await x.d.replacePlan('it needs one folder more to read, shown with a stand-in');
    const { d } = await submit(x, good('as it can be done'));
    assert.equal(d.outcome, 'go');
    const r = contractOf(x).replaces;
    assert.deepEqual(
      [r.title, r.approvedBy, r.why],
      ['as it was thought', 'mandate', 'it needs one folder more to read, shown with a stand-in']
    );
    assert.deepEqual(
      r.tasks.map((t: any) => [t.id, t.wasOpen, t.criteria.length > 0]),
      [['T1', true, true]]
    );
    assert.equal(x.d.all('event').find((e: any) => e.type === 'plan_abandoned').hash, gone);
    await carry(x);
    // The plan after it replaces nothing.
    await submit(x, good('the next'));
    assert.equal(contractOf(x).replaces, undefined);
  }));

test('2b: it is no way round a finding, a limit, an allowance that is out, a missing agent, or the owner', async () => {
  const no = (x: World, why: RegExp) => {
    assert.match(x.d.replaceRefused()!, why);
    assert.throws(
      () => x.d.abandon('r', undefined, { replace: true }),
      /not the manager's to replace.*Nothing was changed/s
    );
    assert.notEqual(x.d.task('T1').state, 'abandoned');
  };
  await within(async x => {
    await submit(x, good('a finding'));
    no(x, /nothing outside the work stopped it/);
    await sendWork(x, 'T1', { 'T1.txt': '1' });
    await collect(x);
    await reviewFails(x, 'T1', 'other');
    await collect(x);
    no(x, /T1 \(needs_fix\)/);
    await blocked(x, 'cannot');
    no(x, /T1 \(blocked_external\)/); // it had failed a review: closing it would begin its repairs again
  });
  await within(async x => {
    await submit(x, good('out of allowance'));
    await blocked(x, 'quota');
    no(x, /T1 \(blocked_external\)/);
  });
  await within(async x => {
    await submit(x, good('nobody to do it'));
    await blocked(x, 'team_unavailable');
    no(x, /T1 \(blocked_external\)/);
  });
  await within(
    async x => {
      x.d.approve(x.d.setPlan(good('no mandate')), chat);
      await blocked(x);
      no(x, /no mandate is in force/);
    },
    { grant: false }
  );
});

test('2c: the third time in a stage is the owner’s, and dropping the work is theirs always', () =>
  within(async x => {
    for (let i = 0; i < REPLACES; i++) {
      await submit(x, good(`try ${i}`));
      await blocked(x, `cause ${i}`);
      assert.throws(() => x.d.abandon('r', undefined, { replace: true, dropWork: true }), /Nothing was changed/);
      await x.d.replacePlan(`cause ${i}`);
    }
    await submit(x, good('once more'));
    await blocked(x, 'a third cause');
    assert.match(x.d.replaceRefused()!, /2 plans of stage S1 were replaced under this mandate already/);
    x.d.abandon('they said so', 'أغلقها');
    assert.equal(x.d.task('T1').state, 'abandoned');
  }));

test('2d: what the stopped task left in the project is kept beside the branch, and the plan in its place starts clean', () =>
  within(async x => {
    const stop = async (after?: () => void) => {
      const a = await x.d.dispatch('T1', null, x.adapter);
      writeFileSync(join(x.project, 'half.txt'), 'half of it');
      x.adapter.finish(x.d.get('attempt', a.id), {
        taskId: 'T1',
        attemptId: a.id,
        status: 'blocked_external',
        reason: 'the program refused',
        files: ['half.txt']
      });
      await collect(x);
      after?.();
    };
    await submit(x, good('it leaves a file'));
    await stop();
    const { kept } = await x.d.replacePlan('shown with a stand-in');
    assert.equal(existsSync(join(x.project, 'half.txt')), false);
    assert.match(sh(x.project, 'show', kept!), /half of it/);
    const { d } = await submit(x, good('in its place'));
    assert.equal(d.outcome, 'go');
    assert.equal(contractOf(x).replaces.workKept, `git show ${kept}`);
    await carry(x);
    assert.equal(x.d.task('T1').state, 'verified_done');
    // A file that somebody else changed since is not the task's to move: the plan stays as it was, and the owner is told.
    await submit(x, good('again'));
    await stop(() => writeFileSync(join(x.project, 'mine.txt'), 'the owner wrote this'));
    await assert.rejects(x.d.replacePlan('r'), /the plan was not closed: .*mine\.txt/s);
    assert.equal(x.d.task('T1').state, 'blocked_external');
    assert.equal(readFileSync(join(x.project, 'mine.txt'), 'utf8'), 'the owner wrote this');
    assert.equal(readFileSync(join(x.project, 'half.txt'), 'utf8'), 'half of it');
  }));

// ------------------------------------------------------------------ 3. the words
test('3: the short and the long form of the law say the same two things, and the guides say when to ask', () => {
  const long = read('skills', 'director-review', 'SKILL.md');
  for (const t of [DECIDE_PROTOCOL, long]) {
    assert.match(t, /within every bound they set and no wider/);
    assert.match(t, /`allowed\.never`/);
    assert.match(t, /takes the place of one that could not be carried out as written/);
    assert.match(t, /drops a check or a criterion that did not cause the stop/);
  }
  const start = read('templates', 'manager', 'guides', 'start.md');
  assert.match(start, /^## What the stages need of the owner: asked once, before the work/m);
  assert.match(start, /A trial that needs a permission nobody gave beforehand is not started/);
  assert.match(read('templates', 'manager', 'guides', 'stops.md'), /Never use it to have a finding go away/);
});

test('3b: the command line: allow, show, withdraw, and a mistyped word does nothing', () =>
  within(async x => {
    const state = x.state,
      run = (...a: string[]) => {
        const r = spawnSync(
          process.execPath,
          ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), ...a, '--state', state],
          { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
        );
        return { code: r.status, out: r.stdout + r.stderr };
      };
    x.d.close();
    let r = run('mandate', '--allow', '--owner-said', WORDS, '--at-most', '11 live sessions');
    assert.equal(r.code, 0, r.out);
    assert.match(r.out, /recorded as A1 \(stage S1, until it closes; at most 11 live sessions\)/);
    assert.match(run('mandate').out, /مسموح مسبقًا \(A1، المرحلة S1، بحد أعلى 11 live sessions\)/);
    r = run('mandate', '--allow', '--owner-said', WORDS, '--knowing');
    assert.equal(r.code, 1);
    assert.match(r.out, /nothing was done: mandate does not know --knowing/);
    assert.equal(run('mandate', '--allow').code, 1);
    r = run('mandate', '--withdraw', 'A1', '--owner-said', 'لا');
    assert.equal(r.code, 0, r.out);
    assert.doesNotMatch(run('mandate').out, /A1/);
    x.again();
  }));
