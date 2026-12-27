// v0.17.0: records for the interface's tests and pictures that the ENGINE wrote: each is the scripted T3 and a real repository of
// tests/mandate-lab.ts driven to one state under a mandate. Nothing in them is put into the record by hand.
import assert from 'node:assert/strict';
import {
  MAIN3,
  collect,
  doTask,
  good,
  reply,
  step,
  submit,
  useUp,
  verdicts,
  world,
  FAIL,
  type World
} from './mandate-lab.ts';

/** A plan of the stage that is open, passed by the decider and approved by the mandate. */
export async function go(x: World, title: string, tasks: any[], stage: any = {}, over: any = {}) {
  const id = x.d.mainPlan()!.stages.find(s => !s.closed)!.id,
    r = await submit(x, good(title, { stage: { id, closes: 'all of it', ...stage }, tasks, ...over }));
  assert.equal(x.d.get('control').approved, r.h, JSON.stringify(r.d));
  return r.h;
}
/**
 * The lab's clock stands still at one moment, which is right for the engine's tests and gives every run of a record the same time. The page
 * orders and measures by time, so from here on the record is stamped with the real clock, as the engine does outside a test.
 */
async function three(o: any = {}) {
  const x = await world({ main: MAIN3, ...o });
  Object.defineProperty(x.clock, 't', { get: () => Date.now(), set: () => {} });
  return x;
}
/** Each ends the stage it is in: one plan with the task that the stage's exit check looks for. */
async function stage(x: World, id: string) {
  await go(x, `${id}: all of it`, [step('B'), step(id, { dependsOn: ['B'] })], { ends: true });
  await doTask(x, 'B', { [`B-${id}.txt`]: 'b' });
  await doTask(x, id);
}
export const SCENES: Record<string, () => Promise<World>> = {
  /** Two stages closed by their checks under the mandate, the third under way: one task done, one in flight. */
  async active() {
    const x = await three();
    await stage(x, 'S1');
    await stage(x, 'S2');
    await go(x, 'S3: the last part', [step('B'), step('S3', { dependsOn: ['B'] })], { ends: true });
    await doTask(x, 'B', { 'B-S3.txt': 'b' });
    await x.d.dispatch('S3', null, x.adapter);
    return x;
  },
  /** A task held for the owner (a security finding), one set aside on the review list, a question of the manager, and the one message. */
  async held() {
    const x = await three();
    await go(x, 'S1: the runner', [step('T1'), step('T2', { dependsOn: ['T1'] }), step('B'), step('S1')]);
    await useUp(x, 'B', 'other');
    await useUp(x, 'T1', 'security');
    x.d.ask({ text: 'T1 can leak a token. Again, or as it is?', recommend: 'again: the fix is small', taskId: 'T1' });
    x.d.ask({ text: 'Which name for the command?', recommend: 'the short one' });
    await doTask(x, 'S1');
    await collect(x);
    return x;
  },
  /** A session lost its isolation while a plan under the mandate had work left. */
  async suspended() {
    const x = await three();
    await go(x, 'S1: the runner', [step('T1'), step('S1', { dependsOn: ['T1'] })]);
    x.access.review = 'full-access';
    await x.d.dispatch('T1', null, x.adapter).catch(() => {});
    await x.d.tick(x.adapter, { advance: true, notify: 'none' });
    return x;
  },
  /** In shadow: the decider decided, and the owner is still asked. */
  async shadow() {
    const x = await three({ grant: false });
    await x.d.grantMandate({ shadow: true }, 'جرّب فقط', x.adapter);
    await submit(x, good('S1: the runner', { stage: { id: 'S1', closes: 'all of it' } }));
    return x;
  },
  /** The decider's allowance was out: no judgement, and a time when it returns. */
  async quota() {
    const x = await three();
    x.d.setPlan(good('S1: the runner', { stage: { id: 'S1', closes: 'all of it' } }));
    await x.d.decide(x.adapter);
    const a = x.d.decidingRun();
    x.adapter.finish(a, {
      taskId: 'DECISION',
      attemptId: a.id,
      status: 'blocked_external',
      reason: 'quota',
      retryAt: new Date(x.clock.t + 5 * 3600000).toISOString()
    });
    await collect(x);
    return x;
  },
  /** The decision let the plan through, and its approval cannot be made: a session T3 does not read. */
  async applying() {
    const x = await three();
    x.d.setPlan(good('S1: the runner', { stage: { id: 'S1', closes: 'all of it' } }));
    const inspect = x.adapter.inspect;
    await x.d.decide(x.adapter);
    reply(x);
    x.adapter.inspect = async (id: string) => {
      if (id === 'worker') throw new Error('T3: no such thread');
      return inspect(id);
    };
    await collect(x);
    return x;
  },
  /** A plan the decider sent back to the manager, with its reason. */
  async back() {
    const x = await three();
    await submit(
      x,
      good('S1: the runner', { stage: { id: 'S1', closes: 'all of it' } }),
      verdicts({ in_stage: FAIL('T1 serves stage S2, not S1') })
    );
    return x;
  },
  /** Every stage closed with no act of the owner, one task set aside on the way: the mandate has ended. */
  async ended() {
    const x = await three();
    await stage(x, 'S1');
    await go(x, 'S2: all of it', [step('B'), step('S2', { dependsOn: ['B'] })], { ends: true });
    await useUp(x, 'B', 'other');
    await doTask(x, 'S2');
    await stage(x, 'S3');
    return x;
  }
};
