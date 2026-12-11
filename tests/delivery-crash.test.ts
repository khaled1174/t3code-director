// v0.10.1 (docs/DESIGN-0.10.1.md): delivery stopped at every step. A scenario drives the engine from an approved plan to its end. Its run
// without a stop is recorded: every Git/gh command and every write to the record made inside delivery's own code, each named with its
// occurrence ("git commit #2", "transaction in delivery #5"). Then, for EVERY recorded point, the process stops just before it, a new
// process carries the plan on from whatever the record says, and the same invariants are checked for every scenario. The run without a
// stop is made twice and must reach the same points in the same order, so a point not reached is a failure, not a note. Where the first
// stop falls after an action outside (a commit, a push, a pull request, a branch) and before its result is on record, every point of the
// recovery is swept as a second stop, and a third process finishes. Points are never sampled: a sweep is complete or not run.
//   npm test                 scenario (a), single stops; the deliver path (commit, push, pull request) with single and double stops,
//                            simulated and with a child process really killed (C4)
//   npm run test:crash       every scenario, single and double stops (CRASH_SWEEP=all)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync, rmSync, existsSync, cpSync, statSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';
import * as G from '../src/delivery.ts';
import { SETTLED } from '../src/director.ts';
import {
  scratch,
  labFixture,
  reopen,
  task,
  spec,
  sendWork,
  sendReview,
  hook,
  record,
  ghCalls,
  prs,
  sh,
  ok,
  opts,
  refuseEdits,
  refuseViews,
  closePr,
  mergePr,
  plantPr,
  type Lab,
  type Point,
  type Seen
} from './delivery-lab.ts';

const ALL = process.env.CRASH_SWEEP === 'all';
after(() => rmSync(scratch, { recursive: true, force: true }));

// ================================================================== driving the engine
const attempts = (x: Lab, id: string, kind: 'execute' | 'review') =>
  x.d.all('attempt').filter((a: any) => a.taskId === id && a.kind === kind && x.d.chain().includes(a.planHash)).length;
type Files = (id: string, round: number) => Record<string, string>;
/**
 * Carries the current plan on from whatever state the record is in, until every task (or every task in `only`) is settled: the relay's
 * tick, and the manager's next send. A state it does not know how to continue from is a failure with the state, reason and detail; it
 * never retries, accepts or delivers on the owner's behalf.
 */
async function drive(
  x: Lab,
  files: Files,
  o: { only?: string[]; failFirstReview?: string[]; learned?: (id: string, round: number) => any[] } = {}
) {
  for (let i = 0; i < 40; i++) {
    await x.d.tick(x.adapter, opts);
    const t = x.d
      .currentTasks()
      .filter((t: any) => !o.only || o.only.includes(t.id))
      .find((t: any) => !SETTLED.includes(t.state));
    if (!t) return;
    if (t.state === 'ready' || t.state === 'needs_fix') {
      const round = attempts(x, t.id, 'execute');
      await sendWork(x, t.id, files(t.id, round), o.learned ? { learned: o.learned(t.id, round) } : {});
    } else if (t.state === 'reported_done' && t.checkEvidence)
      await sendReview(x, t.id, !(o.failFirstReview?.includes(t.id) && attempts(x, t.id, 'review') === 0));
    else if (!['reported_done', 'running', 'verifying'].includes(t.state))
      throw new Error(
        `the driver does not know how to carry on: ${t.id} is ${t.state} (reason ${t.reason ?? 'none'}): ${JSON.stringify(t.detail ?? null).slice(0, 400)}`
      );
  }
  throw new Error(
    'the plan did not finish in 40 rounds: ' +
      JSON.stringify(x.d.currentTasks().map((t: any) => [t.id, t.state, t.reason]))
  );
}
/** The plan with this title is in the record and approved (submitted and approved again when the stop came before it was). */
function ensure(x: Lab, s: any) {
  if (x.d.get('plan')?.spec.title !== s.title) x.d.setPlan(s);
  const h = x.d.get('plan').hash;
  if (x.d.get('control')?.approved !== h) x.d.approve(h);
}

// ================================================================== scenarios
type Run = { x: Lab; phase: string; mark(p: string): void };
type PlanExpect = {
  title: string;
  mode: 'branch' | 'pr';
  files: Record<string, Record<string, string>>;
  complete: boolean;
};
type Scenario = {
  name: string;
  plans: PlanExpect[];
  /** Resumable: called once from the start in every process, and goes on from whatever state the record is in. */
  run(r: Run): Promise<void>;
  /** delivery_blocked causes the scenario itself produces, in order; anything else was caused by a stop. */
  blocked: string[];
  finalBlock: string | null;
  clean: boolean;
  abandoned?: { files: Record<string, string> };
  /** v0.12.0: the project map the scenario ends with: [about, note, task, file content] per entry. Absent: nothing is learned. */
  map?: [string, string, string, string][];
  fixture?: () => Lab;
};
const one: Files = id => (({ T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } }) as any)[id];
const T12 = (mode: 'branch' | 'pr') =>
  spec('two tasks', [task('T1'), task('T2', ['T1'])], { mode, ...(mode === 'pr' ? { base: 'main' } : {}) });

const SCENARIOS: Scenario[] = [
  {
    name: 'a: mode pr, two tasks',
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      { title: 'two tasks', mode: 'pr', complete: true, files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } } }
    ],
    async run(r) {
      ensure(r.x, T12('pr'));
      await drive(r.x, one);
    }
  },
  {
    name: 'b: mode branch, two tasks',
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      {
        title: 'two tasks',
        mode: 'branch',
        complete: true,
        files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } }
      }
    ],
    async run(r) {
      ensure(r.x, T12('branch'));
      await drive(r.x, one);
    }
  },
  // v0.12.0: each report offers what it learned. The first round's offer waits on T1 and is replaced by the repair's; the map learns the
  // repair's two and T2's one, each in the transaction that makes its task verified. Stops fall before and after those writes.
  {
    name: 'c: a repair in the middle (T1 fails its first review, the repair passes)',
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      {
        title: 'two tasks',
        mode: 'branch',
        complete: true,
        files: { T1: { 'a.js': 'one\n', 'notes.txt': 'kept\n' }, T2: { 'b.js': 'two\n' } }
      }
    ],
    map: [
      ['a.js', 'a.js exports one value and nothing else.', 'T1', 'one\n'],
      ['notes.txt', 'notes.txt is kept by hand; tools never write it.', 'T1', 'kept\n'],
      ['b.js', 'b.js holds the second value.', 'T2', 'two\n']
    ],
    async run(r) {
      ensure(r.x, T12('branch'));
      // The first round writes a.js and notes.txt; the repair rewrites a.js. One commit holds both rounds' work as it stands.
      await drive(
        r.x,
        (id, round) =>
          id === 'T1'
            ? round === 0
              ? { 'a.js': 'draft\n', 'notes.txt': 'kept\n' }
              : { 'a.js': 'one\n' }
            : one(id, round),
        {
          failFirstReview: ['T1'],
          learned: (id, round) =>
            id === 'T2'
              ? [{ about: 'b.js', note: 'b.js holds the second value.' }]
              : round === 0
                ? [{ about: 'a.js', note: 'a.js is a draft for now.' }]
                : [
                    { about: 'a.js', note: 'a.js exports one value and nothing else.' },
                    { about: 'notes.txt', note: 'notes.txt is kept by hand; tools never write it.' }
                  ]
        }
      );
    }
  },
  {
    name: 'd: amendment after completion, mode pr (second push, the same pull request, its body refreshed)',
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      {
        title: 'one task, then one more',
        mode: 'pr',
        complete: true,
        files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } }
      }
    ],
    async run(r) {
      if (!r.x.d.currentTasks().some((t: any) => t.id === 'T2')) {
        ensure(r.x, spec('one task, then one more', [task('T1')], { mode: 'pr', base: 'main' }));
        await drive(r.x, one);
        r.mark('amendment');
        const h = r.x.d.amendment()?.hash ?? r.x.d.prepareAmendment({ tasks: [task('T2', ['T1'])] });
        r.x.d.approve(h);
      }
      r.mark('amendment');
      await drive(r.x, one);
    }
  },
  {
    name: "e: two plans that both name a task T1 (mode branch; the second plan starts from the first one's branch)",
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      { title: 'plan one', mode: 'branch', complete: true, files: { T1: { 'one.js': 'first plan\n' } } },
      { title: 'plan two', mode: 'branch', complete: true, files: { T1: { 'two.js': 'second plan\n' } } }
    ],
    async run(r) {
      if (r.x.d.get('plan')?.spec.title !== 'plan two') {
        ensure(r.x, spec('plan one', [task('T1')], { mode: 'branch' }));
        await drive(r.x, () => ({ 'one.js': 'first plan\n' }));
        r.mark('plan two');
        r.x.d.setPlan(spec('plan two', [task('T1')], { mode: 'branch' }));
      }
      r.mark('plan two');
      ensure(r.x, spec('plan two', [task('T1')], { mode: 'branch' }));
      await drive(r.x, () => ({ 'two.js': 'second plan\n' }));
    }
  },
  // v0.11.3 (F3): as d, but the service refuses the first update of the pull request's description. The delivery is not held for it; the
  // deliver (or a delivery step after the retry interval) updates the same pull request. Every stop, before and after the refused edit, ends the same way.
  {
    name: "g: amendment after completion, mode pr, the first update of the pull request's description refused (tried again, the same pull request)",
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      {
        title: 'one task, then one more',
        mode: 'pr',
        complete: true,
        files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } }
      }
    ],
    fixture: () => {
      const x = labFixture();
      refuseEdits(x.root, 1);
      return x;
    },
    async run(r) {
      if (!r.x.d.currentTasks().some((t: any) => t.id === 'T2')) {
        ensure(r.x, spec('one task, then one more', [task('T1')], { mode: 'pr', base: 'main' }));
        await drive(r.x, one);
        r.mark('amendment');
        const h = r.x.d.amendment()?.hash ?? r.x.d.prepareAmendment({ tasks: [task('T2', ['T1'])] });
        r.x.d.approve(h);
      }
      r.mark('amendment');
      await drive(r.x, one);
      r.mark('deliver');
      await r.x.d.deliver();
    }
  },
  // v0.12.3 (A): as d, but between the two tasks the owner closes the request and opens another from the branch to main. The later work is
  // read for, the closed request is never written to, and the open one is adopted in its place (pushed to and described). Every stop,
  // between the reading and the write and between the adoption and its record included, ends the same way, with no request created.
  {
    name: 'h: amendment after completion, mode pr, the request closed by the owner and another opened (adopted in its place)',
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      {
        title: 'one task, then one more',
        mode: 'pr',
        complete: true,
        files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } }
      }
    ],
    async run(r) {
      if (!r.x.d.currentTasks().some((t: any) => t.id === 'T2')) {
        ensure(r.x, spec('one task, then one more', [task('T1')], { mode: 'pr', base: 'main' }));
        await drive(r.x, one);
        r.mark('owner');
        const far = prs(r.x.root);
        if (far.length === 1 && far[0].state === 'OPEN') {
          closePr(r.x.root, 1);
          plantPr(r.x.root, r.x.d.deliveryRecord().branch, 'main');
        }
        r.mark('amendment');
        const h = r.x.d.amendment()?.hash ?? r.x.d.prepareAmendment({ tasks: [task('T2', ['T1'])] });
        r.x.d.approve(h);
      }
      r.mark('amendment');
      await drive(r.x, one);
    }
  },
  // v0.12.3 (A): the owner merges the request, then a task is added: its work is committed and pushed to the branch, nothing is written to
  // the merged request and none is opened (pr_merged). The owner opens one from the branch to main; deliver adopts and describes it.
  {
    name: 'i: amendment after the request was merged, mode pr (pr_merged; the owner opens another, deliver adopts it)',
    blocked: ['pr_merged'],
    finalBlock: null,
    clean: true,
    plans: [
      {
        title: 'one task, then one more',
        mode: 'pr',
        complete: true,
        files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } }
      }
    ],
    async run(r) {
      if (!r.x.d.currentTasks().some((t: any) => t.id === 'T2')) {
        ensure(r.x, spec('one task, then one more', [task('T1')], { mode: 'pr', base: 'main' }));
        await drive(r.x, one);
        r.mark('owner');
        const far = prs(r.x.root);
        if (far.length === 1 && far[0].state === 'OPEN') mergePr(r.x.root, 1);
        r.mark('amendment');
        const h = r.x.d.amendment()?.hash ?? r.x.d.prepareAmendment({ tasks: [task('T2', ['T1'])] });
        r.x.d.approve(h);
      }
      r.mark('amendment');
      await drive(r.x, one);
      r.mark('owner opens');
      if (prs(r.x.root).length === 1) plantPr(r.x.root, r.x.d.deliveryRecord().branch, 'main');
      r.mark('deliver');
      await r.x.d.deliver();
    }
  },
  // v0.12.4 (A): as a, but the first reading of GitHub fails (a server error, as gh 2.46.0 gives it). Nothing is written in that step and the
  // try is counted; the owner's deliver reads again and goes through the same gate: the remote branch read, pushed, one request opened. Every
  // stop, between a reading and a write and between a write and its record, recovers through that gate.
  {
    name: 'j: mode pr, two tasks, the first reading of GitHub fails (counted, nothing written; deliver reads again, pushes and opens)',
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      { title: 'two tasks', mode: 'pr', complete: true, files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } } }
    ],
    fixture: () => {
      const x = labFixture();
      refuseViews(x.root, 1);
      return x;
    },
    async run(r) {
      ensure(r.x, T12('pr'));
      await drive(r.x, one);
      r.mark('deliver');
      await r.x.d.deliver();
    }
  },
  // v0.13.1 (C1): as a, but the owner runs deliver while T2 is still open. It reads all that a step at completion reads (the open requests,
  // the remote's branch, where a push goes) and writes nothing: no branch on the remote and no request after it. Every stop inside that
  // reading recovers, and the plan ends delivered as in a.
  {
    name: "k: mode pr, two tasks, the owner's deliver while T2 is open (a full reading; nothing written), then the rest",
    blocked: [],
    finalBlock: null,
    clean: true,
    plans: [
      { title: 'two tasks', mode: 'pr', complete: true, files: { T1: { 'a.js': 'one\n' }, T2: { 'b.js': 'two\n' } } }
    ],
    async run(r) {
      ensure(r.x, T12('pr'));
      await drive(r.x, one, { only: ['T1'] });
      if (!SETTLED.includes(r.x.d.task('T2').state)) {
        r.mark('deliver, T2 open');
        const branch = r.x.d.deliveryRecord().branch,
          before = [ok(r.x.bare, 'rev-parse', '-q', '--verify', `refs/heads/${branch}`), prs(r.x.root).length];
        await r.x.d.deliver();
        assert.deepEqual(
          [ok(r.x.bare, 'rev-parse', '-q', '--verify', `refs/heads/${branch}`), prs(r.x.root).length],
          before,
          'deliver with a task open wrote nothing'
        );
      }
      r.mark('T2');
      await drive(r.x, one);
    }
  },
  // After the abandon the hook is fixed and deliver runs: the record keeps the block it had (commit_failed). T1 was verified, not
  // abandoned (abandon closes open tasks only), so its work in the tree is not "abandoned work" to the engine; it writes nothing either way.
  {
    name: 'f: abandon (T1 verified, its commit refused by a hook; the owner abandons, fixes the hook, runs deliver)',
    blocked: ['commit_failed'],
    finalBlock: 'commit_failed',
    clean: false,
    plans: [{ title: 'two tasks', mode: 'pr', complete: false, files: {} }],
    abandoned: { files: { 'a.js': 'one\n' } },
    async run(r) {
      if (!r.x.d.currentTasks().some((t: any) => t.state === 'abandoned')) {
        hook(r.x, true);
        ensure(r.x, T12('pr'));
        await drive(r.x, one, { only: ['T1'] });
        r.x.d.abandon('the owner stops this plan');
      }
      r.mark('abandoned');
      hook(r.x, false);
      await r.x.d.deliver();
      await r.x.d.tick(r.x.adapter, opts);
    }
  }
];

// ================================================================== the invariants, written once
const GIT_WRITES = new Set([
  'add',
  'commit',
  'push',
  'switch',
  'checkout',
  'reset',
  'branch',
  'merge',
  'rebase',
  'tag',
  'fetch',
  'update-ref',
  'stash',
  'rm',
  'mv',
  'restore',
  'clean'
]);
const isWrite = (argv: string[]) =>
  argv[0] === 'gh'
    ? argv[1] === 'pr' && ['create', 'edit', 'merge', 'close'].includes(argv[2])
    : GIT_WRITES.has(argv.slice(1).find(a => !a.startsWith('-')) ?? '');
type Refs = { main: string; originMain: string; bareMain: string };
const refs = (x: { project: string; bare: string }): Refs => ({
  main: sh(x.project, 'rev-parse', 'refs/heads/main'),
  originMain: sh(x.project, 'rev-parse', 'refs/remotes/origin/main'),
  bareMain: sh(x.bare, 'rev-parse', 'refs/heads/main')
});
const trailers = (x: Lab, range: string[]) =>
  sh(
    x.project,
    'log',
    '--reverse',
    '--format=%H%x1f%(trailers:key=Director-Plan,valueonly,separator=%x1d)%x1f%(trailers:key=Director-Task,valueonly,separator=%x1d)%x1e',
    ...range
  )
    .split('\x1e')
    .map(s => s.trim())
    .filter(Boolean)
    .map(s => {
      const [sha, plan, tsk] = s.split('\x1f');
      const l = (v = '') =>
        v
          .split('\x1d')
          .map(y => y.trim())
          .filter(Boolean);
      return { sha, plan: l(plan), task: l(tsk) };
    });

/** At any moment, a stop's included: no task's commit exists twice (anywhere in the repository, on any branch). */
function neverRepeated(x: Lab): string[] {
  const n = new Map<string, string[]>();
  for (const c of trailers(x, ['--all']))
    if (c.task.length) {
      const k = `${c.plan.join('+')}/${c.task.join('+')}`;
      n.set(k, [...(n.get(k) ?? []), c.sha.slice(0, 8)]);
    }
  return [...n].filter(([, v]) => v.length > 1).map(([k, v]) => `${k} committed ${v.length} times (${v.join(', ')})`);
}

/** Once recovery has finished. `points`: every point every process of the run reached. */
function invariants(sc: Scenario, x: Lab, before: Refs, points: Seen[]): string[] {
  const p: string[] = [...neverRepeated(x)],
    d: any = x.d;
  // Every plan the record has seen, by hash: its title, and the hash it was first approved as (an amendment keeps its first plan's record).
  const hist = new Map<string, any>(
    d.db
      .prepare("SELECT id,value FROM records WHERE kind='plan-history'")
      .all()
      .map((r: any) => [String(r.id), JSON.parse(String(r.value))])
  );
  const rootOf = (h: string) => {
    let at = h;
    for (let i = 0; i < 50 && hist.get(at)?.amends; i++) at = hist.get(at).amends;
    return at;
  };
  const recs: any[] = d.all('delivery'),
    recOf = (title: string) => recs.find(r => hist.get(r.root)?.title === title);
  const log = trailers(x, ['refs/heads/main..HEAD']),
    seen = new Map<string, string>();
  for (const c of log) {
    if (c.plan.length !== 1 || c.task.length !== 1) {
      p.push(`commit ${c.sha.slice(0, 8)} carries ${c.plan.length} plan and ${c.task.length} task trailers`);
      continue;
    }
    const hs = [...hist.keys()].filter(h => h.startsWith(c.plan[0])),
      title = hs.length === 1 ? hist.get(rootOf(hs[0]))?.title : null,
      want = sc.plans.find(q => q.title === title);
    if (!want || !(c.task[0] in want.files)) {
      p.push(`commit ${c.sha.slice(0, 8)} (${c.plan[0]} ${c.task[0]}) belongs to no task of the scenario`);
      continue;
    }
    seen.set(`${title}/${c.task[0]}`, c.sha);
  }
  const allBranch = sc.plans.every(q => q.mode === 'branch');
  for (const q of sc.plans) {
    const rec = recOf(q.title);
    if (!rec) {
      p.push(`no delivery record for "${q.title}"`);
      continue;
    }
    const mine = [...hist.keys()].filter(h => rootOf(h) === rec.root),
      last = mine.find(h => ![...hist.values()].some(v => v.amends === h));
    // One commit per task, with exactly its files as the agent left them, and the record names it.
    for (const [id, files] of Object.entries(q.files)) {
      const sha = seen.get(`${q.title}/${id}`);
      if (!sha) {
        p.push(`${q.title}/${id} has no commit`);
        continue;
      }
      const names = sh(x.project, 'show', '--name-only', '--format=', sha).split('\n').filter(Boolean).sort();
      if (JSON.stringify(names) !== JSON.stringify(Object.keys(files).sort()))
        p.push(`${q.title}/${id}'s commit holds ${names.join(',')}, not ${Object.keys(files).sort().join(',')}`);
      for (const [f, c] of Object.entries(files))
        if (ok(x.project, 'show', `${sha}:${f}`) !== c.trimEnd()) p.push(`${q.title}/${id}'s commit has another ${f}`);
      const e = rec.tasks?.[id];
      if (e?.commit !== sha)
        p.push(
          `the record of ${q.title}/${id} names ${e?.commit?.slice(0, 8) ?? (e?.empty ? 'no changes' : 'nothing')}, Git has ${sha.slice(0, 8)}`
        );
    }
    // The record names no commit that is not this plan's own (two plans may both name a task T1), and none for a task without work.
    for (const [id, e] of Object.entries<any>(rec.tasks ?? {}))
      if (e.commit) {
        const t = ok(x.project, 'log', '-1', '--format=%(trailers:key=Director-Plan,valueonly)', e.commit)?.trim();
        if (!t || !mine.some(h => h.startsWith(t)))
          p.push(
            `the record of "${q.title}" names for ${id} the commit ${e.commit.slice(0, 8)}, whose plan trailer is ${t || 'missing'}`
          );
        if (!(id in q.files))
          p.push(`the record of "${q.title}" names a commit for ${id}, which had no work to commit`);
      }
    if (q.complete !== !!d.get('inbox', `plan-complete:${last}`))
      p.push(`plan_complete ${q.complete ? 'not raised' : 'raised'} for "${q.title}"`);
    if ((rec.blocked?.cause ?? null) !== (q === sc.plans.at(-1) ? sc.finalBlock : null))
      p.push(
        `"${q.title}" delivery is blocked: ${rec.blocked?.cause ?? 'not'} ${JSON.stringify(rec.blocked?.detail ?? '').slice(0, 200)}`
      );
    // v0.12.3: the open requests of the branch (a closed or merged one is history), and none written to after it stopped being open.
    const remote = ok(x.bare, 'rev-parse', '-q', '--verify', `refs/heads/${rec.branch}`),
      open = prs(x.root).filter(r => r.head === rec.branch && r.state === 'OPEN');
    for (const r of prs(x.root))
      if (r.state !== 'OPEN' && r.bodyAtClose !== null && r.body !== r.bodyAtClose)
        p.push(`pull request #${r.number} (${r.state}) was written to after it stopped being open`);
    if (q.mode === 'pr' && q.complete) {
      // The far side: the remote branch is HEAD, and there is one pull request, the one the record names, whose body is the final report.
      if (remote !== rec.head || remote !== sh(x.project, 'rev-parse', 'HEAD'))
        p.push(
          `origin's ${rec.branch} is ${remote?.slice(0, 8) ?? 'missing'}, HEAD ${sh(x.project, 'rev-parse', 'HEAD').slice(0, 8)}`
        );
      // v0.12.5 (A2): after the recovery's last reading, "pushed" is what is on the far side, and the last push on record is the head
      // (a push whose record a stop lost is recorded from the reading).
      if (q === sc.plans.at(-1) && d.deliveryStatus().pushed !== (remote === rec.head))
        p.push(
          `the status says pushed ${d.deliveryStatus().pushed}, the far side has ${remote?.slice(0, 8) ?? 'nothing'}`
        );
      if (q === sc.plans.at(-1) && rec.push?.head !== rec.head)
        p.push(`the last push on record is ${rec.push?.head?.slice(0, 8) ?? 'none'}, the head ${rec.head.slice(0, 8)}`);
      if (open.length !== 1)
        p.push(
          `${open.length} pull requests for ${rec.branch} on the far side (${open.map(r => '#' + r.number).join(', ')})`
        );
      else {
        const pr = open[0],
          n = Number(
            String(rec.pr?.url ?? '')
              .split('/')
              .pop()
          );
        if (pr.state !== 'OPEN' || pr.base !== rec.base) p.push(`the pull request is ${pr.state} against ${pr.base}`);
        if (n !== pr.number)
          p.push(`the record names pull request ${rec.pr?.url ?? 'none'}, the far side has #${pr.number}`);
        if (q === sc.plans.at(-1) && pr.body !== d.prBody()) p.push(`the pull request body is not the final report`);
        for (const id of Object.keys(q.files)) {
          const sha = seen.get(`${q.title}/${id}`);
          if (sha && !pr.body.includes(`- Commit: ${sha.slice(0, 12)}`))
            p.push(`the pull request body does not name ${id}'s commit`);
        }
      }
    } else {
      if (open.length)
        p.push(`a pull request exists for "${q.title}" (mode ${q.mode}${q.complete ? '' : ', not complete'})`);
      if (remote) p.push(`"${q.title}" is on origin (mode ${q.mode}${q.complete ? '' : ', not complete'})`);
    }
  }
  if (allBranch) {
    // Mode branch: nothing leaves the machine and gh is never called, over the whole run, every process included.
    const out = points.filter(s => s.argv && (s.argv[0] === 'gh' || s.argv[1] === 'push'));
    if (out.length) p.push(`mode branch ran ${out.map(s => s.id).join(', ')}`);
    if (ghCalls(x.root).length) p.push(`mode branch called gh ${ghCalls(x.root).length} times`);
    const heads = sh(x.bare, 'for-each-ref', '--format=%(refname)', 'refs/heads');
    if (heads !== 'refs/heads/main') p.push(`origin has ${heads.replace(/\n/g, ', ')}`);
  }
  const cur = recOf(sc.plans.at(-1)!.title);
  if (cur && ok(x.project, 'symbolic-ref', '--short', 'HEAD') !== cur.branch)
    p.push(`HEAD is not on the delivery branch ${cur.branch}`);
  if (JSON.stringify(refs(x)) !== JSON.stringify(before))
    p.push(`a base ref moved: ${JSON.stringify(before)} -> ${JSON.stringify(refs(x))}`);
  const status = sh(x.project, 'status', '--porcelain', '--untracked-files=all');
  if (sc.clean && status) p.push(`the tree is not clean: ${status.replace(/\n/g, ' | ')}`);
  // A stop alone never needs the owner: no delivery_blocked beyond what the scenario itself causes, no task held.
  const causes = d
    .all('event')
    .filter((e: any) => e.type === 'delivery_blocked')
    .map((e: any) => e.cause);
  if (JSON.stringify(causes) !== JSON.stringify(sc.blocked))
    p.push(`delivery was blocked: ${JSON.stringify(causes)} (the scenario itself: ${JSON.stringify(sc.blocked)})`);
  const held = d
    .currentTasks()
    .filter((t: any) => t.reason === 'delivery_blocked')
    .map((t: any) => t.id);
  if (held.length) p.push(`tasks held for the owner by delivery: ${held.join(', ')}`);
  // v0.12.0: the map is what the run with no stop learns: each offer of a verified task once, nothing from a replaced report, nothing twice.
  const sha = (c: string) => createHash('sha256').update(c).digest('hex'),
    want = (sc.map ?? []).map(([about, note, tsk, content]) => [
      createHash('sha256')
        .update(about + '\n' + note)
        .digest('hex')
        .slice(0, 12),
      about,
      note,
      tsk,
      'reviewed',
      1,
      sha(content)
    ]);
  const got = d.all('map').map((e: any) => [e.id, e.about, e.note, e.task, e.verified, e.count, e.sha256]);
  if (JSON.stringify(got.sort()) !== JSON.stringify(want.sort()))
    p.push(`the map is ${JSON.stringify(got)}, not ${JSON.stringify(want)}`);
  if (sc.abandoned) {
    for (const [f, c] of Object.entries(sc.abandoned.files))
      if (!existsSync(join(x.project, f)) || readFileSync(join(x.project, f), 'utf8') !== c)
        p.push(`${f} is not in the tree as the agent wrote it`);
    if (log.length) p.push(`${log.length} commit(s) on the branch of an abandoned plan`);
    const w = points.filter(s => s.phase === 'abandoned' && s.argv && isWrite(s.argv));
    if (w.length) p.push(`after the abandon the engine ran ${w.map(s => s.id).join('; ')}`);
    if (ghCalls(x.root).some(c => c[1] === 'create' || c[1] === 'edit')) p.push('a pull request was opened or edited');
  }
  return p;
}

// ================================================================== a run: processes, each stopped at its point or run to the end
class Crash extends Error {}
type Proc = { seen: Seen[]; stoppedAt: string | null };
/** A new process on the same record: the dead one's hold on it (a pid that no longer runs) is gone, the T3 platform lives on. */
function restart(r: Run): string[] {
  const raw = new DatabaseSync(r.x.state),
    said = raw.prepare('SELECT COUNT(*) AS n, MAX(rowid) AS m FROM records').get() as any,
    plan = raw.prepare("SELECT value FROM records WHERE kind='plan'").get() as any;
  raw.exec('DELETE FROM lease');
  raw.close();
  reopen(r.x);
  r.phase = 'start';
  // The new process reads the record the dead one left: the same plan and the same rows.
  const now = (r.x.d as any).db.prepare('SELECT COUNT(*) AS n, MAX(rowid) AS m FROM records').get();
  return now.n === said.n &&
    now.m === said.m &&
    JSON.stringify(r.x.d.get('plan')) === (plan ? String(plan.value) : 'null')
    ? []
    : ['the new process does not read the record the stopped one left'];
}
/**
 * One run of a scenario. Process i stops before `stops[i]` (the dead process closes the record and is thrown out of the engine; whatever
 * it still tries fails on the closed record), then the next process starts on the same record. The last process runs to the end.
 */
async function once(sc: Scenario, stops: Point[]) {
  const x = (sc.fixture ?? labFixture)(),
    before = refs(x),
    r: Run = {
      x,
      phase: 'start',
      mark(ph) {
        r.phase = ph;
      }
    },
    procs: Proc[] = [],
    problems: string[] = [];
  let map = '';
  try {
    for (let i = 0; ; i++) {
      const at = stops[i] ?? null,
        rec = record(
          x.d,
          at,
          id => {
            try {
              x.d.close();
            } catch {}
            throw new Crash(id);
          },
          () => r.phase
        );
      try {
        await sc.run(r);
      } catch (e: any) {
        if (!rec.stopped()) throw e;
      }
      G.setGitTrace(null);
      procs.push({ seen: rec.seen, stoppedAt: rec.stopped() });
      if (at && rec.stopped() !== at.id) {
        problems.push(`process ${i + 1} did not reach ${at.id}`);
        break;
      }
      if (!at) break;
      problems.push(...neverRepeated(x).map(m => `right after the stop at ${at.id}: ${m}`), ...restart(r));
    }
    if (!problems.length)
      problems.push(
        ...invariants(
          sc,
          x,
          before,
          procs.flatMap(q => q.seen)
        )
      );
    map = JSON.stringify(
      x.d
        .all('map')
        .map((e: any) => [e.id, e.about, e.note, e.task, e.plan, e.verified, e.count, e.sha256, e.kind])
        .sort()
    );
  } catch (e: any) {
    problems.push(
      'ERROR ' +
        String(e?.stack ?? e)
          .split('\n')
          .slice(0, 3)
          .join(' / ')
          .slice(0, 600)
    );
  } finally {
    G.setGitTrace(null);
    x.cleanup();
  }
  return { problems, procs, map };
}
const ident = (s: Point) => `${s.kind}:${s.id}`;
const shape = (procs: Proc[]) => JSON.stringify(procs.map(q => q.seen.map(s => [s.phase, s.kind, s.id])));
/** The first stops that fall after an action outside succeeded and before its result is on record: the points after it up to its record. */
function afterOutside(seen: Seen[]): { action: string; at: Seen }[] {
  const out: { action: string; at: Seen }[] = [];
  seen.forEach((s, i) => {
    if (s.kind !== 'git' || !/^(git commit|git push|git switch|gh pr create) #/.test(s.id)) return;
    for (let j = i + 1; j < seen.length; j++) {
      out.push({ action: s.id, at: seen[j] });
      if (seen[j].kind === 'write') break;
    }
  });
  return out;
}

async function sweep(sc: Scenario, o: { double: boolean }) {
  const t0 = Date.now(),
    base = await once(sc, []),
    again = await once(sc, []);
  assert.deepEqual(base.problems, [], 'the scenario itself (no stop) breaks an invariant');
  assert.equal(
    shape(again.procs),
    shape(base.procs),
    'two runs without a stop reach the same points in the same order'
  );
  const points = base.procs[0].seen,
    bad: string[] = [],
    fail = (l: string) => {
      bad.push(l);
      console.log(`# FAIL ${sc.name}: ${l}`);
    };
  let stopped = 0;
  for (const s of points) {
    const res = await once(sc, [s]);
    if (res.procs[0].stoppedAt === s.id) stopped++;
    if (res.problems.length) fail(`${ident(s)} [${s.phase}]: ${res.problems.join(' ; ')}`);
    else if (res.map !== base.map)
      fail(
        `${ident(s)} [${s.phase}]: the map after recovery differs from the run with no stop: ${res.map} / ${base.map}`
      );
  }
  const single = {
    points: points.length,
    git: points.filter(s => s.kind === 'git').length,
    write: points.filter(s => s.kind === 'write').length,
    stopped,
    broke: bad.length,
    s: (Date.now() - t0) / 1000
  };
  console.log(
    `# sweep ${sc.name}: ${single.points} points recorded (${single.git} git/gh, ${single.write} writes), stopped at ${stopped}, ${bad.length} broke an invariant, ${single.s.toFixed(1)} s`
  );
  let pairs = 0,
    pairBad = 0,
    firsts = 0;
  if (o.double) {
    const t1 = Date.now();
    for (const f of afterOutside(points)) {
      // The recovery after this first stop, recorded; then every point of it as the second stop, and a third process to finish.
      const rec = await once(sc, [f.at]);
      firsts++;
      if (rec.problems.length || rec.procs.length !== 2) {
        fail(`first stop ${ident(f.at)} (after ${f.action}): ${rec.problems.join(' ; ')}`);
        continue;
      }
      for (const s of rec.procs[1].seen) {
        const res = await once(sc, [f.at, s]);
        pairs++;
        if (res.procs[1]?.stoppedAt !== s.id) {
          fail(`second stop ${ident(s)} after ${ident(f.at)}: not reached`);
          pairBad++;
          continue;
        }
        if (res.problems.length) {
          fail(`${ident(f.at)} (after ${f.action}), then ${ident(s)} [recovery]: ${res.problems.join(' ; ')}`);
          pairBad++;
        } else if (res.map !== base.map) {
          fail(`${ident(f.at)}, then ${ident(s)}: the map after recovery differs from the run with no stop`);
          pairBad++;
        }
      }
    }
    console.log(
      `# double ${sc.name}: ${firsts} first stops after an outside action, ${pairs} (first, second) pairs, ${pairBad} broke an invariant, ${((Date.now() - t1) / 1000).toFixed(1)} s`
    );
  }
  return { single, pairs, bad };
}

for (const sc of SCENARIOS) {
  const always = sc.name.startsWith('a:');
  test(
    `C1-C3 crash sweep, ${sc.name}: every stop, then a new process; one commit per task, record = Git, base unmoved, nothing blocked by a stop`,
    { skip: always || ALL ? false : 'set CRASH_SWEEP=all (npm run test:crash)', timeout: 7_200_000 },
    async () => {
      const { bad } = await sweep(sc, { double: ALL });
      assert.deepEqual(bad, []);
    }
  );
}

// ================================================================== the deliver path (commit, push, pull request), and C4
// A one-task pull-request plan whose commit a hook refused; the hook is fixed. One `deliver` then commits, pushes and opens the pull
// request. Prepared once, copied for every run (to the same folder: the record holds absolute paths).
const HERE = dirname(fileURLToPath(import.meta.url)),
  CHILD = join(HERE, 'delivery-crash-child.ts');
const C4_RUN = join(scratch, 'c4', 'run'),
  C4_TEMPLATE = join(scratch, 'c4', 'template');
let c4Before: Refs | null = null;
async function c4Template() {
  if (c4Before) return;
  const x = labFixture(C4_RUN);
  try {
    hook(x, true);
    ensure(x, spec('one task', [task('T1')], { mode: 'pr', base: 'main' }));
    await drive(x, one);
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'commit_failed');
    assert.equal(x.d.task('T1').state, 'verified_done');
    hook(x, false);
  } finally {
    x.d.close();
  }
  c4Before = refs(x);
  cpSync(C4_RUN, C4_TEMPLATE, { recursive: true });
  rmSync(C4_RUN, { recursive: true, force: true });
}
const c4Lab = (): Lab => {
  const x: any = {
    root: C4_RUN,
    bare: join(C4_RUN, 'origin.git'),
    project: join(C4_RUN, 'project'),
    mgr: join(C4_RUN, 'manager'),
    state: join(C4_RUN, 'state.sqlite'),
    git: (...a: string[]) => sh(join(C4_RUN, 'project'), ...a),
    cleanup() {
      try {
        this.d.close();
      } catch {}
    }
  };
  return reopen(x);
};
const c4Fresh = (): Lab => {
  rmSync(C4_RUN, { recursive: true, force: true });
  cpSync(C4_TEMPLATE, C4_RUN, { recursive: true });
  return c4Lab();
};
const DELIVER: Scenario = {
  name: 'the deliver path (commit, push, pull request in one deliver)',
  blocked: ['commit_failed'],
  finalBlock: null,
  clean: true,
  fixture: c4Fresh,
  plans: [{ title: 'one task', mode: 'pr', complete: true, files: { T1: { 'a.js': 'one\n' } } }],
  async run(r) {
    await r.x.d.deliver();
  }
};

test(
  'the deliver path, simulated: every single stop, and every (first, second) stop after the commit, the push and the pull request',
  { timeout: 1_800_000 },
  async () => {
    await c4Template();
    const { bad } = await sweep(DELIVER, { double: true });
    assert.deepEqual(bad, []);
  }
);

/** How a run ended, as far as an owner could see it: commits, the record's delivery, the pull requests, the events, the lease. */
function signature(x: Lab) {
  const rec = x.d.deliveryRecord();
  return {
    commits: sh(x.project, 'log', '--format=%(trailers:key=Director-Task,valueonly)', 'refs/heads/main..HEAD')
      .split('\n')
      .filter(Boolean),
    record: Object.fromEntries(
      Object.entries<any>(rec.tasks).map(([k, v]) => [
        k,
        { head: v.commit === sh(x.project, 'rev-parse', 'HEAD'), adopted: !!v.adopted }
      ])
    ),
    pushed: ok(x.bare, 'rev-parse', `refs/heads/${rec.branch}`) === rec.head,
    pr: rec.pr?.url ?? null,
    prAdopted: !!rec.pr?.adopted,
    blocked: rec.blocked?.cause ?? null,
    events: x.d
      .all('event')
      .map((e: any) => e.type)
      .filter((t: string) => t.startsWith('delivery_')),
    prs: prs(x.root).map(p => `#${p.number} ${p.state} ${p.head}`),
    lease: (x.d as any).db.prepare('SELECT COUNT(*) AS n FROM lease').get().n
  };
}
const child = (at: Point | null) =>
  spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', CHILD, join(C4_RUN, 'state.sqlite'), at?.kind ?? '', at?.id ?? ''],
    { encoding: 'utf8', env: { ...process.env, LAB_GH_DIR: join(C4_RUN, 'gh') }, timeout: 120000 }
  );
const childPoints = (): Seen[] => {
  c4Fresh().d.close();
  const b = child(null);
  assert.equal(b.status, 0, b.stderr);
  return JSON.parse(b.stdout.trim().split('\n').at(-1)!);
};
/** Kill a child before `at`, read what it left, let a second child finish, check. */
function killAt(at: Point) {
  c4Fresh().d.close();
  const dead = child(at);
  if (dead.signal !== 'SIGKILL')
    return {
      problems: [`the child was not killed (status ${dead.status}, signal ${dead.signal}): ${dead.stderr.slice(-300)}`]
    };
  const wal = existsSync(join(C4_RUN, 'state.sqlite-wal')) && statSync(join(C4_RUN, 'state.sqlite-wal')).size > 0,
    farSide = prs(C4_RUN);
  const raw = new DatabaseSync(join(C4_RUN, 'state.sqlite'), { readOnly: true }),
    lease = raw.prepare('SELECT pid FROM lease').get() as any,
    left = JSON.parse(String((raw.prepare("SELECT value FROM records WHERE kind='delivery'").get() as any).value));
  raw.close();
  const x0 = c4Lab(),
    problems = neverRepeated(x0).map(m => `right after the kill: ${m}`);
  x0.d.close();
  if (!lease || lease.pid === process.pid) problems.push("the dead child's lease is not in the record");
  const next = child(null);
  if (next.status !== 0) return { problems: [...problems, `the second process failed: ${next.stderr.slice(-400)}`] };
  const x = c4Lab();
  problems.push(...invariants(DELIVER, x, c4Before!, []));
  const sig = signature(x);
  x.d.close();
  return { problems, sig, wal, left, farSide };
}

test(
  'C4: a child process really killed (SIGKILL) before every point of one deliver; a second one finishes; the same end as the simulation',
  { timeout: 1_800_000 },
  async () => {
    const t0 = Date.now();
    await c4Template();
    const points = childPoints();
    // The same deliver in this process reaches the same points.
    {
      const x = c4Fresh(),
        rec = record(x.d, null, () => {});
      await x.d.deliver();
      G.setGitTrace(null);
      x.d.close();
      assert.deepEqual(rec.seen.map(ident), points.map(ident), 'the child and this process name the same points');
    }
    const bad: string[] = [],
      diff: string[] = [],
      ends = new Map<string, number>();
    let wal = 0;
    for (const s of points) {
      const real = killAt(s);
      if (real.wal) wal++;
      if (real.problems.length) bad.push(`${ident(s)}, real death: ${real.problems.join(' ; ')}`);
      if (!real.sig) continue;
      const k = JSON.stringify({ ...real.sig, events: undefined });
      ends.set(k, (ends.get(k) ?? 0) + 1);
      // The simulation of the same point (once() leaves the C4 folder as the run ended it).
      const sim = await once(DELIVER, [s]);
      const y = c4Lab(),
        simSig = signature(y);
      y.d.close();
      if (sim.problems.length) bad.push(`${ident(s)}, simulated: ${sim.problems.join(' ; ')}`);
      if (JSON.stringify(real.sig) !== JSON.stringify(simSig))
        diff.push(`${ident(s)}: real ${JSON.stringify(real.sig)} / simulated ${JSON.stringify(simSig)}`);
    }
    console.log(
      `# C4: ${points.length} points (${points.filter(s => s.kind === 'git').length} git/gh, ${points.filter(s => s.kind === 'write').length} writes), each killed for real and simulated; ${bad.length} broke an invariant, ${diff.length} ended differently; a dead child left a non-empty WAL ${wal} times; ${((Date.now() - t0) / 1000).toFixed(1)} s`
    );
    for (const [e, n] of ends) console.log(`# C4 end seen ${n} times: ${e}`);
    for (const l of [...bad, ...diff]) console.log(`# C4 ${l}`);
    assert.deepEqual(bad, []);
    assert.deepEqual(diff, [], 'a real death and its simulation end the same');
  }
);

test(
  'C4, the named case: the pull request is really created on the far side, the child is killed before its URL is saved; the next one finds that pull request and opens none',
  { timeout: 300_000 },
  async () => {
    await c4Template();
    const points = childPoints(),
      i = points.findIndex(s => s.id === 'gh pr create #1'),
      at = points.slice(i + 1).find(s => s.kind === 'write')!;
    assert.ok(i >= 0 && at, 'the deliver creates a pull request and then records it');
    const r = killAt(at);
    assert.deepEqual(r.problems, []);
    assert.deepEqual(
      r.farSide!.map(p => p.number),
      [1],
      'the pull request existed on the far side when the child died'
    );
    assert.equal(r.left.pr, null, 'and its URL was not on record');
    assert.equal(r.sig!.pr, 'https://github.com/acme/demo/pull/1');
    assert.equal(r.sig!.prAdopted, true, 'the next process found it (gh pr view) and recorded it as found');
    assert.equal(r.sig!.prs.length, 1, 'still one pull request on the far side');
    console.log(
      `# C4 named case: killed at ${ident(at)} (after gh pr create #1); far side then: #1, record pr: none; end: ${JSON.stringify(r.sig)}`
    );
  }
);
