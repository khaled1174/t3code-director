// v0.15.0: what the tests of the mandate start from: a real repository, a main plan and a team on record, one plan the owner approved and
// saw delivered on a branch, and the scripted T3 of the other tests, which says what each session may do without asking.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { Director } from '../src/director.ts';
import { labFixture, sendReview, sendWork, sh, type Lab } from './delivery-lab.ts';
import { promptContract } from './helpers.ts';

export const chat = { via: 'chat' as const, said: 'نعم' };
export const MAIN = {
  title: 'The product',
  source: 'SPEC.md',
  departures: 'none',
  stages: [
    { id: 'S1', title: 'Engine', usable: 'run a small task', exit: 'a real task finishes' },
    { id: 'S2', title: 'Gate', usable: 'checked merges', exit: 'a bad merge is refused' }
  ]
};
// v0.16.0: three stages that close by a check of the project: `tests/exit.js NAME` passes when NAME.txt is on the branch.
export const exitCheck = (name: string) => ({
  id: `${name} is there`,
  argv: [process.execPath, 'tests/exit.js', name]
});
export const MAIN3 = {
  title: 'The product',
  source: 'SPEC.md',
  departures: 'none',
  stages: ['S1', 'S2', 'S3'].map(id => ({
    id,
    title: `Part ${id}`,
    usable: `use ${id}`,
    exit: `${id}.txt is there`,
    exitChecks: [exitCheck(id)]
  }))
};
export const TEAM = { coordinator: 'agent A', reviewer: 'agent B' };
export const step = (id: string, over: any = {}): any => ({
  id,
  goal: `write ${id}.txt`,
  criteria: ['AC1'],
  rule: 'none',
  files: [`${id}.txt`],
  checks: [{ id: 'AC1', argv: [process.execPath, 'tests/ok.js'] }],
  ...over
});
/** A plan the law passes. */
export const good = (title: string, over: any = {}): any => ({
  title,
  stage: { id: 'S1', closes: 'the runner' },
  allowedModels: ['approved-model', 'approved-review'],
  protectedPaths: ['tests'],
  delivery: { mode: 'branch' },
  tasks: [step('T1')],
  ...over
});
export type World = Lab & {
  access: Record<string, string | null>;
  clock: { t: number };
  /** Reopens the record as a new process would. */
  again(): World;
};
export async function world(o: { grant?: boolean; first?: any; main?: any } = {}): Promise<World> {
  const x = labFixture() as World;
  x.access = { worker: 'auto', review: 'auto' };
  x.clock = { t: Date.parse('2026-12-28T08:00:00Z') };
  const inspect = x.adapter.inspect.bind(x.adapter);
  x.adapter.inspect = async (id: string) => ({ ...(await inspect(id)), access: x.access[id] }) as any;
  x.again = () => {
    try {
      x.d.close();
    } catch {}
    x.d = new Director(x.state);
    x.d.now = () => x.clock.t;
    return x;
  };
  x.d.now = () => x.clock.t;
  mkdirSync(join(x.project, 'tests'));
  writeFileSync(join(x.project, 'tests', 'ok.js'), 'process.exit(0)\n');
  if (o.main)
    writeFileSync(
      join(x.project, 'tests', 'exit.js'),
      `const has=require('fs').existsSync(process.argv[2]+'.txt');console.log(has?'there':process.argv[2]+'.txt is missing');process.exit(has?0:1)\n`
    );
  writeFileSync(join(x.project, 'SPEC.md'), 'build the engine, then the gate\n');
  sh(x.project, 'add', '-A');
  sh(x.project, 'commit', '-q', '-m', 'a check and the specification');
  if (o.first?.delivery?.mode === 'pr') sh(x.project, 'push', '-q', 'origin', 'main');
  x.d.approveMainPlan(x.d.setMainPlan(o.main ?? MAIN), chat);
  x.d.setTeam(TEAM, 'A works and B reviews');
  if (o.first !== null) {
    x.d.approve(x.d.setPlan(o.first ?? good('the first, by the owner')), chat);
    await carry(x);
  }
  if (o.grant !== false && o.first !== null) await x.d.grantMandate({}, 'امشِ بدوني', x.adapter);
  return x;
}
export const collect = (x: World) => x.d.tick(x.adapter, { collect: true, notify: 'none' });
/** Every open task of the plan in force is worked, checked, reviewed and committed. */
export async function carry(x: World) {
  for (let i = 0; i < 40; i++) {
    const t = x.d.currentTasks().find((t: any) => !['verified_done', 'accepted'].includes(t.state));
    if (!t) return collect(x);
    if (t.state === 'ready') await sendWork(x, t.id, { [`${t.id}-${x.d.get('plan').hash.slice(0, 6)}.txt`]: t.id });
    else if (t.state === 'reported_done' && t.checkEvidence) await sendReview(x, t.id, true);
    await collect(x);
  }
  throw new Error('the plan did not finish: ' + JSON.stringify(x.d.currentTasks().map((t: any) => [t.id, t.state])));
}
export const PASS = { verdict: 'pass', evidence: 'read the plan and SPEC.md:1' };
export const verdicts = (over: any = {}) => ({ in_stage: PASS, reversible: PASS, as_agreed: PASS, ...over });
export const deciders = (x: World) => x.d.all('attempt').filter((a: any) => a.kind === 'decide');
/** The decider answers its run in flight. */
export function reply(x: World, criteria: any = verdicts(), extra: any = {}) {
  const a = x.d.decidingRun(),
    c = promptContract(a.prompt);
  x.adapter.finish(a, {
    taskId: 'DECISION',
    attemptId: a.id,
    status: 'decided',
    planHash: c.planHash,
    criteria,
    ...extra
  });
  return a;
}
/** Submits a plan, has it decided, and collects. */
export async function submit(x: World, plan: any, criteria: any = verdicts()) {
  const h = x.d.setPlan(plan),
    r = await x.d.decide(x.adapter);
  if (r.state === 'sent') {
    reply(x, criteria);
    await collect(x);
  }
  return { h, r, d: x.d.all('decision').findLast((d: any) => d.planHash === h) };
}
export const FAIL = (evidence: string) => ({ verdict: 'fail', evidence });
export const approvals = (x: World, h?: string) =>
  x.d.all('event').filter((e: any) => e.type === 'plan_approved' && (!h || e.hash === h));
export const notices = (x: World, reason: string) => x.d.all('inbox').filter((e: any) => e.reason === reason);
export const text = (p: string) => readFileSync(p, 'utf8');

// ------------------------------------------------------------------ v0.16.0
/** One run of the reviewer that fails with this finding; `risk` undefined leaves it unsaid. */
export async function reviewFails(x: World, id: string, risk?: string, claim = 'the empty input is wrong') {
  const a = await x.d.dispatchReview(id, 'review', x.adapter),
    c = promptContract(x.d.get('attempt', a.id).prompt);
  x.adapter.finish(x.d.get('attempt', a.id), {
    taskId: id,
    attemptId: a.id,
    status: 'fail',
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, false])),
    findings: [{ severity: 'blocking', ...(risk ? { risk } : {}), criterion: null, claim, evidence: 'a.js:2' }]
  });
}
/** A task whose reviewer never passes it: three rounds, each with other content, until its repairs are used up. */
export async function useUp(
  x: World,
  id: string,
  risk?: string,
  files: (n: number) => Record<string, string> = n => ({ [`${id}.txt`]: `try ${n}` })
) {
  for (let n = 1; ['ready', 'needs_fix'].includes(x.d.task(id).state) && n < 6; n++) {
    await sendWork(x, id, files(n));
    await collect(x);
    if (x.d.task(id).state !== 'reported_done') continue;
    await reviewFails(x, id, risk);
    await collect(x);
  }
  return x.d.task(id);
}
/** One task worked, checked, passed and committed. */
export async function doTask(
  x: World,
  id: string,
  files: Record<string, string> = { [`${id}.txt`]: `${id} of ${x.d.get('plan').spec.title}` }
) {
  await sendWork(x, id, files);
  await collect(x);
  await sendReview(x, id, true);
  await collect(x);
  return x.d.task(id);
}
export const letters = (x: World) => x.d.all('inbox').filter((e: any) => e.type === 'letter');
