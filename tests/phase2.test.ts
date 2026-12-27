// v0.5.1: the rest of phase 2 in docs/PLAN-setup.md. Items 5 (the readiness assessment is part of the plan), 7 (a commit or a
// branch change during a task is seen), 14 (a task's files travel with it), 17 (what the coordinator says it changed is read
// against what changed) and 24 (after an unreadable report the next send asks for the report, not for the work again).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync, mkdirSync, unlinkSync, readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describePlan } from '../src/director.ts';
import { gitState } from '../src/evidence.ts';
import { fixture, plan, promptContract, DIRECTION } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const last = (f: any) => {
  const s = f.adapter.sends.at(-1);
  return { prompt: s.prompt as string, contract: promptContract(s.prompt) };
};
const report = (f: any, extra: any = {}) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', summary: 'done', ...extra });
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
// v0.13.10: the owner's global and system Git settings are kept out, as in delivery-lab.ts. A machine that signs every commit
// (commit.gpgsign) made this helper's commits fail during an install's test run, before anything was installed.
const git = (cwd: string, ...args: string[]) => {
  const r = spawnSync(
    'git',
    ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', '-c', 'init.defaultBranch=main', ...args],
    { cwd, encoding: 'utf8', env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', GIT_CONFIG_NOSYSTEM: '1' } }
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout.trim();
};
const READY = { summary: 'nothing needed: an empty project whose goals say everything', items: [] as any[] };

test('item 5: the readiness assessment is part of the plan the owner approves, and the plan command refuses a plan without one', () => {
  const f = fixture();
  try {
    const bare = f.d.setPlan(plan(2)); // the engine itself still takes a plan without it; the gate is the command the manager runs
    assert.match(describePlan(f.d.get('plan').spec, bare), /WARNING: no readiness assessment in the plan/);
    const full: any = {
      ...plan(2),
      readiness: {
        summary: 'instructions and local docs before the work',
        items: [
          {
            need: 'project instructions',
            saw: "no AGENTS.md; the owner's rules are not readable from the files",
            task: 'T1',
            binds: 'any agent, followed not enforced'
          },
          { need: 'secret protection', saw: 'no secret files in the folder' }
        ]
      }
    };
    const h = f.d.setPlan(full);
    assert.notEqual(h, bare, 'the assessment is under the hash: changing it is a different plan');
    const shown = describePlan(f.d.get('plan').spec, h);
    assert.match(shown, /Readiness: instructions and local docs before the work/);
    assert.match(
      shown,
      /need: project instructions \| saw: no AGENTS\.md.* \| becomes: T1 \| binds: any agent, followed not enforced/
    );
    assert.match(shown, /need: secret protection \| saw: no secret files in the folder \| becomes: no setup task\n/);
    assert.doesNotMatch(shown, /no readiness assessment/);
    assert.notEqual(f.d.setPlan({ ...full, readiness: { ...full.readiness, summary: 'something else' } }), h);
    const nothing = f.d.setPlan({ ...plan(2), readiness: READY });
    assert.match(describePlan(f.d.get('plan').spec, nothing), /Readiness: nothing needed/);
    for (const [bad, why] of [
      [{}, /invalid readiness/],
      [[], /invalid readiness/],
      ['nothing', /invalid readiness/],
      [{ summary: ' ', items: [] }, /invalid readiness/],
      [{ summary: 'x' }, /invalid readiness/],
      [{ summary: 'x', items: [{ need: 'n' }] }, /each need names what it is \(need\) and what you saw/],
      [{ summary: 'x', items: [{ need: ' ', saw: 's' }] }, /invalid readiness item/],
      [{ summary: 'x', items: [null] }, /invalid readiness item/],
      [
        { summary: 'x', items: [{ need: 'n', saw: 's', task: 'S9' }] },
        /names a setup task that is not in the plan: S9/
      ],
      [{ summary: 'x', items: [{ need: 'n', saw: 's', binds: 7 }] }, /binds says which sessions/]
    ] as any[])
      assert.throws(() => f.d.setPlan({ ...plan(2), title: 'bad', readiness: bad }), why, JSON.stringify(bad));
  } finally {
    f.cleanup();
  }
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      body = {
        title: 'one',
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      };
    writeFileSync(file, JSON.stringify(body));
    let r = l.director('plan', '--file', file);
    assert.equal(r.status, 1);
    assert.equal(r.stdout, '');
    assert.match(r.stderr, /the plan has no "readiness"/);
    assert.match(r.stderr, /director-setup/);
    assert.match(r.stderr, /"nothing needed" with an empty items list is a valid assessment/);
    assert.equal(
      JSON.parse(l.director('status', '--json').stdout).plan ?? null,
      null,
      'a refused plan is not in the record'
    );
    writeFileSync(file, JSON.stringify({ ...body, readiness: READY }));
    r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^[0-9a-f]{64}\n$/);
    assert.match(r.stderr, /Readiness: nothing needed: an empty project/);
    writeFileSync(
      file,
      JSON.stringify({ ...body, readiness: { summary: 'x', items: [{ need: 'n', saw: 's', task: 'S1' }] } })
    );
    r = l.director('plan', '--file', file);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /not in the plan: S1/);
  } finally {
    l.cleanup();
  }
});

test("item 14: a task's files are checked, shown to the owner, and travel to the coordinator and, since 0.14.0, to the reviewer", async () => {
  const f = fixture();
  try {
    const p: any = plan(2);
    p.tasks[0].files = ['src/a.js', 'tests/a.test.js'];
    const plain = f.d.setPlan(plan(2)),
      h = f.d.setPlan(p);
    assert.notEqual(h, plain, 'files are under the hash');
    f.d.approve(h);
    assert.match(describePlan(f.d.get('plan').spec, h), /    files: src\/a\.js, tests\/a\.test\.js\n/);
    await f.d.dispatch('T1', null, f.adapter);
    assert.deepEqual(last(f).contract.files, ['src/a.js', 'tests/a.test.js']);
    await report(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    // v0.14.0: the review protocol speaks of `files`, and the reviewer is told what changed outside them.
    assert.deepEqual(last(f).contract.files, ['src/a.js', 'tests/a.test.js']);
    {
      const a = f.d.all('attempt').at(-1),
        c = last(f).contract;
      f.adapter.finish(a, {
        taskId: c.taskId,
        attemptId: c.attemptId,
        status: 'pass',
        sourceHash: c.sourceHash,
        criteria: { AC1: true },
        findings: []
      });
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    }
    await f.d.dispatch('T2', null, f.adapter);
    assert.equal(last(f).contract.files, undefined, 'a task without files gets none');
  } finally {
    f.cleanup();
  }
  const g = fixture();
  try {
    for (const bad of [
      'src/a.js',
      [1],
      ['/etc/passwd'],
      ['../other/x'],
      ['a', 'a'],
      ['  '],
      ['x'.repeat(501)]
    ] as any[]) {
      const p: any = plan(2);
      p.tasks[1].files = bad;
      assert.throws(() => g.d.setPlan(p), /invalid files in T2/, JSON.stringify(bad).slice(0, 40));
    }
  } finally {
    g.cleanup();
  }
});

test('item 17: the coordinator is asked which files it changed, and the answer is read against what changed without ever stopping the task', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(3)));
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(
      last(f).prompt,
      /"files":\["every file you created, changed or deleted, as a path inside the project"\]/
    );
    await f.d.dispatchReview('T1', 'review', f.adapter).catch(() => {}); // not reported yet: refused, and the review format is not what is asked about
    // The executor writes two files and deletes none; it reports one of them and one it never touched.
    mkdirSync(join(f.project, 'src'));
    writeFileSync(join(f.project, 'src', 'a.js'), '1');
    writeFileSync(join(f.project, 'notes.txt'), 'x');
    await report(f, { files: ['./src/a.js', 'README.md', 'README.md', 7, ' '] });
    let t = f.d.task('T1');
    assert.equal(t.state, 'reported_done', 'a mismatch is a note, never a stop');
    assert.deepEqual(t.reportCheck, { reported: 2, changed: 2, unreported: ['notes.txt'], notChanged: ['README.md'] });
    assert.deepEqual(t.changedFiles, ['notes.txt', 'src/a.js']);
    const ev = f.d.all('event').filter((e: any) => e.type === 'report_mismatch');
    assert.equal(ev.length, 1);
    assert.deepEqual(ev[0].unreported, ['notes.txt']);
    assert.deepEqual(ev[0].notChanged, ['README.md']);
    assert.deepEqual(f.d.brief('T1').execution.reportCheck, t.reportCheck);
    assert.deepEqual(f.d.brief('T1').execution.changedFiles, ['notes.txt', 'src/a.js']);
    await pass(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    // An exact report: recorded as agreeing, and no event.
    await f.d.dispatch('T2', null, f.adapter);
    writeFileSync(join(f.project, 'src', 'b.js'), '2');
    unlinkSync(join(f.project, 'notes.txt'));
    await report(f, { files: ['src/b.js', 'notes.txt'] });
    t = f.d.task('T2');
    assert.deepEqual(t.reportCheck, { reported: 2, changed: 2, unreported: [], notChanged: [] });
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'report_mismatch').length, 1);
    await pass(f);
    // A report that does not list files is not compared, and what changed is still on record.
    await f.d.dispatch('T3', null, f.adapter);
    writeFileSync(join(f.project, 'src', 'c.js'), '3');
    await report(f);
    t = f.d.task('T3');
    assert.equal(t.reportCheck, null);
    assert.deepEqual(t.changedFiles, ['src/c.js']);
    assert.equal(t.state, 'reported_done');
  } finally {
    f.cleanup();
  }
});

test('item 24: after a report that was written but could not be read, the next send asks for the report and says not to redo the work', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    assert.doesNotMatch(last(f).prompt, /could not be read/);
    assert.equal(last(f).contract.previousReportUnreadable, undefined);
    let a = f.d.all('attempt').at(-1);
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'completed',
      hasLiveChildren: false,
      unreadableReport: true
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    let t = f.d.task('T1');
    assert.equal(t.state, 'blocked_external');
    assert.equal(t.reason, 'invalid_or_failed_result');
    assert.equal(t.reportUnreadable, 'execute');
    f.d.retry('T1');
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(
      last(f).prompt,
      /Your previous report for this task was written but could not be read: it was not valid JSON\. If the work is done, do not do it again/
    );
    assert.equal(last(f).contract.previousReportUnreadable, true);
    assert.equal(f.d.task('T1').reportUnreadable, null, 'said once');
    // The report arrives readable this time; the review's own unreadable verdict is handled the same way, for the reviewer.
    await report(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    assert.doesNotMatch(last(f).prompt, /could not be read/);
    a = f.d.all('attempt').at(-1);
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'completed',
      hasLiveChildren: false,
      unreadableReport: true
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    t = f.d.task('T1');
    assert.equal(t.reportUnreadable, 'review');
    f.d.retry('T1');
    assert.equal(f.d.task('T1').state, 'reported_done');
    await f.d.dispatchReview('T1', 'review', f.adapter);
    assert.match(last(f).prompt, /Your previous report for this task was written but could not be read/);
    assert.equal(last(f).contract.previousReportUnreadable, true);
  } finally {
    f.cleanup();
  }
  // A run that simply failed, with no report written, gets the ordinary message.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    await g.d.dispatch('T1', null, g.adapter);
    const a = g.d.all('attempt').at(-1);
    g.adapter.observations.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false } as any);
    await g.d.tick(g.adapter, { collect: true, notify: 'none' });
    assert.equal(g.d.task('T1').reportUnreadable, undefined);
    g.d.retry('T1');
    await g.d.dispatch('T1', null, g.adapter);
    assert.doesNotMatch(last(g).prompt, /could not be read/);
  } finally {
    g.cleanup();
  }
});

test("item 7: a commit or a branch change during a task stops it for the owner; no repository, no commits and T3's own refs do not", async () => {
  // Not a repository: nothing is looked at.
  const n = fixture();
  try {
    assert.equal(gitState(n.project), null);
    n.d.approve(n.d.setPlan(plan(1)));
    await n.d.dispatch('T1', null, n.adapter);
    assert.equal(n.d.all('attempt').at(-1).git, null);
    await report(n);
    assert.equal(n.d.task('T1').state, 'reported_done');
  } finally {
    n.cleanup();
  }
  const f = fixture();
  try {
    git(f.project, 'init', '-q');
    assert.deepEqual(gitState(f.project), { head: null, branch: 'main' });
    f.d.approve(f.d.setPlan(plan(3)));
    // A repository with no commits (csvstat, news-radar): the work is done and nothing is committed.
    await f.d.dispatch('T1', null, f.adapter);
    assert.deepEqual(f.d.all('attempt').at(-1).git, { head: null, branch: 'main' });
    writeFileSync(join(f.project, 'a.txt'), '1');
    // T3 writes its checkpoints under .git while agents work: objects and a ref of its own. That is not a commit by the executor.
    const blob = git(f.project, 'hash-object', '-w', 'a.txt');
    git(f.project, 'update-ref', 'refs/t3/orchestration-v2/checkpoints/x', blob);
    await report(f);
    assert.equal(f.d.task('T1').state, 'reported_done');
    await pass(f);
    // The executor commits: seen before any check runs, and it is the owner's to look at.
    await f.d.dispatch('T2', null, f.adapter);
    writeFileSync(join(f.project, 'b.txt'), '2');
    git(f.project, 'add', 'a.txt', 'b.txt');
    git(f.project, 'commit', '-q', '-m', 'done by the executor');
    const head = git(f.project, 'rev-parse', 'HEAD');
    await report(f);
    let t = f.d.task('T2');
    assert.equal(t.state, 'awaiting_owner');
    assert.equal(t.reason, 'git_changed');
    assert.deepEqual(t.detail, [`HEAD: no commit -> ${head.slice(0, 12)}`]);
    assert.equal(t.checkEvidence, null, 'no check ran');
    assert.equal(f.d.all('inbox').filter((e: any) => e.type === 'needs_owner' && e.reason === 'git_changed').length, 0); // the stop is told through the task's own event:
    assert.ok(
      f.d.all('inbox').some((e: any) => e.taskId === 'T2' && e.type === 'awaiting_owner' && e.reason === 'git_changed')
    );
    assert.throws(() => f.d.retry('T2'), /cannot retry/);
    assert.throws(() => f.d.accept('T2', ''), /reason/);
    assert.equal(f.d.accept('T2', 'I looked at the commit; keep it'), 'source');
    assert.equal(f.d.task('T2').state, 'reported_done');
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await pass(f);
    assert.equal(f.d.task('T2').state, 'verified_done');
    // A branch change with the same commit is seen too, and the plan can be closed instead of accepted.
    await f.d.dispatch('T3', null, f.adapter);
    assert.deepEqual(f.d.all('attempt').at(-1).git, { head, branch: 'main' });
    git(f.project, 'checkout', '-q', '-b', 'side');
    await report(f);
    t = f.d.task('T3');
    assert.equal(t.reason, 'git_changed');
    assert.deepEqual(t.detail, ['branch: main -> side']);
    f.d.abandon('the executor moved to another branch');
    assert.equal(f.d.task('T3').state, 'abandoned');
  } finally {
    f.cleanup();
  }
});

test('item 7, command line: the report names the Git change and its exits', () => {
  const l = lab();
  try {
    git(l.project, 'init', '-q');
    git(l.project, 'add', '-A');
    git(l.project, 'commit', '-q', '-m', 'the product so far');
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: READY,
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }] }
        ]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(
      l.faulty({ FAKE_T3_COMMIT: 'committed by the executor' }, 'dispatch', '--task', 'T1', '--direction-file', dir)
        .status,
      0
    );
    assert.equal(l.director('collect', '--task', 'T1').status, 0);
    let out = l.director('report').stdout;
    assert.match(out, /T1: awaiting_owner — git_changed \(HEAD: [0-9a-f]{12} -> [0-9a-f]{12}\)/);
    assert.match(out, /المنفّذ غيّر Git \(commit أو فرع\)/);
    assert.match(out, /accept --task T1 --reason/);
    assert.match(out, /abandon/);
    assert.equal(l.director('accept', '--task', 'T1', '--reason', 'شفت الـcommit وأقبله').status, 0);
    assert.equal(l.director('collect', '--task', 'T1').status, 0);
    assert.equal(l.director('verify', '--task', 'T1').status, 0);
    assert.equal(l.director('collect', '--task', 'T1').status, 0);
    out = l.director('report').stdout;
    assert.match(out, /T1: verified_done/);
  } finally {
    l.cleanup();
  }
});

test('v0.5.1 in the words the manager reads', () => {
  const root = join(dirname(fileURLToPath(import.meta.url)), '..'),
    text = (p: string) => readFileSync(join(root, p), 'utf8');
  const agents = text('templates/manager/AGENTS.md'),
    setup = text('skills/director-setup/SKILL.md'),
    planSkill = text('skills/director-plan/SKILL.md'),
    run = text('skills/director-run/SKILL.md'),
    docs = text('templates/manager/tool-docs.md');
  // 5: where the assessment is written, and that the command insists on it.
  assert.match(setup, /"readiness": \{\n    "summary":/);
  assert.match(setup, /`\.\/director plan` refuses a plan file without `readiness`/);
  assert.match(setup, /"Nothing needed" with an empty `items` list is a valid assessment/);
  const start = text('templates/manager/guides/start.md'),
    stops = text('templates/manager/guides/stops.md'); // v0.13.0: the method's new homes
  assert.match(start, /the assessment goes into the plan file as `readiness`/);
  assert.match(planSkill, /goes into the plan file as `readiness`/);
  // The example in the skill is a readiness the engine accepts.
  const example = [...setup.matchAll(/```json\n([\s\S]*?)\n```/g)].map(m => JSON.parse(m[1])).find(b => b.readiness);
  assert.ok(example, 'the readiness example is in the skill');
  const f = fixture();
  try {
    const p: any = plan(1);
    p.tasks[0].id = 'S1';
    f.d.setPlan({ ...p, readiness: example.readiness });
  } finally {
    f.cleanup();
  }
  // 14: files are a field, not only words in the goal.
  assert.match(setup, /List the files each task touches in its `files` field in the plan/);
  assert.match(start, /list the files it touches in its `files` field/);
  assert.match(planSkill, /in the task's `files` field/);
  // 17: the comparison is read, and is never a failure by itself.
  assert.match(run, /The brief also shows `reportCheck`/);
  assert.match(run, /it is never a failure by itself/);
  // 7: the Git stop and its exits.
  assert.match(stops, /a commit or a branch change made during a task \(`git_changed`\)/);
  assert.match(agents, /guides\/stops\.md/);
  assert.match(docs, /## Git during a task/);
  assert.match(docs, /T3's own checkpoint refs under `\.git` are not compared/);
  // 24: what retry does after an unreadable report.
  assert.match(
    run,
    /after `retry`, the next send tells the session not to redo finished work and to send the result again, valid/
  );
});
