// v0.5.0, items 18 and 25. The owner is told outside T3 when they are needed, once per event, only after they asked for it.
// In news-radar the one stop on the owner produced no event at all: the manager was waiting for an answer in the chat while the
// record showed a task that needed a repair. So a plan standing still with nothing running is one of the things the owner hears about.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync, readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';
import { DatabaseSync } from 'node:sqlite';

const last = (f: any) => {
  const s = f.adapter.sends.at(-1);
  return { contract: promptContract(s.prompt) };
};
const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};

test("item 18, record: off by default, on only with the owner's words, and each event is owed once", async () => {
  const f = fixture();
  try {
    assert.deepEqual(f.d.ownerNotify(), { on: false });
    assert.deepEqual(f.d.owedToOwner(), []);
    assert.throws(() => f.d.setOwnerNotify({ on: true }, ''), /owner's decision/);
    assert.throws(() => f.d.setOwnerNotify({ on: true }, '  '), /owner's decision/);
    for (const bad of [[], 'say', [''], ['say', 5], ['a\0b']] as any[])
      assert.throws(() => f.d.setOwnerNotify({ on: true, argv: bad }, 'نبهني'), /JSON array of strings/);
    assert.deepEqual(f.d.ownerNotify(), { on: false }, 'a refused change records nothing');
    // Something that needed the owner before they asked to be told is not announced late.
    const p: any = plan(2);
    p.maxRepairs = 0;
    p.tasks[0].checks = [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(1)'] }];
    f.d.approve(f.d.setPlan(p));
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    assert.equal(f.d.task('T1').reason, 'repair_limit');
    const early = f.d.all('inbox').filter((e: any) => e.type === 'needs_owner');
    assert.equal(early.length, 1);
    await new Promise(r => setTimeout(r, 5));
    const on = f.d.setOwnerNotify({ on: true, argv: ['say', 'x'] }, 'نبهني برا T3');
    assert.equal(on.on, true);
    assert.deepEqual(on.argv, ['say', 'x']);
    assert.equal(on.ownerSaid, 'نبهني برا T3');
    assert.ok(on.since);
    assert.deepEqual(f.d.owedToOwner(), [], 'older than the moment the owner turned it on');
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'owner_notify_changed').length, 1);
    // From now on: a needs_owner, a manager_idle and a plan_complete are owed; routine events never are.
    await new Promise(r => setTimeout(r, 5));
    f.d.eventOnce('x1', { taskId: 'T1', type: 'needs_owner', reason: 'source_drift' });
    f.d.eventOnce('x2', { taskId: 'T1', type: 'manager_idle', reason: 'manager_idle' });
    f.d.eventOnce('x3', { type: 'plan_complete', reason: null });
    for (const routine of ['reported_done', 'verified_done', 'needs_fix', 'evidence_ready'])
      f.d.eventOnce('r-' + routine, { taskId: 'T1', type: routine, reason: null });
    // (v0.6.2: "the plan is complete" is not owed while the plan has open tasks; this one was written by hand over an open plan.)
    assert.deepEqual(
      f.d
        .owedToOwner()
        .map((e: any) => e.id)
        .sort(),
      ['x1', 'x2']
    );
    // A stop read from a run's result is recorded as a task event in state awaiting_owner: owed too. A blocked run the manager can retry is not.
    f.d.eventOnce('x5', { taskId: 'T1', type: 'awaiting_owner', reason: 'git_changed' });
    f.d.eventOnce('x6', { taskId: 'T1', type: 'blocked_external', reason: 'quota' });
    assert.deepEqual(
      f.d
        .owedToOwner()
        .map((e: any) => e.id)
        .sort(),
      ['x1', 'x2', 'x5']
    );
    // The same stop in both shapes is one notification: marking one settles its twin, and nothing else.
    f.d.eventOnce('x7', { taskId: 'T1', type: 'needs_owner', reason: 'git_changed' });
    f.d.eventOnce('x8', { taskId: 'T2', type: 'needs_owner', reason: 'git_changed' });
    f.d.eventOnce('x9', { taskId: 'T1', type: 'needs_owner', reason: 'review_inconclusive' });
    f.d.markOwnerNotified('x5', 'sent');
    assert.equal(f.d.get('inbox', 'x7').ownerNotified, 'same_stop');
    assert.deepEqual(
      f.d
        .owedToOwner()
        .map((e: any) => e.id)
        .sort(),
      ['x1', 'x2', 'x8', 'x9']
    );
    f.d.markOwnerNotified('x8', 'sent');
    f.d.markOwnerNotified('x9', 'sent');
    f.d.markOwnerNotified('x1', 'sent');
    f.d.markOwnerNotified('x2', 'failed');
    assert.deepEqual(
      f.d.owedToOwner().map((e: any) => e.id),
      []
    );
    f.d.markOwnerNotified('x1', 'failed');
    assert.equal(f.d.get('inbox', 'x1').ownerNotified, 'sent', 'the first outcome stands');
    assert.deepEqual(
      f.d
        .all('event')
        .filter((e: any) => e.type === 'owner_notify_failed')
        .map((e: any) => e.eventId),
      ['x2'],
      'a failure is on record, and one failure is one record'
    );
    // Telling the manager and telling the owner do not disturb each other.
    assert.equal(f.d.get('inbox', 'x3').notification, 'pending');
    f.d.markOwnerNotified('x3', 'sent');
    assert.equal(f.d.get('inbox', 'x3').notification, 'pending');
    // Off again, with their words: nothing is owed, and the command is forgotten.
    const off = f.d.setOwnerNotify({ on: false, argv: ['say', 'x'] }, 'خلاص وقف');
    assert.deepEqual(off, { on: false, ownerSaid: 'خلاص وقف' });
    f.d.eventOnce('x4', { type: 'plan_complete', reason: null });
    assert.deepEqual(f.d.owedToOwner(), []);
  } finally {
    f.cleanup();
  }
});

test('item 18, command line: one notification per event from the relay loop, and a failing command does not stop it', async () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const heard = join(l.root, 'heard.txt'),
      teller = join(l.root, 'tell.js');
    writeFileSync(
      teller,
      `require('fs').appendFileSync(${JSON.stringify(heard)}, JSON.stringify({args:process.argv.slice(2),kind:process.env.DIRECTOR_NOTIFY_KIND,task:process.env.DIRECTOR_NOTIFY_TASK,text:process.env.DIRECTOR_NOTIFY_TEXT})+'\\n')`
    );
    const lines = () =>
      existsSync(heard)
        ? readFileSync(heard, 'utf8')
            .trim()
            .split('\n')
            .map(x => JSON.parse(x))
        : [];
    // Shown to anyone, changed only with the owner's words.
    let r = l.director('notify');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).notify.on, false);
    assert.doesNotMatch(l.director('report').stdout, /تنبيه المالك/);
    r = l.director('notify', '--on', '--command', JSON.stringify([process.execPath, teller, 'fixed']));
    assert.equal(r.status, 1);
    assert.match(r.stderr, /owner's decision/);
    r = l.director('notify', '--on', '--command', 'say hello', '--owner-said', 'نبهني');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /JSON array/);
    r = l.director('notify', '--on', '--off', '--owner-said', 'x');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not both/);
    r = l.director('notify', '--test');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /notifications are off/);
    r = l.director(
      'notify',
      '--on',
      '--command',
      JSON.stringify([process.execPath, teller, 'fixed']),
      '--owner-said',
      'نبهني برا T3 لما تحتاجني'
    );
    assert.equal(r.status, 0, r.stderr);
    assert.match(l.director('report').stdout, /تنبيه المالك خارج T3: مفعّل \(أمر المالك: /);
    r = l.director('notify', '--test');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(lines().length, 1);
    assert.deepEqual(lines()[0].args.slice(0, 1), ['fixed']);
    assert.match(lines()[0].args[1], /اختبار/);
    assert.equal(lines()[0].args[2], 'Project Director');
    // A plan whose first review fails at the repair limit: the owner's stop.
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
        title: 'two',
        readiness: { summary: 'nothing needed', items: [] },
        maxRepairs: 0,
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T5'), task('T6', 'T5')]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', planFile).stdout.trim(), '--owner-said', 'موافق')
        .status,
      0
    );
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(l.director('dispatch', '--task', 'T5', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T5').status, 0);
    assert.equal(
      l.faulty({ FAKE_T3_REVIEW_FAIL: 'GET /??useful=1 is read as the filter' }, 'verify', '--task', 'T5').status,
      0
    );
    assert.equal(l.director('collect', '--task', 'T5').status, 0);
    assert.equal(lines().length, 1, "the manager's own commands tell nobody; the relay loop does");
    r = l.director('watch', '--ticks', '1');
    assert.equal(r.status, 0, r.stderr);
    let got = lines();
    assert.equal(got.length, 2);
    assert.equal(got[1].kind, 'needs_owner');
    assert.equal(got[1].task, 'T5');
    assert.match(got[1].text, /T5: تحتاج قرارك \(repair_limit\)/);
    assert.equal(got[1].args[0], 'fixed');
    assert.equal(got[1].args[1], got[1].text);
    assert.match(got[1].args[2], /^Project Director — my-app$/);
    r = l.director('watch', '--ticks', '2', '--interval', '1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(lines().length, 2, 'the same event is never told twice');
    // The owner accepts, the last task is verified, and the end of the plan is told once, saying what was accepted.
    assert.equal(l.director('accept', '--task', 'T5', '--reason', 'أقبلها').status, 0);
    // A command that fails: recorded, and the loop goes on to finish its ticks.
    assert.equal(
      l.director(
        'notify',
        '--on',
        '--command',
        JSON.stringify([process.execPath, '-e', 'process.exit(3)']),
        '--owner-said',
        'جرب أمر ثاني'
      ).status,
      0
    );
    assert.equal(l.director('dispatch', '--task', 'T6', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T6').status, 0);
    assert.equal(l.director('verify', '--task', 'T6').status, 0);
    assert.equal(l.director('collect', '--task', 'T6').status, 0);
    r = l.director('watch', '--ticks', '1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(lines().length, 2);
    const status = JSON.parse(l.director('status', '--json').stdout),
      end = status.inbox.find((e: any) => e.type === 'plan_complete');
    assert.equal(end.ownerNotified, 'failed');
    assert.equal(status.events.filter((e: any) => e.type === 'owner_notify_failed').length, 1);
    assert.equal(l.director('notify', '--off', '--owner-said', 'وقف').status, 0);
    assert.doesNotMatch(l.director('report').stdout, /تنبيه المالك/);
    assert.match(l.director('help').stdout, /notify \[--on \[--command JSON-ARRAY\] \| --off\] --owner-said/);
  } finally {
    l.cleanup();
  }
});

test('item 18: the end of a plan says how many tasks were verified and how many the owner accepted', async () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const heard = join(l.root, 'heard.txt'),
      teller = join(l.root, 'tell.js');
    writeFileSync(
      teller,
      `require('fs').appendFileSync(${JSON.stringify(heard)}, process.env.DIRECTOR_NOTIFY_KIND+'|'+process.env.DIRECTOR_NOTIFY_TEXT+'\\n')`
    );
    assert.equal(
      l.director('notify', '--on', '--command', JSON.stringify([process.execPath, teller]), '--owner-said', 'نبهني')
        .status,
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
        title: 'two',
        readiness: { summary: 'nothing needed', items: [] },
        maxRepairs: 0,
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T5'), task('T6', 'T5')]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', planFile).stdout.trim(), '--owner-said', 'موافق')
        .status,
      0
    );
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(l.director('dispatch', '--task', 'T5', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T5').status, 0);
    assert.equal(l.faulty({ FAKE_T3_REVIEW_FAIL: 'a finding' }, 'verify', '--task', 'T5').status, 0);
    assert.equal(l.director('collect', '--task', 'T5').status, 0);
    assert.equal(l.director('accept', '--task', 'T5', '--reason', 'أقبلها').status, 0);
    assert.equal(l.director('dispatch', '--task', 'T6', '--direction-file', dir).status, 0);
    assert.equal(l.director('collect', '--task', 'T6').status, 0);
    assert.equal(l.director('verify', '--task', 'T6').status, 0);
    assert.equal(l.director('collect', '--task', 'T6').status, 0);
    assert.equal(l.director('watch', '--ticks', '1').status, 0);
    const told = readFileSync(heard, 'utf8').trim().split('\n');
    assert.deepEqual(told, [
      'needs_owner|T5: تحتاج قرارك (repair_limit). افتح جلسة المدير.',
      'plan_complete|اكتملت الخطة: 1 من 2 مثبتة، و1 قبلتها أنت بملاحظة قائمة.'
    ]);
  } finally {
    l.cleanup();
  }
});

test('item 25: a record that is busy for a moment is not an error; the relay waits a cycle, and says so once only if it lasts', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const state = join(l.mgr, 'instance', 'state.sqlite'),
      db = () => new DatabaseSync(state);
    const errors = () => {
      const d = db();
      try {
        return d
          .prepare("SELECT value FROM records WHERE kind='event'")
          .all()
          .map((r: any) => JSON.parse(r.value))
          .filter((e: any) => e.type === 'relay_error');
      } finally {
        d.close();
      }
    };
    // Another live process holds the record: this test's own process stands in for the manager running a command.
    {
      const d = db();
      d.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, 'held-by-the-test');
      d.close();
    }
    let r = l.director('watch', '--ticks', '3', '--interval', '1');
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /instance busy/, 'nothing is printed as an error');
    assert.deepEqual(errors(), [], 'and nothing is recorded as one');
    // Busy for twelve cycles in a row is worth one line, not twelve.
    r = l.director('watch', '--ticks', '13', '--interval', '1');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      errors().map((e: any) => e.error),
      ['instance busy for 12 cycles in a row']
    );
    // Free again: the loop works as before, and a real error is still recorded.
    {
      const d = db();
      d.prepare('DELETE FROM lease WHERE id=1').run();
      d.close();
    }
    r = l.director('watch', '--ticks', '1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(errors().length, 1);
  } finally {
    l.cleanup();
  }
});
