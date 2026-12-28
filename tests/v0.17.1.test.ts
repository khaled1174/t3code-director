// v0.17.1: what the first plan under a real mandate met (28 December 2026). Its first run ended with no report and counted, so the worst case
// of `maxRuns` no longer covered the rounds, and the plan stopped on an owner who was away, with a round of its repairs unused.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { rmSync } from 'node:fs';
import { LOST_RUNS } from '../src/director.ts';
import { scratch, sendReview, sendWork } from './delivery-lab.ts';
import { chat, collect, good, notices, reviewFails, submit, world, type World } from './mandate-lab.ts';

after(() => rmSync(scratch, { recursive: true, force: true }));
const within = async (f: (x: World) => Promise<any>, o: any = {}) => {
  const x = await world(o);
  try {
    await f(x);
  } finally {
    x.cleanup();
  }
};
/** A run that ends with no report, and the manager's retry. */
const lose = async (x: World, kind: 'execute' | 'review' = 'execute') => {
  const a =
    kind === 'execute'
      ? await x.d.dispatch('T1', null, x.adapter)
      : await x.d.dispatchReview('T1', 'review', x.adapter);
  x.adapter.finish(x.d.get('attempt', a.id), undefined);
  await collect(x);
  assert.equal(x.d.task('T1').reason, 'invalid_or_failed_result');
  x.d.retry('T1');
};
const round = async (x: World, n: number) => {
  await sendWork(x, 'T1', { 'T1.txt': `try ${n}` });
  await collect(x);
  await reviewFails(x, 'T1', 'data_loss');
  await collect(x);
};

test('1: under a mandate a run with no report costs no round, and the third round is reached without the owner', () =>
  within(async x => {
    assert.equal((await submit(x, good('markdown', { maxRepairs: 2 }))).d.outcome, 'go');
    assert.equal(x.d.runs()!.max, 6);
    await lose(x);
    assert.deepEqual([x.d.runs()!.used, x.d.all('attempt').at(-1).uncounted], [0, 'no_report']);
    await round(x, 1);
    await round(x, 2);
    assert.deepEqual([x.d.task('T1').state, x.d.task('T1').repairs, x.d.runs()!.left], ['needs_fix', 2, 2]);
    assert.equal(x.d.runs()!.short, false);
    await sendWork(x, 'T1', { 'T1.txt': 'right' });
    await collect(x);
    await lose(x, 'review');
    assert.equal(x.d.runs()!.left, 1, 'a review with no report is no round either');
    await sendReview(x, 'T1', true);
    await collect(x);
    assert.equal(x.d.task('T1').state, 'verified_done');
    assert.equal(notices(x, 'runs_short').length, 0);
  }));

test('2: a session that never reports still meets the limit', () =>
  within(async x => {
    await submit(x, good('silent', { maxRepairs: 2 }));
    for (let i = 0; i < LOST_RUNS; i++) await lose(x);
    assert.equal(x.d.runs()!.used, 0);
    for (let i = 1; i <= 5; i++) {
      await lose(x);
      assert.equal(x.d.runs()!.used, i);
    }
    assert.equal(x.d.runs()!.short, true);
    await assert.rejects(x.d.dispatch('T1', null, x.adapter), /the run limit cannot cover what is left/);
  }));

test('3: a review that gave no verdict and is done again costs none; the second is the question it was', () =>
  within(async x => {
    await submit(x, good('unsure', { maxRepairs: 2 }));
    await sendWork(x, 'T1', { 'T1.txt': 'one' });
    await collect(x);
    const vague = async () => {
      const a = await x.d.dispatchReview('T1', 'review', x.adapter);
      x.adapter.finish(x.d.get('attempt', a.id), {
        taskId: 'T1',
        attemptId: a.id,
        status: 'inconclusive',
        findings: 'could not run it'
      });
      await collect(x);
    };
    await vague();
    assert.deepEqual([x.d.task('T1').state, x.d.runs()!.used], ['reported_done', 1]);
    await vague();
    assert.deepEqual([x.d.task('T1').reason, x.d.runs()!.used], ['review_inconclusive', 2]);
  }));

test('4: without a mandate every run counts, as before', () =>
  within(
    async x => {
      x.d.approve(x.d.setPlan(good('by the owner', { maxRepairs: 2 })), chat);
      await lose(x);
      assert.equal(x.d.runs()!.used, 1);
      assert.equal(x.d.all('attempt').at(-1).uncounted, undefined);
    },
    { grant: false }
  ));
