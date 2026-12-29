// v0.17.3: what the day after met (29 December 2026). Codex's own review refused a task twice before anything was done; the two runs took the
// round that a one-sentence repair needed, so the plan stopped on its owner. He accepted the finding, and the mandate would have stopped him
// again at the plan that was to put it right, with nothing in the question that said so.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, realpathSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { KNOWING_SAID, LOST_RUNS } from '../src/director.ts';
import { EXIT, exitHint } from '../src/tell.ts';
import { EXIT_EN, exitPair } from '../src/view.ts';
import { scratch, sendWork } from './delivery-lab.ts';
import { chat, collect, good, reviewFails, submit, world, carry, type World } from './mandate-lab.ts';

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
/** The coordinator reports blocked_external; `over` is what else its report holds. */
const refused = async (x: World, over: any = {}, before?: () => void) => {
  const a = await x.d.dispatch('T1', null, x.adapter);
  before?.();
  x.adapter.finish(x.d.get('attempt', a.id), {
    taskId: 'T1',
    attemptId: a.id,
    status: 'blocked_external',
    reason: 'the automatic approval review refused: no direct authorization of the owner is shown',
    ...over
  });
  await collect(x);
  const now = x.d.get('attempt', a.id).uncounted;
  if (x.d.task('T1').state === 'blocked_external') x.d.retry('T1');
  return now;
};
const fails = async (x: World, n: number, risk = 'security') => {
  await sendWork(x, 'T1', { 'T1.txt': `try ${n}` });
  await collect(x);
  await reviewFails(x, 'T1', risk, 'the guide says what the code does not do');
  await collect(x);
};

// ------------------------------------------------------------------ 1. work that was stopped before it began
test('1: under a mandate a run refused before anything was done costs no round, twice for one task', () =>
  within(async x => {
    await submit(x, good('confined', { maxRepairs: 2 }));
    assert.equal(x.d.runs()!.max, 6);
    for (let i = 0; i < LOST_RUNS; i++) assert.equal(await refused(x, { files: [], subagents: [] }), 'not_started');
    assert.equal(x.d.runs()!.used, 0);
    // The case itself: two refusals, two rounds that failed, and the third round is still there.
    await fails(x, 1);
    await fails(x, 2);
    assert.deepEqual([x.d.task('T1').state, x.d.runs()!.left, x.d.runs()!.short], ['needs_fix', 2, false]);
    // A third refusal counts: a task that is always refused still meets the limit.
    assert.equal(await refused(x), undefined);
    assert.equal(x.d.runs()!.used, 5);
  }));

test('1b: a blocked run that did something counts, and so does every one without a mandate', async () => {
  await within(async x => {
    await submit(x, good('half done', { maxRepairs: 2 }));
    assert.equal(await refused(x, { files: ['T1.txt'] }), undefined, 'it says that it changed a file');
    assert.equal(await refused(x, { files: [], subagents: ['sub-1'] }), undefined, 'a sub-agent was started');
  });
  await within(async x => {
    await submit(x, good('changed', { maxRepairs: 2 }));
    const said = await refused(x, { files: [] }, () => writeFileSync(join(x.project, 'left.txt'), 'half'));
    assert.equal(said, undefined, 'the project is not what it was when the run was sent');
  });
  await within(
    async x => {
      x.d.approve(x.d.setPlan(good('by the owner', { maxRepairs: 2 })), chat);
      assert.equal(await refused(x, { files: [], subagents: [] }), undefined);
      assert.equal(x.d.runs()!.used, 1);
    },
    { grant: false }
  );
});

// ------------------------------------------------------------------ 2. taking a finding, and what it does to the mandate
const stuck = async (x: World, risk = 'security') => {
  await submit(x, good('at its limit', { maxRepairs: 2 }));
  // Two counted runs before the rounds, so that the runs end before the repairs do.
  await refused(x, { files: ['a'] });
  await refused(x, { files: ['a'] });
  await fails(x, 1, risk);
  await fails(x, 2, risk);
  assert.deepEqual([x.d.task('T1').state, x.d.runs()!.short], ['needs_fix', true]);
};

test('2: the question says that the finding holds the mandate, and one answer settles both', () =>
  within(async x => {
    await stuck(x);
    const b: any = x.d.brief('T1');
    assert.equal(b.ownerMayAccept, true);
    assert.equal(b.acceptHoldsMandate, KNOWING_SAID);
    assert.ok(x.d.runsSaid().includes(KNOWING_SAID));
    const was = x.d.mandate()!;
    x.d.accept('T1', 'take it, and go on: I know of it', { knowing: true });
    const m = x.d.mandate()!;
    assert.equal(m.id, was.id, 'the same mandate, and nothing else of it changed');
    assert.deepEqual({ ...m, known: undefined }, { ...was, known: undefined });
    assert.deepEqual(m.known, [x.d.task('T1').acceptance.reviewAttemptId]);
    assert.equal(x.d.all('event').filter((e: any) => e.type === 'mandate_knows').length, 1);
    await collect(x);
    assert.equal((await submit(x, good('the repair'))).d.outcome, 'go');
    await carry(x);
  }));

test('2b: a plain accept leaves the mandate where it was: held for this stage, and that is said', () =>
  within(async x => {
    await stuck(x);
    x.d.accept('T1', 'take it');
    assert.equal(x.d.mandate()!.known, undefined);
    assert.match(x.d.holdsMandate(x.d.task('T1'))!.said, /security: the guide says what the code does not do/);
    await collect(x);
    const { d } = await submit(x, good('the repair'));
    assert.equal(d.criteria.no_open_danger.verdict, 'fail');
  }));

test('2c: --knowing is refused, and nothing is recorded, where it covers nothing', async () => {
  await within(async x => {
    await stuck(x, 'other');
    assert.equal((x.d.brief('T1') as any).acceptHoldsMandate, undefined);
    assert.ok(!x.d.runsSaid().includes(KNOWING_SAID));
    assert.throws(() => x.d.accept('T1', 'take it', { knowing: true }), /there is none here. Nothing was changed/);
    assert.equal(x.d.task('T1').state, 'needs_fix');
    assert.equal(x.d.accept('T1', 'take it'), 'findings');
  });
  await within(
    async x => {
      x.d.approve(x.d.setPlan(good('by the owner', { maxRepairs: 2 })), chat);
      await fails(x, 1);
      assert.throws(() => x.d.accept('T1', 'take it', { knowing: true }), /Nothing was changed/);
      assert.equal(x.d.accept('T1', 'take it'), 'findings');
    },
    { grant: false }
  );
});

test('2d: the exit of a task at its limit names --knowing in both languages, only where it applies', () => {
  const t = { id: 'T1', state: 'awaiting_owner', reason: 'run_limit', quiescent: true },
    d = (holds: boolean): any => ({
      acceptOffer: () => true,
      holdsMandate: () => (holds ? { review: 'r', said: 's' } : null)
    });
  for (const reason of ['run_limit', 'repair_limit']) {
    assert.match(exitHint({ ...t, reason }, d(true)), /accept --task ID .*--knowing/);
    assert.match(exitPair({ ...t, reason }, d(true))!.en, /accept --task T1 .*--knowing/);
    assert.doesNotMatch(exitHint({ ...t, reason }, d(false)), /--knowing/);
  }
  assert.ok(EXIT.run_limit_knowing && EXIT_EN.run_limit_knowing);
});

// ------------------------------------------------------------------ 3. the texts
test('3: PRINCIPLES.md says how the owner decides, and that it gives no authority; the start names the text only the owner writes', () => {
  const lines = read('templates', 'manager', 'PRINCIPLES.md');
  assert.match(lines, /It gives you no authority/);
  assert.match(lines, /a match says that you know them, not that the decision was right/);
  assert.match(read('templates', 'manager', 'AGENTS.md'), /`PRINCIPLES\.md`, theirs too.*no authority/);
  const start = read('templates', 'manager', 'guides', 'start.md');
  assert.match(start, /believes only what the owner wrote in that session/);
  assert.match(start, /you never send it for them/);
  assert.match(start, /Ask by kind of work, for the whole main plan, once; never task by task/);
  assert.match(read('templates', 'manager', 'guides', 'stops.md'), /Never look for another way to the same effect/);
});

test('3b: PRINCIPLES.md is made once, in a new folder and in an old one, and a refresh never touches it', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-c0173-'))),
    m = join(dir, 'm'),
    file = join(m, 'PRINCIPLES.md'),
    run = (...a: string[]) => {
      const r = spawnSync(
        process.execPath,
        ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), ...a],
        { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
      );
      assert.equal(r.status, 0, r.stderr);
    },
    refresh = () => run('refresh', '--state', join(m, 'instance', 'state.sqlite'));
  try {
    run('new', '--dir', m);
    assert.equal(readFileSync(file, 'utf8'), read('templates', 'manager', 'PRINCIPLES.md'));
    writeFileSync(file, 'mine\n');
    refresh();
    assert.equal(readFileSync(file, 'utf8'), 'mine\n');
    rmSync(file);
    refresh();
    assert.equal(
      readFileSync(file, 'utf8'),
      read('templates', 'manager', 'PRINCIPLES.md'),
      'a folder of before 0.17.3'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
