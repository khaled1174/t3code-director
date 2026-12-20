// v0.6.0, phase 3 of docs/PLAN-setup.md, the two items that need no decision and no live machine: 9 (tasks added to an approved plan,
// with the owner's approval, without touching what is approved) and 8 (which protections bind Claude sessions only, and whom
// on the team they do not bind).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describeAmendment, describePlan, isClaude } from '../src/director.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const last = (f: any) => {
  const s = f.adapter.sends.at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt) };
};
const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const pass = async (f: any) => {
  await f.d.dispatchReview(f.d.all('attempt').at(-1).taskId, 'review', f.adapter);
  const a = f.d.all('attempt').at(-1),
    c = last(f).contract;
  f.adapter.finish(a, {
    taskId: c.taskId,
    attemptId: c.attemptId,
    status: 'pass',
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
    findings: []
  });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const round = async (f: any, id: string) => {
  await f.d.dispatch(id, null, f.adapter);
  await done(f);
  await pass(f);
};
const extra = (id: string, dep?: string) => ({
  id,
  goal: 'more work: ' + id,
  ...(dep ? { dependsOn: [dep] } : {}),
  criteria: ['AC1'],
  checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
});

test("item 9: tasks are added to an approved plan only with the owner's approval, and what was approved and verified stays as it was", async () => {
  const f = fixture();
  try {
    assert.throws(() => f.d.prepareAmendment({ tasks: [extra('T3')] }), /no approved plan to add to/);
    const base = f.d.setPlan(plan(2));
    assert.throws(
      () => f.d.prepareAmendment({ tasks: [extra('T3')] }),
      /no approved plan to add to/,
      'a plan the owner has not approved is replaced, not amended'
    );
    f.d.approve(base);
    await round(f, 'T1');
    const t1 = f.d.task('T1'),
      spent = f.d.runs()!;
    assert.deepEqual(spent, { max: 10, used: 2, left: 8, needed: 2, short: false });
    // What an amendment may not be.
    for (const [bad, why] of [
      [null, /lists the tasks to add/],
      [[], /lists the tasks to add/],
      [{ tasks: [] }, /lists the tasks to add/],
      [{ tasks: [extra('T3')], maxRuns: 99 }, /only adds tasks; it cannot set maxRuns/],
      [{ tasks: [extra('T3')], protectedPaths: ['x'] }, /cannot set protectedPaths/],
      [{ tasks: [extra('T3')], title: 'new title' }, /cannot set title/],
      [{ tasks: [{ ...extra('T1'), goal: 'a different T1' }] }, /T1 is already in the plan/],
      [{ tasks: [extra('T3', 'T9')] }, /unknown dependency/],
      [{ tasks: [{ ...extra('T3'), criteria: [] }] }, /invalid criteria/],
      [{ tasks: [extra('T3'), extra('T3')] }, /duplicate task/]
    ] as any[])
      assert.throws(() => f.d.prepareAmendment(bad), why, JSON.stringify(bad)?.slice(0, 60));
    assert.equal(f.d.amendment(), null);
    assert.equal(f.d.get('plan').hash, base);
    // Prepared: nothing has changed yet.
    const h = f.d.prepareAmendment({ tasks: [extra('T3', 'T2'), extra('T4', 'T3')] });
    assert.notEqual(h, base);
    assert.equal(f.d.get('plan').hash, base);
    assert.equal(f.d.currentTasks().length, 2);
    assert.equal(f.d.get('control').approved, base);
    const am = f.d.amendment()!;
    assert.deepEqual(am.added, ['T3', 'T4']);
    assert.equal(am.base, base);
    assert.equal(am.spec.amends, base);
    assert.equal(am.spec.maxRuns, 10 + 12, 'the run limit grows by the worst case of what is added');
    assert.deepEqual(
      am.spec.tasks.slice(0, 2),
      f.d.get('plan').spec.tasks,
      'the approved tasks are carried byte for byte'
    );
    const shown = describeAmendment(am, f.d.get('plan').spec);
    assert.match(shown, /Adds 2 task\(s\): T3, T4\. Every task already in the plan stays exactly as approved/);
    assert.match(shown, new RegExp(`Hash: ${h} \\(amends ${base}\\)`));
    assert.match(shown, /maxRuns 10 -> 22/);
    assert.match(shown, /- T3 \(after T2\): more work: T3/);
    assert.match(shown, /    runs \[AC1\]/);
    assert.doesNotMatch(shown, /- T1|- T2/, 'only what is added is shown');
    // A second preparation replaces the first; an old hash approves nothing.
    const h2 = f.d.prepareAmendment({ tasks: [extra('T3', 'T2')] });
    assert.notEqual(h2, h);
    assert.throws(() => f.d.approve(h), /plan hash mismatch/);
    const h3 = f.d.prepareAmendment({ tasks: [extra('T3', 'T2'), extra('T4', 'T3')] });
    assert.equal(h3, h, 'the same additions to the same plan are the same hash');
    // Not while a run is in flight.
    await f.d.dispatch('T2', null, f.adapter);
    assert.throws(
      () => f.d.approve(h, { via: 'chat', said: 'ضيف المهمتين' }),
      /work is in flight; additions are applied between runs/
    );
    assert.equal(f.d.get('plan').hash, base);
    await done(f);
    // Applied, with the owner's words.
    f.d.approve(h, { via: 'chat', said: 'ضيف المهمتين' });
    assert.equal(f.d.get('plan').hash, h);
    assert.equal(f.d.get('control').approved, h);
    assert.equal(f.d.get('control').paused, false);
    assert.equal(f.d.amendment(), null);
    assert.deepEqual(
      f.d.currentTasks().map((t: any) => `${t.id}:${t.state}`),
      ['T1:verified_done', 'T2:reported_done', 'T3:ready', 'T4:ready']
    );
    const kept = f.d.task('T1');
    assert.deepEqual({ ...kept, planHash: null }, { ...t1, planHash: null }, 'a verified task keeps everything it had');
    assert.equal(kept.planHash, h);
    assert.equal(f.d.task('T3').addedBy, h);
    const ev = f.d.all('event').filter((e: any) => e.type === 'plan_amended');
    assert.equal(ev.length, 1);
    assert.deepEqual([ev[0].from, ev[0].to, ev[0].added, ev[0].ownerSaid], [base, h, ['T3', 'T4'], 'ضيف المهمتين']);
    assert.ok(f.d.all('event').some((e: any) => e.type === 'plan_approved' && e.hash === h && e.amends === base));
    assert.deepEqual(f.d.get('plan-history', base).tasks.length, 2, 'the plan as first approved is still on record');
    assert.equal(f.d.get('plan-history', h).tasks.length, 4, 'and so is the plan as amended');
    // The runs already spent still count, against the larger limit.
    assert.deepEqual(f.d.runs(), { max: 22, used: 3, left: 19, needed: 5, short: false });
    assert.ok(f.d.all('attempt').every((a: any) => a.planHash === h && a.amendedFrom[0] === base));
    // The plan carries on from where it was: T2's evidence is still good, then the added tasks run in order.
    await pass(f);
    assert.equal(f.d.task('T2').state, 'verified_done');
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'plan_complete').length, 0);
    await assert.rejects(f.d.dispatch('T4', null, f.adapter), /dependency not verified/);
    await round(f, 'T3');
    await round(f, 'T4');
    assert.ok(f.d.currentTasks().every((t: any) => t.state === 'verified_done'));
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'plan_complete').length, 1);
    // A finished plan can still be added to, and an amended plan can be amended again; each step names the one before.
    const h4 = f.d.prepareAmendment({ tasks: [extra('T5')] });
    f.d.approve(h4, { via: 'chat', said: 'وحدة زيادة' });
    assert.equal(f.d.get('plan').spec.amends, h);
    assert.equal(f.d.get('plan').spec.maxRuns, 28);
    assert.equal(f.d.task('T5').state, 'ready');
    await round(f, 'T5');
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'plan_complete').length, 2);
    assert.throws(
      () => f.d.setPlan({ ...plan(1), title: 'forged', amends: base } as any),
      /does not name what it amends/
    );
  } finally {
    f.cleanup();
  }
});

test('item 9: additions prepared for a plan that was then closed or replaced approve nothing', async () => {
  const f = fixture();
  try {
    const base = f.d.setPlan(plan(1));
    f.d.approve(base);
    const h = f.d.prepareAmendment({ tasks: [extra('T2')] });
    // A paused plan stays paused: adding tasks is not a resume.
    f.d.pause();
    f.d.approve(h, { via: 'chat', said: 'ضيفها' });
    assert.equal(f.d.get('control').paused, true);
    assert.equal(f.d.get('control').approved, h);
    assert.equal(f.d.task('T2').state, 'ready');
    f.d.resume();
    const h2 = f.d.prepareAmendment({ tasks: [extra('T3')] });
    f.d.abandon('the owner changed their mind');
    assert.throws(
      () => f.d.approve(h2, { via: 'chat', said: 'ضيفها' }),
      /plan changed since these additions were prepared/
    );
    f.d.setPlan({ ...plan(1), title: 'a new plan' });
    assert.equal(f.d.amendment(), null, 'a new plan forgets additions prepared for the old one');
    assert.throws(() => f.d.approve(h2), /plan hash mismatch/);
  } finally {
    f.cleanup();
  }
});

test('item 9: adding tasks does not release a task that stopped at the run limit, and the owner is told before approving', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...plan(2), maxRuns: 1 } as any));
    f.d.spend('spend it');
    await f.d.dispatch('T1', null, f.adapter);
    await done(f); // v0.13.1 (B3): the owner's choice first
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter), /run limit exhausted/);
    assert.equal(f.d.task('T1').reason, 'run_limit');
    const h = f.d.prepareAmendment({ tasks: [extra('T3')] }),
      stuck = f.d
        .currentTasks()
        .filter((t: any) => t.reason === 'run_limit')
        .map((t: any) => t.id);
    assert.doesNotMatch(describeAmendment(f.d.amendment()!, f.d.get('plan').spec), /NOTE:/);
    assert.match(
      describeAmendment(f.d.amendment()!, f.d.get('plan').spec, stuck),
      /NOTE: T1 stopped at the run limit and adding tasks does not release it: the exit is still abandon, then a new plan/
    );
    f.d.approve(h, { via: 'chat', said: 'ضيفها' });
    assert.equal(f.d.runs()!.left, 6);
    assert.deepEqual(
      [f.d.task('T1').state, f.d.task('T1').reason],
      ['awaiting_owner', 'run_limit'],
      'the stop the owner already had is still there'
    );
    assert.throws(() => f.d.retry('T1'), /cannot retry/);
    await f.d.dispatch('T3', null, f.adapter);
    assert.equal(f.d.task('T3').state, 'running', 'the added task has the runs that came with it');
  } finally {
    f.cleanup();
  }
});

test('item 9, command line: amend prints what is added and a hash, the report shows it waiting, and approve applies it', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      more = join(l.mgr, 'plans', 'more.json'),
      task = (id: string, dep?: string) => ({
        id,
        goal: 'goal of ' + id,
        ...(dep ? { dependsOn: [dep] } : {}),
        criteria: ['c'],
        checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }]
      });
    writeFileSync(more, JSON.stringify({ tasks: [task('T2', 'T1')] }));
    let r = l.director('amend', '--file', more);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no approved plan to add to/);
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T1')]
      })
    );
    const base = l.director('plan', '--file', file).stdout.trim();
    assert.equal(l.director('approve', '--hash', base, '--owner-said', 'موافق').status, 0);
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    for (const c of [
      ['dispatch', '--task', 'T1', '--direction-file', dir],
      ['collect', '--task', 'T1'],
      ['verify', '--task', 'T1'],
      ['collect', '--task', 'T1']
    ])
      assert.equal(l.director(...c).status, 0);
    r = l.director('amend', '--file', more);
    assert.equal(r.status, 0, r.stderr);
    const h = r.stdout.trim();
    assert.match(h, /^[0-9a-f]{64}$/);
    assert.match(r.stderr, /Amendment to the approved plan: one/);
    assert.match(r.stderr, /Adds 1 task\(s\): T2/);
    assert.match(r.stderr, /- T2 \(after T1\): goal of T2/);
    assert.match(r.stderr, /maxRuns 6 -> 12/);
    let out = l.director('report').stdout;
    assert.match(out, new RegExp(`إضافة مهام تنتظر موافقة المالك: T2 ← approve --hash ${h}`));
    assert.doesNotMatch(out, /T2: ready/);
    r = l.director('approve', '--hash', h);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /approval is the owner's/);
    r = l.director('approve', '--hash', h, '--owner-said', 'ضيف T2');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Additions approved: T2 are in the plan/);
    assert.match(r.stderr, /Adds 1 task\(s\): T2/);
    out = l.director('report').stdout;
    assert.match(out, /T1: verified_done/);
    assert.match(out, /T2: ready/);
    assert.match(out, /التشغيلات: 2 من 12/);
    assert.doesNotMatch(out, /تنتظر موافقة المالك/);
    for (const c of [
      ['dispatch', '--task', 'T2', '--direction-file', dir],
      ['collect', '--task', 'T2'],
      ['verify', '--task', 'T2'],
      ['collect', '--task', 'T2']
    ])
      assert.equal(l.director(...c).status, 0);
    assert.match(l.director('report').stdout, /تقدم الخطة المثبت: 2\/2/);
    writeFileSync(more, JSON.stringify({ tasks: [task('T3')], maxRepairs: 9 }));
    r = l.director('amend', '--file', more);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /cannot set maxRepairs/);
    assert.match(l.director('help').stdout, /amend --file tasks\.json/);
    assert.match(l.director('help').stdout, /v0\.13\.10/);
  } finally {
    l.cleanup();
  }
  // A plan stopped at its run limit: the summary the owner sees says the additions do not release it.
  const m = lab();
  try {
    assert.equal(m.run(bin, 'new', '--dir', m.mgr).status, 0);
    assert.equal(
      m.director('adopt', '--project', m.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(m.mgr, 'plans', 'p.json'),
      more = join(m.mgr, 'plans', 'more.json'),
      dir = join(m.mgr, 'd.md'),
      task = (id: string) => ({
        id,
        goal: 'goal of ' + id,
        criteria: ['c'],
        checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }]
      });
    writeFileSync(
      file,
      JSON.stringify({
        title: 'tight',
        maxRuns: 1,
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T1')]
      })
    );
    writeFileSync(dir, DIRECTION.first());
    assert.equal(
      m.director('approve', '--hash', m.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    // v0.13.1 (B3): one run for two needed: the owner's choice to spend it comes first.
    assert.equal(m.director('spend', '--owner-said', 'اصرفه').status, 0);
    for (const c of [
      ['dispatch', '--task', 'T1', '--direction-file', dir],
      ['collect', '--task', 'T1']
    ])
      assert.equal(m.director(...c).status, 0);
    let r = m.director('verify', '--task', 'T1');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /run limit exhausted/);
    writeFileSync(more, JSON.stringify({ tasks: [task('T2')] }));
    r = m.director('amend', '--file', more);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /NOTE: T1 stopped at the run limit and adding tasks does not release it/);
    r = m.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'ضيف T2');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /NOTE: T1 stopped at the run limit/);
  } finally {
    m.cleanup();
  }
});

test('item 8: a protection marked claude-only names the team members it does not bind, and says nothing when everyone is bound', async () => {
  assert.ok(isClaude('claude-sonnet-5-5'));
  assert.ok(isClaude({ providerInstanceId: 'claudeAgent', model: 'x' }));
  assert.ok(!isClaude('gpt-6.2-sol'));
  assert.ok(!isClaude(undefined, null, { driverKind: 'codex' }));
  const f = fixture();
  try {
    const guarded: any = {
      ...plan(2),
      readiness: {
        summary: 'secrets are protected two ways',
        items: [
          {
            need: 'secret protection (deny rule)',
            saw: '.env exists',
            task: 'T1',
            binds: 'Claude sessions only',
            scope: 'claude-only'
          },
          {
            need: 'secret protection (instruction line)',
            saw: '.env exists',
            task: 'T1',
            binds: 'any agent, followed not enforced',
            scope: 'any-agent'
          }
        ]
      }
    };
    assert.throws(
      () =>
        f.d.setPlan({ ...guarded, readiness: { summary: 's', items: [{ need: 'n', saw: 's', scope: 'everyone' }] } }),
      /scope is "any-agent".*or "claude-only"/
    );
    f.d.approve(f.d.setPlan(guarded));
    assert.match(describePlan(f.d.get('plan').spec, 'h'), /binds: Claude sessions only \| scope: claude-only/);
    // The fixture's sessions are named approved-model and approved-review: their names do not say Claude, so they are listed.
    let gap = f.d.notCovered();
    assert.equal(gap.length, 1, 'only the claude-only protection is asked about');
    assert.equal(gap[0].need, 'secret protection (deny rule)');
    assert.equal(gap[0].task, 'T1');
    assert.deepEqual(gap[0].notBound, [
      'coordinator session worker (approved-model)',
      'reviewer session review (approved-review)'
    ]);
    // Claude sessions are bound; a Codex reviewer and Codex sub-agents are not; a retired session is not asked about.
    f.d.put('session', 'worker', { ...f.d.get('session', 'worker'), model: 'claude-sonnet-5-5' });
    f.d.put('session', 'review', { ...f.d.get('session', 'review'), model: 'gpt-6.2-sol' });
    f.d.setTeam(
      {
        subagents: { text: 'Codex gpt-6.2-sol at high effort', target: { driverKind: 'codex', model: 'gpt-6.2-sol' } }
      },
      'الوكلاء كوديكس'
    );
    f.d.setTeam(
      {
        task: 'T2',
        subagents: {
          text: 'Claude Opus 5.5 at max effort',
          target: { providerInstanceId: 'claudeAgent', model: 'claude-opus-5-5' }
        }
      },
      'T2 على أوبس'
    );
    gap = f.d.notCovered();
    assert.deepEqual(gap[0].notBound, [
      'reviewer session review (gpt-6.2-sol)',
      'sub-agents: Codex gpt-6.2-sol at high effort'
    ]);
    // A session that was replaced no longer works here, so it is not asked about.
    f.d.put('session', 'old-review', {
      ...f.d.get('session', 'review'),
      threadId: 'old-review',
      model: 'gpt-6.2-sol',
      active: false
    });
    assert.ok(!f.d.notCovered()[0].notBound.some((x: string) => x.includes('old-review')));
    f.d.put('session', 'review', { ...f.d.get('session', 'review'), model: 'claude-opus-5-5' });
    f.d.setTeam({ subagents: null }, 'بدون سب إيجنت');
    assert.deepEqual(f.d.notCovered(), [], 'everyone who works is a Claude session');
    f.d.setTeam({ task: 'T1', subagents: { text: 'Grok 4.7 at high' } }, 'T1 على قروك');
    assert.deepEqual(f.d.notCovered()[0].notBound, ['sub-agents of T1: Grok 4.7 at high']);
  } finally {
    f.cleanup();
  }
  // A plan with no claude-only protection has nothing to say, whoever works.
  const g = fixture();
  try {
    g.d.approve(
      g.d.setPlan({
        ...plan(1),
        readiness: {
          summary: 'an instruction line only',
          items: [{ need: 'rules', saw: 'none written', scope: 'any-agent' }]
        }
      } as any)
    );
    assert.deepEqual(g.d.notCovered(), []);
    const h = fixture();
    try {
      h.d.approve(h.d.setPlan(plan(1)));
      assert.deepEqual(h.d.notCovered(), []);
    } finally {
      h.cleanup();
    }
  } finally {
    g.cleanup();
  }
});

test('item 8, command line: team and report say which protections do not bind the team as it now is', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'guarded',
        readiness: {
          summary: 'a deny list for secrets',
          items: [
            {
              need: 'secret protection',
              saw: '.env exists',
              task: 'S1',
              binds: 'Claude sessions only',
              scope: 'claude-only'
            }
          ]
        },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'S1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    let r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /scope: claude-only/);
    assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'موافق').status, 0);
    // The lab's coordinator W is Claude and its reviewer R is gpt-6.2-sol.
    let t = JSON.parse(l.director('team').stdout);
    assert.equal(t.notCovered.length, 1);
    assert.deepEqual(t.notCovered[0].notBound, ['reviewer session R (gpt-6.2-sol)']);
    assert.match(t.tellTheOwner, /enforced for Claude sessions only/);
    assert.match(
      l.director('report').stdout,
      /حماية لا تلزم كل الفريق: secret protection \(S1\) تلزم جلسات Claude فقط؛ لا تلزم: reviewer session R \(gpt-6\.2-sol\)/
    );
    t = JSON.parse(
      l.director(
        'team',
        '--subagents',
        'Codex gpt-6.2-sol at high effort',
        '--target',
        '{"driverKind":"codex","model":"gpt-6.2-sol"}',
        '--owner-said',
        'الوكلاء كوديكس'
      ).stdout
    );
    assert.deepEqual(t.notCovered[0].notBound, [
      'reviewer session R (gpt-6.2-sol)',
      'sub-agents: Codex gpt-6.2-sol at high effort'
    ]);
  } finally {
    l.cleanup();
  }
});

test('v0.6.0 in the words the manager reads', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
    text = (p: string) => readFileSync(join(root, p), 'utf8');
  const agents = text('templates/manager/AGENTS.md'),
    setup = text('skills/director-setup/SKILL.md'),
    planSkill = text('skills/director-plan/SKILL.md');
  const start = text('templates/manager/guides/start.md'),
    team = text('templates/manager/guides/team.md'); // v0.13.0: the method's new homes
  assert.match(start, /\*\*Adding tasks is different:\*\*/);
  assert.match(start, /`\.\/director amend --file <file>`/);
  assert.match(agents, /You never amend on your own judgement/);
  assert.match(start, /it is applied between runs, never while one is in flight/);
  assert.doesNotMatch(setup, /this release has no way to add a task to an approved plan/);
  assert.match(setup, /what an amendment cannot do is change a task that is already approved or add protected paths/);
  assert.match(planSkill, /added with `director amend --file`/);
  assert.match(team, /print `notCovered`/);
  assert.match(setup, /`"claude-only"` when it is enforced by Claude Code settings/);
});
