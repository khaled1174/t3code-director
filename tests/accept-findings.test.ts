// v0.5.0, item 20: the owner may take a task as it is when the only thing against it is a reviewer's blocking finding.
// Two real cases asked for it: csvstat T3 (a README sentence about boundary values, 3 December 2026) and news-radar T5
// (`GET /??useful=1`, the same day). In both the machine checks passed, the manager advised accepting, and the engine had no way.
// Accepted is not verified: the task says `accepted`, keeps the finding and the owner's words, and its dependents may start.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { SETTLED, CLOSED } from '../src/director.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const FINDING = 'The query parser treats unknown parameter names `?useful` and `?keyword` as the recognized filters';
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
            claim: FINDING,
            evidence: 'GET /??useful=1 reduced four stories to three; src/server.js:107'
          }
        ]
  });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const round = async (f: any, id: string, ok: boolean) => {
  await f.d.dispatch(id, null, f.adapter);
  await done(f);
  await review(f, ok);
};
/** A plan whose check passes only while `ok-<task>` exists in the project, so a test can make the machine checks fail. */
const checked = (n: number) => {
  const p: any = plan(n);
  for (const t of p.tasks)
    t.checks = [
      { id: 'AC1', argv: [process.execPath, '-e', `process.exit(require("fs").existsSync("ok-${t.id}")?0:1)`] }
    ];
  return p;
};

test('news-radar T5 as it should have gone: the owner accepts the finding, the task is "accepted" and T6 starts', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(2)));
    await round(f, 'T1', false);
    const before = f.d.task('T1');
    assert.equal(before.state, 'needs_fix');
    assert.equal(before.lastFail.by, 'review');
    assert.equal(before.lastFail.sound, true);
    assert.equal(f.d.unacceptable(before), null);
    assert.equal(f.d.brief('T1').ownerMayAccept, true);
    await assert.rejects(f.d.dispatch('T2', null, f.adapter), /dependency not verified/);
    assert.throws(() => f.d.accept('T1', ''), /reason/);
    assert.throws(() => f.d.accept('T1', '   '), /reason/);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    const said = 'أقبلها كما هي، الملاحظة ما لها أثر على صفحة محلية لمستخدم واحد';
    assert.equal(f.d.accept('T1', said), 'findings');
    const t = f.d.task('T1');
    assert.equal(t.state, 'accepted');
    assert.notEqual(t.state, 'verified_done');
    assert.equal(t.reason, null);
    assert.equal(t.acceptance.reason, said);
    assert.match(t.acceptance.findings, /\?useful/);
    assert.equal(t.acceptance.was, 'needs_fix');
    assert.equal(t.acceptance.reviewAttemptId, t.reviewId);
    assert.equal(t.acceptance.sourceHash, t.sourceHash);
    assert.equal(t.verification.kind, 'owner-accepted');
    assert.equal(t.verification.machineChecks, 1);
    assert.equal(t.verification.reviewer, 'review');
    const ev = f.d.all('event').filter((e: any) => e.type === 'owner_accepted_findings');
    assert.equal(ev.length, 1);
    assert.equal(ev[0].reason, said);
    assert.equal(ev[0].taskId, 'T1');
    assert.equal(f.d.brief('T1').acceptance.reason, said);
    assert.equal(f.d.brief('T1').ownerMayAccept, false);
    // Nothing more runs for it, and it cannot be accepted twice or repaired behind the owner's back.
    assert.throws(() => f.d.accept('T1', 'again'), /nothing to accept/);
    await assert.rejects(f.d.dispatch('T1', null, f.adapter));
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter));
    assert.equal(f.d.all('attempt').length, 2);
    assert.equal(f.d.runs()!.needed, 2, 'only T2 is left');
    // What depended on it starts, and the plan completes with one task verified and one accepted.
    assert.match(
      f.d.nextStep('T1'),
      /T1 is accepted by the owner with the reviewer's finding on record\. .*dispatch --task T2/
    );
    await round(f, 'T2', true);
    assert.equal(f.d.task('T2').state, 'verified_done');
    assert.deepEqual(
      f.d.currentTasks().map((x: any) => x.state),
      ['accepted', 'verified_done']
    );
    assert.ok(f.d.currentTasks().every((x: any) => SETTLED.includes(x.state) && CLOSED.includes(x.state)));
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'plan_complete').length, 1);
    assert.match(f.d.nextStep('T2'), /the plan is complete/);
    assert.throws(() => f.d.abandon('nothing left'), /nothing to abandon/);
    f.d.setPlan({ ...plan(1), title: 'the next plan' }); // a finished plan with an accepted task does not block the next one
  } finally {
    f.cleanup();
  }
});

test("acceptance covers a reviewer's finding and nothing else: failed checks, an unreviewed task, a changed project and a run in flight are refused", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(checked(2)));
    for (const state of ['ready']) assert.equal(f.d.task('T1').state, state);
    assert.throws(() => f.d.accept('T1', 'take it'), /nothing to accept/);
    await f.d.dispatch('T1', null, f.adapter);
    assert.throws(() => f.d.accept('T1', 'take it'), /nothing to accept/);
    // The machine checks fail: this is never the owner's to wave through.
    await done(f);
    let t = f.d.task('T1');
    assert.equal(t.state, 'needs_fix');
    assert.equal(t.lastFail.by, 'checks');
    assert.throws(() => f.d.accept('T1', 'take it'), /machine checks failed.*a wrong check is changed in a new plan/);
    assert.equal(f.d.brief('T1').ownerMayAccept, false);
    assert.match(f.d.unacceptable(t)!, /machine checks failed/);
    // Repaired: the checks pass, the reviewer fails it. Now there is something to accept.
    writeFileSync(join(f.project, 'ok-T1'), '1');
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    t = f.d.task('T1');
    assert.equal(t.state, 'reported_done');
    assert.equal(t.lastFail, null, 'a new report clears the earlier failure');
    assert.throws(() => f.d.accept('T1', 'take it'), /nothing to accept/);
    await review(f, false);
    t = f.d.task('T1');
    assert.equal(t.lastFail.by, 'review');
    assert.equal(f.d.unacceptable(t), null);
    // The project changes after the review: what would be accepted is no longer what was reviewed.
    writeFileSync(join(f.project, 'late-edit.txt'), 'x');
    assert.throws(() => f.d.accept('T1', 'take it'), /project changed since the review/);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    assert.equal(
      f.d.unacceptable(f.d.task('T1'), { source: false }),
      null,
      'the cheap form used by the report does not hash the project'
    );
    unlinkSync(join(f.project, 'late-edit.txt'));
    // A repair is in flight: the state is no longer a failed review.
    await f.d.dispatch('T1', null, f.adapter);
    assert.throws(() => f.d.accept('T1', 'take it'), /nothing to accept/);
    await done(f);
    await review(f, false);
    assert.equal(f.d.task('T1').repairs, 3);
    assert.equal(f.d.task('T1').reason, 'repair_limit');
    // At the repair limit the same rule holds, and now it is the owner's stop.
    assert.equal(f.d.accept('T1', 'خلاص أقبلها'), 'findings');
    assert.equal(f.d.task('T1').state, 'accepted');
    assert.equal(f.d.task('T1').acceptance.was, 'repair_limit');
    await assert.rejects(
      f.d.dispatch('T2', null, f.adapter).then(() => {
        throw new Error('sent');
      }),
      /sent/,
      'T2 can start after the acceptance'
    );
  } finally {
    f.cleanup();
  }
});

test('the repair limit reached on failing checks cannot be accepted, and a record from before 0.5.0 has nothing to accept', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(checked(1)));
    for (let i = 0; i < 3; i++) {
      await f.d.dispatch('T1', null, f.adapter);
      await done(f);
    }
    let t = f.d.task('T1');
    assert.equal(t.reason, 'repair_limit');
    assert.equal(t.lastFail.by, 'checks');
    assert.throws(() => f.d.accept('T1', 'take it'), /machine checks failed/);
    assert.equal(f.d.task('T1').state, 'awaiting_owner');
    f.d.abandon('the check is wrong; new plan');
    assert.equal(f.d.task('T1').state, 'abandoned');
  } finally {
    f.cleanup();
  }
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    await round(g, 'T1', false);
    const old = { ...g.d.task('T1') };
    delete old.lastFail;
    g.d.saveTask(old); // as v0.4.4 left a failed review
    assert.throws(() => g.d.accept('T1', 'take it'), /no failed review of checked work is on record/);
    assert.equal(g.d.brief('T1').ownerMayAccept, false);
    // A reviewer whose verdict was about work the checks had not passed is not a basis either.
    g.d.saveTask({
      ...g.d.task('T1'),
      lastFail: {
        by: 'review',
        reviewAttemptId: old.reviewId,
        evidenceId: 'missing',
        sourceHash: old.sourceHash,
        sound: true
      }
    });
    assert.throws(() => g.d.accept('T1', 'take it'), /no failed review of checked work/);
    const real = g.d.all('evidence').at(-1);
    assert.equal(real.passed, true);
    g.d.saveTask({
      ...g.d.task('T1'),
      lastFail: {
        by: 'review',
        reviewAttemptId: old.reviewId,
        evidenceId: real.id,
        sourceHash: old.sourceHash,
        sound: false
      }
    });
    assert.throws(() => g.d.accept('T1', 'take it'), /no failed review of checked work/);
    // With the record as the engine wrote it, the same task is acceptable: the refusals above were about the record, not the task.
    g.d.saveTask({
      ...g.d.task('T1'),
      lastFail: {
        by: 'review',
        reviewAttemptId: old.reviewId,
        evidenceId: real.id,
        sourceHash: old.sourceHash,
        sound: true
      }
    });
    assert.equal(g.d.accept('T1', 'take it'), 'findings');
  } finally {
    g.cleanup();
  }
});

test('one writer at a time: a task that needs a repair holds the others back until it is repaired or accepted, and accepted never reads as verified', async () => {
  const f = fixture();
  try {
    const p: any = plan(3);
    p.tasks[1].dependsOn = [];
    p.tasks[2].dependsOn = ['T1', 'T2'];
    f.d.approve(f.d.setPlan(p));
    await round(f, 'T1', false);
    // T2 does not depend on T1, yet it cannot start: nothing else is written while a task waits for its repair.
    await assert.rejects(f.d.dispatch('T2', null, f.adapter), /another task pending verification/);
    f.d.accept('T1', 'take it');
    assert.deepEqual(f.d.runs(), { max: 10, used: 2, left: 8, needed: 4, short: false });
    await assert.rejects(f.d.dispatch('T3', null, f.adapter), /dependency not verified/, 'T2 is still to do');
    await round(f, 'T2', true);
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'plan_complete').length, 0, 'T3 is still to do');
    await round(f, 'T3', true);
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'plan_complete').length, 1);
    assert.deepEqual(
      f.d.currentTasks().map((t: any) => t.verification.kind),
      ['owner-accepted', 'checks+review', 'checks+review']
    );
    assert.deepEqual(
      f.d.currentTasks().map((t: any) => t.state),
      ['accepted', 'verified_done', 'verified_done']
    );
  } finally {
    f.cleanup();
  }
});

test('source drift and a protected-path change are still accepted the old way: verified again, never "accepted"', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    writeFileSync(join(f.project, 'owner-note.txt'), 'mine');
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter), /source or check evidence changed/);
    assert.equal(f.d.task('T1').reason, 'source_drift');
    assert.equal(f.d.accept('T1', 'my own edit'), 'source');
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.equal(f.d.task('T1').acceptance, undefined);
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'owner_accepted_findings').length, 0);
  } finally {
    f.cleanup();
  }
});

test('command line: the report prints accept as an exit only where it exists, and shows an accepted task for what it is', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const planFile = join(l.mgr, 'plans', 'p.json'),
      task = (id: string, dep?: string) => ({
        id,
        goal: 'g',
        ...(dep ? { dependsOn: [dep] } : {}),
        criteria: ['c'],
        checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }]
      });
    writeFileSync(
      planFile,
      JSON.stringify({
        title: 'page then guide',
        readiness: { summary: 'nothing needed', items: [] },
        maxRepairs: 0,
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T5'), task('T6', 'T5')]
      })
    );
    const hash = l.director('plan', '--file', planFile).stdout.trim();
    assert.equal(l.director('approve', '--hash', hash, '--owner-said', 'موافق').status, 0);
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(l.director('dispatch', '--task', 'T5', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T5').status, 0);
    assert.equal(l.faulty({ FAKE_T3_REVIEW_FAIL: FINDING }, 'verify', '--task', 'T5').status, 0);
    assert.equal(l.director('collect', '--task', 'T5').status, 0);
    // maxRepairs is 0 here, so the first failed review is the repair limit: the owner's stop, with accept among its exits.
    let out = l.director('report').stdout;
    assert.match(out, /T5: awaiting_owner — repair_limit/);
    assert.match(out, /إن قبل المالك العمل كما هو وملاحظة المراجع مسجّلة: accept --task T5 --reason/);
    assert.match(out, /أو abandon --reason/);
    assert.match(out, /تقدم الخطة المثبت: 0\/2\n/);
    let r = l.director('accept', '--task', 'T5');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--reason is required/);
    r = l.director('accept', '--task', 'T5', '--reason', 'أقبلها كما هي');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Accepted by the owner with the reviewer's blocking finding kept on record/);
    assert.match(r.stdout, /not verified/);
    out = l.director('report').stdout;
    assert.match(out, /تقدم الخطة المثبت: 0\/2؛ قبلها المالك بملاحظة قائمة: 1\n/);
    assert.match(out, /T5: accepted \[قبلها المالك وملاحظة المراجع الحاجبة قائمة؛ فحوص آلية: 1؛ بلا مسارات محمية\]/);
    assert.doesNotMatch(out, /T5: verified_done/);
    const brief = JSON.parse(l.director('brief', '--task', 'T5').stdout);
    assert.equal(brief.acceptance.reason, 'أقبلها كما هي');
    assert.match(brief.acceptance.findings, /\?useful/);
    assert.match(brief.next, /dispatch --task T6/);
    // T6 runs to the end and the plan is over: one verified, one accepted, nothing left for a relay to wait on.
    assert.equal(l.director('dispatch', '--task', 'T6', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T6').status, 0);
    assert.equal(l.director('verify', '--task', 'T6').status, 0);
    assert.equal(l.director('collect', '--task', 'T6').status, 0);
    out = l.director('report').stdout;
    assert.match(out, /تقدم الخطة المثبت: 1\/2؛ قبلها المالك بملاحظة قائمة: 1\n/);
    assert.match(out, /T6: verified_done/);
    assert.doesNotMatch(out, /التشغيلات/);
    assert.equal(l.live('report').status, 0);
    assert.doesNotMatch(readFileSync(l.world, 'utf8'), /DIRECTOR-EVENT.*needs_owner/);
    // A watch loop on this plan has nothing to wait for: it leaves after one look, not after its thirty ticks.
    const started = Date.now();
    assert.equal(l.director('watch', '--ticks', '30', '--interval', '1').status, 0);
    assert.ok(Date.now() - started < 12000, 'the loop kept waiting on a plan whose tasks are verified or accepted');
    assert.match(l.director('help').stdout, /a reviewer's blocking finding on work/);
  } finally {
    l.cleanup();
  }
});

test('command line: a repair limit reached on failing checks offers abandon and never accept', () => {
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
        title: 'a failing check',
        readiness: { summary: 'nothing needed', items: [] },
        maxRepairs: 0,
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(1)'] }] }
        ]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', planFile).stdout.trim(), '--owner-said', 'موافق')
        .status,
      0
    );
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(l.director('dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T1').status, 0);
    const out = l.director('report').stdout;
    assert.match(out, /T1: awaiting_owner — repair_limit/);
    assert.match(out, /abandon --reason/);
    assert.doesNotMatch(out, /accept --task/);
    const r = l.director('accept', '--task', 'T1', '--reason', 'خذها');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /machine checks failed/);
    assert.equal(JSON.parse(l.director('brief', '--task', 'T1').stdout).ownerMayAccept, false);
  } finally {
    l.cleanup();
  }
});
