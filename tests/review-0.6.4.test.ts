// v0.6.5: two places where v0.6.4 fell short of the acceptance criteria of the fourth external review as written (the full text of
// that review reached the author after v0.6.4 was delivered). Each test fails on v0.6.4 (docs/evidence/review-fixes/review-0.6.4-red.log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, plan, promptContract } from './helpers.ts';
import { lab } from './cli-lab.ts';
import { Director } from '../src/director.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
  bin = join(root, 'bin', 'director');
const KID = 'thread:delegated-task:kid-1';
const last = (f: any) => {
  const s = f.adapter.sends.filter((s: any) => s.threadId !== 'manager').at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt) };
};
const ok = (c: any) => ({
  taskId: c.taskId,
  attemptId: c.attemptId,
  status: 'pass',
  sourceHash: c.sourceHash,
  criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
  findings: [] as any[]
});

test('1: a coordinator told to delegate that reports "no sub-agents" is looked at once further back before its word is taken', async () => {
  const run = async (deepShows: boolean) => {
    const f = fixture();
    f.d.approve(f.d.setPlan(plan(2)));
    f.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    let deep = 0,
      kidWorking = true;
    const result = { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: [] as string[] };
    f.adapter.observe = async (_t: string, runId: string, known: string[] = [], opts: any = {}) => {
      if (opts.deep) deep++;
      const ids = [...new Set([...known, ...(opts.deep && deepShows ? [KID] : [])])];
      if (ids.length && kidWorking)
        return { runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', subagents: ids } as any;
      return {
        runId,
        status: 'completed',
        hasLiveChildren: false,
        result,
        ...(ids.length ? { subagents: ids } : {}),
        ...(opts.deep ? { history: 'complete' } : {})
      } as any;
    }; // v0.7.0: what the deeper read established
    return {
      f,
      a,
      deeps: () => deep,
      finish: () => {
        kidWorking = false;
      }
    };
  };
  // The thread, read further back, names a sub-agent that is still working: the report waits, and T2 is not sent.
  let r = await run(true);
  try {
    for (let i = 0; i < 3; i++) await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.deeps(), 1, 'one deeper read, not one every cycle');
    assert.deepEqual(r.f.d.get('attempt', r.a.id).kids, [KID]);
    assert.equal(r.f.d.task('T1').state, 'running');
    assert.equal(r.f.d.all('evidence').length, 0);
    await assert.rejects(r.f.d.dispatch('T2', null, r.f.adapter));
    r.finish();
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.f.d.task('T1').state, 'reported_done');
  } finally {
    r.f.cleanup();
  }
  // Nothing further back either: "none" is taken at its word. It is a statement, not a missing answer, so the owner is not asked.
  r = await run(false);
  try {
    let clock = Date.now();
    r.f.d.now = () => clock;
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.equal(r.deeps(), 1);
    assert.equal(r.f.d.task('T1').state, 'reported_done');
    clock += r.f.d.stallMs + 1;
    await r.f.d.tick(r.f.adapter, { collect: true, notify: 'none' });
    assert.notEqual(r.f.d.task('T1').reason, 'subagents_unknown');
  } finally {
    r.f.cleanup();
  }
});

test('2: tasks added to a finished plan whose own team an earlier version wrote over: the owner is told before approving, and the record says so', async () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    mkdirSync(join(l.mgr, 'plans'), { recursive: true });
    const file = join(l.mgr, 'plans', 'p.json'),
      add = join(l.mgr, 'plans', 'add.json'),
      state = join(l.mgr, 'instance', 'state.sqlite');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'plan A',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    writeFileSync(add, JSON.stringify({ tasks: [{ id: 'T2', goal: 'one more', criteria: ['c'], checks: [] }] }));
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    // Plan A is finished (here: its one task is marked verified in the record), and the record is as v0.6.3 left it after the owner chose
    // for plan B: one team record, marked "for no plan yet".
    let d = new Director(state);
    try {
      for (const t of d.currentTasks()) d.put('task', `${t.planHash}:${t.id}`, { ...t, state: 'verified_done' });
      d.put('team', 'main', { subagents: { text: 'helpers of plan B' }, tasks: {}, chosenFor: null });
    } finally {
      d.close();
    }
    const a = l.director('amend', '--file', add);
    assert.equal(a.status, 0, a.stderr);
    assert.match(a.stderr, /NOTE: who worked on this plan is no longer on record/);
    assert.match(a.stderr, /T2 will be sent with no sub-agents unless the owner says who works on it/);
    const ap = l.director('approve', '--hash', a.stdout.trim(), '--owner-said', 'ضيفها');
    assert.equal(ap.status, 0, ap.stderr);
    assert.match(ap.stderr, /NOTE: who worked on this plan is no longer on record/);
    d = new Director(state, { readOnly: true });
    try {
      const e = d.all('event').filter((e: any) => e.type === 'team_not_recoverable');
      assert.equal(e.length, 1);
      assert.deepEqual(e[0].added, ['T2']);
      assert.equal(d.teamLost(), false, 'said once: the two teams are now written apart');
    } finally {
      d.close();
    }
    // A record where nothing was lost says nothing.
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(plan(1)));
      f.d.setTeam({ subagents: { text: 'helpers of plan A' } }, 'للخطة أ');
      assert.equal(f.d.teamLost(), false);
      await f.d.dispatch('T1', null, f.adapter);
      let at = f.d.all('attempt').at(-1);
      f.adapter.finish(at, { taskId: 'T1', attemptId: at.id, status: 'reported_done', subagents: [] });
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
      await f.d.dispatchReview('T1', 'review', f.adapter);
      at = f.d.all('attempt').at(-1);
      f.adapter.finish(at, ok(last(f).contract));
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
      assert.equal(f.d.task('T1').state, 'verified_done');
      f.d.setTeam({ subagents: { text: 'helpers of plan B' } }, 'للخطة ب');
      assert.equal(f.d.teamLost(), false);
    } finally {
      f.cleanup();
    }
  } finally {
    l.cleanup();
  }
});

test('texts: the manager is told what the note about a lost team means, and that an empty list is checked once', () => {
  const docs = readFileSync(join(root, 'templates', 'manager', 'tool-docs.md'), 'utf8');
  // v0.7.0: an empty list and no list are judged alike by one gate; that paragraph was replaced (tests/review-0.6.5.test.ts, texts).
  assert.match(docs, /a report's `\[\]` and a report with no list are judged alike/);
  assert.match(docs, /NOTE: who worked on this plan is no longer on record/);
});
