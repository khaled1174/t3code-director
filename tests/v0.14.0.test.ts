// v0.14.0 (docs/PLAN-0.14-0.17.md, "0.14.0: safety"; docs/DESIGN-0.14.0.md): what each session may do without asking is on record and in the
// report; the reviewer is given what changed since the task's first send; a finding says what it puts at risk; each run keeps its own result.
// Everything runs on a real SQLite file and the scripted T3 of the other tests.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Director, T3_MESSAGE_MAX, matcher, projectMapPart, renderPrompt, reviewFindings } from '../src/director.ts';
import { CliAdapter } from '../src/t3.ts';
import { DIRECTION, fixture, plan, promptContract } from './helpers.ts';
import { bin, lab } from './cli-lab.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const put = (f: any, p: string, c: string) => {
  mkdirSync(dirname(join(f.project, p)), { recursive: true });
  writeFileSync(join(f.project, p), c);
};
/** One task that expects `src` and one file, with its tests protected; the check passes. */
const spec = (over: any = {}, task: any = {}): any => {
  const p: any = plan(1);
  Object.assign(p.tasks[0], { files: ['src/', 'docs/*.md'], allowProtected: ['tests/a.test.js'], ...task });
  return { ...p, protectedPaths: ['tests'], ...over };
};
const last = (f: any) => f.d.all('attempt').at(-1);
const collect = (f: any) => f.d.tick(f.adapter, { collect: true, notify: 'none' });
const execute = async (f: any, files: Record<string, string>, report: any = {}, id = 'T1') => {
  await f.d.dispatch(id, null, f.adapter);
  for (const [p, c] of Object.entries(files)) put(f, p, c);
  const a = last(f);
  f.adapter.finish(a, { taskId: id, attemptId: a.id, status: 'reported_done', summary: 'did it', ...report });
  await collect(f);
  return a.id;
};
/** Sends the review and gives the contract the reviewer was sent. */
const ask = async (f: any, id = 'T1') => {
  await f.d.dispatchReview(id, null, f.adapter);
  return promptContract(last(f).prompt);
};
const BUG = { severity: 'blocking', criterion: 'AC1', claim: 'wrong on empty input', evidence: 'src/a.js:1' };
const answer = async (f: any, status: 'pass' | 'fail', findings: any, extra: any = {}) => {
  const a = last(f),
    c = promptContract(a.prompt);
  f.adapter.finish(a, {
    taskId: c.taskId,
    attemptId: a.id,
    status,
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, status === 'pass'])),
    findings,
    ...extra
  });
  await collect(f);
  return a.id;
};
/** The record as 0.13.15 left it: every field 0.14.0 added taken out of the SQLite file. */
function age(f: any) {
  const drop = (o: any, ...ks: string[]) => {
    for (const k of ks) delete o[k];
    return o;
  };
  for (const s of f.d.all('session')) f.d.put('session', s.threadId, drop(s, 'access', 'accessAt'));
  for (const a of f.d.all('attempt')) f.d.put('attempt', a.id, drop(a, 'access', 'result'));
  for (const t of f.d.all('task')) {
    for (const x of [...(t.advisories ?? []), ...(Array.isArray(t.lastReview?.findings) ? t.lastReview.findings : [])])
      drop(x, 'risk');
    if (t.lastFail) drop(t.lastFail, 'risks');
    if (t.lastReview) drop(t.lastReview, 'summary');
    f.d.saveTask(drop(t, 'changedAll', 'reported'));
  }
  f.d.close();
  f.d = new Director(join(f.root, 'state.sqlite'));
}
const report = (f: any) => {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src/cli.ts'), 'report', '--state', f.d.file],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};

// ------------------------------------------------------------------ 1. access
test("1a: the adapter reads T3's runtimeMode; absent, or a value it does not know, is null", async () => {
  const f = fixture();
  try {
    const shown = (file: string, change: (t: any) => void = () => {}) =>
      new CliAdapter(f.d, {
        call: async args => {
          if (args[1] === 'list') {
            if (args[3] === f.d.binding().root) return [{ threadId: 'worker', projectId: 'p' }];
            throw new Error('No T3 Code project matches');
          }
          const x = JSON.parse(read(join('tests/fixtures', file)));
          Object.assign(x.thread, {
            threadId: 'worker',
            projectId: 'p',
            link: 't3-thread://v2/env/worker',
            worktreePath: null
          });
          change(x.thread);
          return x;
        }
      });
    for (const file of ['t3-0.1.13/03-completed.json', 't3-0.1.16/02-coordinator-completed.json']) {
      assert.equal((await shown(file).inspect('worker')).access, 'full-access', file);
      assert.equal((await shown(file).describe('worker')).access, 'full-access', file);
      for (const mode of ['approval-required', 'auto-accept-edits', 'auto'])
        assert.equal((await shown(file, t => (t.runtimeMode = mode)).inspect('worker')).access, mode);
      for (const bad of [undefined, null, 'sandboxed', 3, ['auto']])
        assert.equal((await shown(file, t => (t.runtimeMode = bad)).inspect('worker')).access, null, String(bad));
    }
  } finally {
    f.cleanup();
  }
});

test('1b: each send keeps the access it found, on the attempt and on the session, and refuses nothing for it', async () => {
  const f = fixture();
  try {
    const inspect = f.adapter.inspect.bind(f.adapter);
    let mode: any = 'full-access';
    f.adapter.inspect = async (id: string) => ({ ...(await inspect(id)), access: mode }) as any;
    let clock = Date.parse('2026-12-27T10:00:00Z');
    f.d.now = () => clock;
    f.d.approve(f.d.setPlan(spec()));
    const one = await execute(f, { 'src/a.js': '1' }, { files: ['src/a.js'] });
    assert.equal(f.d.get('attempt', one).access, 'full-access');
    assert.deepEqual(
      [f.d.get('session', 'worker').access, f.d.get('session', 'worker').accessAt],
      ['full-access', '2026-12-27T10:00:00.000Z']
    );
    mode = 'approval-required';
    await ask(f);
    assert.equal(last(f).access, 'approval-required');
    assert.equal(f.d.get('session', 'worker').access, 'full-access', "the worker's is as last seen");
    await answer(f, 'fail', [BUG]);
    clock += 3600000;
    mode = 'nonsense';
    const two = await execute(f, { 'src/a.js': '2' });
    assert.equal(f.d.get('attempt', two).access, null, 'an unknown value is null');
    assert.equal(f.d.get('attempt', one).access, 'full-access', 'the first send keeps its own');
    assert.deepEqual(
      [f.d.get('session', 'worker').access, f.d.get('session', 'worker').accessAt],
      [null, '2026-12-27T11:00:00.000Z']
    );
    const said = report(f);
    assert.match(said, /^ {3}صلاحية worker: غير معروفة؛ عند آخر قراءة 2026-12-27 11:00 UTC$/m);
    assert.match(said, /^ {3}صلاحية review: .*\(approval-required\)؛ عند آخر قراءة 2026-12-27 10:00 UTC$/m);
  } finally {
    f.cleanup();
  }
});

test('1c: the command line: every session command records what it read, and the report says it without asking T3', () => {
  const l = lab();
  try {
    const mode = (id: string, m: any) => l.write(w => (w.threads[id].runtimeMode = m)),
      line = (id: string) =>
        l
          .director('report')
          .stdout.split('\n')
          .find((x: string) => x.startsWith(`   صلاحية ${id}: `));
    mode('W', 'full-access');
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    const a = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M');
    assert.equal(a.status, 0, a.stderr);
    assert.match(line('W')!, /بلا عزل \(full-access\).*؛ عند آخر قراءة \d{4}-\d\d-\d\d \d\d:\d\d UTC$/);
    assert.match(line('R')!, /: غير معروفة؛ عند آخر قراءة /);
    mode('W', 'auto');
    assert.match(line('W')!, /full-access/, 'the report shows what was last seen, not what T3 has now');
    assert.equal(l.director('session-sync', '--thread', 'W').status, 0);
    assert.match(line('W')!, /تلقائية \(auto\)/);
    mode('R2', 'auto-accept-edits');
    assert.equal(l.director('session-add', '--thread', 'R2', '--role', 'reviewer').status, 0);
    assert.match(line('R2')!, /\(auto-accept-edits\)/);
    l.director('session-retire', '--thread', 'R2');
    assert.equal(line('R2'), undefined, 'active sessions only');
  } finally {
    l.cleanup();
  }
});

// ------------------------------------------------------------------ 2. what changed, for the reviewer
test('2a: a file the worker did not report is in the review message, named as unreported and as outside the plan', async () => {
  const f = fixture();
  try {
    put(f, 'untouched.txt', 'x');
    f.d.approve(f.d.setPlan(spec()));
    await execute(
      f,
      { 'src/a.js': '1', 'src/b.js': '1', 'docs/x.md': '1', 'package.json': '{}' },
      { files: ['./src/a.js', 'docs/x.md'] }
    );
    const c = await ask(f);
    assert.deepEqual(c.changed, {
      files: ['docs/x.md', 'package.json', 'src/a.js', 'src/b.js'],
      more: 0,
      outsidePlan: ['package.json'],
      outsidePlanMore: 0,
      unreported: ['package.json', 'src/b.js'],
      unreportedMore: 0
    });
    assert.deepEqual(
      [c.files, c.protectedPaths, c.mayChangeProtected],
      [['src/', 'docs/*.md'], ['tests'], ['tests/a.test.js']]
    );
    assert.deepEqual(f.d.task('T1').changedAll, c.changed);
    assert.deepEqual(f.d.brief('T1').execution.changedAll, c.changed);
    // The contract is still one line of JSON, right after <task>.
    const l = last(f).prompt.split('\n');
    assert.equal(l[l.indexOf('<task>') + 2], '</task>');
    await answer(f, 'pass', []);
    assert.equal(f.d.task('T1').state, 'verified_done', 'being on the list stops nothing');
  } finally {
    f.cleanup();
  }
});

test('2b: after a repair the review still names what the first run changed, and what an earlier report named stays reported', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1', 'setup.cfg': '1' }, { files: ['src/a.js'] });
    await ask(f);
    await answer(f, 'fail', [BUG]);
    await execute(f, { 'src/c.js': '1' }, { files: ['src/c.js'] });
    assert.deepEqual(
      f.d.task('T1').changedFiles,
      ['src/c.js'],
      'the comparison the manager has covers the last run only'
    );
    const c = await ask(f);
    assert.deepEqual(c.changed.files, ['setup.cfg', 'src/a.js', 'src/c.js']);
    assert.deepEqual(c.changed.outsidePlan, ['setup.cfg']);
    assert.deepEqual(c.changed.unreported, ['setup.cfg']);
  } finally {
    f.cleanup();
  }
});

test('2c: a run that stopped with a question is one of the runs: its files are listed, and the ones it named are reported', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(
      f,
      { 'src/a.js': '1', 'extra.txt': '1' },
      { status: 'blocked_external', reason: 'which name?', files: ['src/a.js'] }
    );
    f.d.retry('T1');
    await execute(f, { 'src/c.js': '1' }, { files: ['src/c.js'] });
    const { files, unreported } = (await ask(f)).changed;
    assert.deepEqual([files, unreported], [['extra.txt', 'src/a.js', 'src/c.js'], ['extra.txt']]);
  } finally {
    f.cleanup();
  }
});

test('2d: tasks added to the plan do not cut the comparison: it still starts at the first send', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1', 'setup.cfg': '1' }, { files: ['src/a.js'] });
    await ask(f);
    await answer(f, 'fail', [BUG]);
    f.d.approve(
      f.d.prepareAmendment({ tasks: [{ id: 'T2', goal: 'g', criteria: ['c'], checks: [], dependsOn: ['T1'] }] })
    );
    await execute(f, { 'src/a.js': '2' }, { files: ['src/a.js'] });
    const c = await ask(f);
    assert.deepEqual(c.changed.files, ['setup.cfg', 'src/a.js']);
    assert.deepEqual(c.changed.unreported, ['setup.cfg']);
  } finally {
    f.cleanup();
  }
});

test('2e: a send proven never to have left is not the first send; what changed before the real one is not this task', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    const send = f.adapter.send.bind(f.adapter);
    const { NotSent } = await import('../src/director.ts');
    f.adapter.send = async () => {
      throw new NotSent('T3 CLI could not start');
    };
    await f.d.dispatch('T1', null, f.adapter);
    f.adapter.send = send;
    put(f, 'owner.txt', 'the owner wrote this meanwhile');
    f.d.retry('T1');
    await execute(f, { 'src/a.js': '1' }, { files: ['src/a.js'] });
    assert.deepEqual((await ask(f)).changed.files, ['src/a.js']);
  } finally {
    f.cleanup();
  }
});

test('2f: a plan that named no files marks nothing as outside it, and the message says so', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await execute(f, { 'a.js': '1' });
    const c = await ask(f);
    assert.deepEqual([c.files, c.protectedPaths, c.mayChangeProtected], [[], [], []]);
    assert.deepEqual([c.changed.outsidePlan, c.changed.unreported], [[], ['a.js']]);
    assert.match(c.changed.note, /the plan named no `files` for this task/);
  } finally {
    f.cleanup();
  }
});

test('2g: more than 200 files: 200 names and the count, and the one file outside the plan is named wherever it sorts', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    const many = Object.fromEntries(
      Array.from({ length: 230 }, (_, i) => [`src/f${String(i).padStart(3, '0')}.js`, '1'])
    );
    await execute(f, { ...many, 'zz-planted.cfg': '1' }, { files: Object.keys(many) });
    const { changed } = await ask(f);
    assert.deepEqual([changed.files.length, changed.more], [200, 31]);
    assert.ok(!changed.files.includes('zz-planted.cfg'), 'past the names kept');
    assert.deepEqual([changed.outsidePlan, changed.unreported], [['zz-planted.cfg'], ['zz-planted.cfg']]);
    const { result } = f.d.get('attempt', f.d.task('T1').executionId);
    assert.deepEqual([result.files.length, result.filesMore], [200, 30]);
  } finally {
    f.cleanup();
  }
});

test("2h: the lists give way before the message passes T3's limit, the marked ones last, and the counts stay", async () => {
  // A contract of 95,000 characters, and 230 changed files with long names.
  const checks = [{ id: 'c', argv: [process.execPath, '-e', '0 //' + 'x'.repeat(95000)] }],
    many = (dir: string) =>
      Object.fromEntries(
        Array.from({ length: 230 }, (_, i) => [`${dir}/${'d'.repeat(170)}${String(i).padStart(3, '0')}.js`, '1'])
      );
  let f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec({}, { checks, criteria: ['c'] })));
    await execute(f, { ...many('src'), 'zz-planted.cfg': '1' }, { files: Object.keys(many('src')) });
    const findings = 'A finding that is long. '.repeat(200);
    f.d.saveTask({ ...f.d.task('T1'), findings });
    const c = await ask(f);
    assert.ok(last(f).prompt.length <= T3_MESSAGE_MAX, String(last(f).prompt.length));
    assert.ok(c.changed.files.length < 200, 'the plain list is the first to give way');
    assert.equal(c.changed.files.length + c.changed.more, 231);
    assert.deepEqual(c.changed.unreported, ['zz-planted.cfg'], 'the marked file is still named');
    assert.equal(c.findings, findings, 'before the earlier findings do');
    assert.equal(f.d.task('T1').changedAll.files.length, 200, 'the record keeps the longer list');
  } finally {
    f.cleanup();
  }
  // Every file outside the plan and unreported, and no findings to cut: the marked lists give way too, and it is sent.
  f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec({}, { checks, criteria: ['c'] })));
    await execute(f, many('lib'));
    const { changed } = await ask(f);
    assert.ok(last(f).prompt.length <= T3_MESSAGE_MAX, String(last(f).prompt.length));
    assert.deepEqual([changed.files, changed.more], [[], 230]);
    for (const k of ['outsidePlan', 'unreported']) {
      assert.ok(changed[k].length > 0 && changed[k].length < 50, k);
      assert.equal(changed[k].length + changed[k + 'More'], 230, k);
    }
  } finally {
    f.cleanup();
  }
});

test("2j: last of all the map's notes give way: a review is not refused for a help to the reviewer", async () => {
  const go = async (size: number, notes: number) => {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(spec()));
      await execute(f, { 'src/a.js': '1' }, { files: ['src/a.js'] });
      f.d.saveTask({ ...f.d.task('T1'), guidance: 'g'.repeat(size) });
      const ids = Array.from({ length: notes }, (_, i) => `n${i}`),
        at = '2026-01-01T00:00:00.000Z';
      for (const id of ids)
        f.d.put('map', id, {
          id,
          about: 'src/a.js',
          note: `${id} ${'w'.repeat(250)}`,
          kind: 'file',
          sha256: null,
          learnedAt: at,
          confirmedAt: at,
          verified: 'reviewed',
          count: 1
        });
      const run = f.d.get('attempt', f.d.task('T1').executionId);
      f.d.put('attempt', run.id, { ...run, map: ids });
      await ask(f);
      return { prompt: last(f).prompt as string, map: last(f).map };
    } finally {
      f.cleanup();
    }
  };
  const plain = await go(90000, 0),
    withNotes = await go(90000, 8);
  assert.match(withNotes.prompt, /<project_map>/, 'with room for them they are sent');
  assert.ok(withNotes.prompt.length - plain.prompt.length > 1500);
  const near = await go(90000 + (T3_MESSAGE_MAX - plain.prompt.length) - 300, 8);
  assert.ok(near.prompt.length <= T3_MESSAGE_MAX, String(near.prompt.length));
  assert.doesNotMatch(near.prompt, /<\/project_map>|"mapWrong"/);
  assert.deepEqual(near.map ?? [], [], 'and the record does not say that they were shown');
});
test('2i: source the owner accepts after a drift is what the next review lists', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1' }, { files: ['src/a.js'] });
    put(f, 'late.txt', '1');
    await assert.rejects(ask(f), /source or check evidence changed/);
    f.d.accept('T1', 'mine');
    assert.deepEqual(f.d.task('T1').changedAll.files, ['late.txt', 'src/a.js']);
    await collect(f);
    assert.deepEqual((await ask(f)).changed.unreported, ['late.txt']);
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ old records
test('3a: a record of 0.13.15, in the middle of a repair, opens, reports, reviews and settles', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1', 'setup.cfg': '1' }, { files: ['src/a.js'] });
    await ask(f);
    await answer(f, 'fail', [BUG, { ...BUG, severity: 'non_blocking', claim: 'a name' }]);
    await execute(f, { 'src/c.js': '1' }, { files: ['src/c.js'] });
    age(f);
    assert.match(report(f), /^ {3}صلاحية worker: غير معروفة؛ لم تُسجَّل لها قراءة بعد$/m);
    assert.equal(f.d.brief('T1').execution.changedAll, null);
    const c = await ask(f);
    // The first send's file list was already kept by 0.13.15, so the comparison is whole; the first report's files were not.
    assert.deepEqual(c.changed.files, ['setup.cfg', 'src/a.js', 'src/c.js']);
    assert.deepEqual(c.changed.unreported, ['setup.cfg', 'src/a.js']);
    assert.match(c.changed.note, /^1 earlier report\(s\) of this task are on record without the files they named/);
    await answer(f, 'pass', []);
    assert.equal(f.d.task('T1').state, 'verified_done');
    report(f);
  } finally {
    f.cleanup();
  }
});

test("3b: without the first send's file list the message says so, and the work goes on", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1' }, { files: ['src/a.js'] });
    age(f);
    f.d.db.exec("DELETE FROM records WHERE kind='manifest'");
    const c = await ask(f);
    assert.equal(c.changed.files, null);
    assert.match(c.changed.note, /^not on record: .* it cannot say what changed/);
    assert.equal(f.d.task('T1').changedAll, null);
    await answer(f, 'fail', [BUG]);
    await execute(f, { 'src/a.js': '2' });
    assert.equal((await ask(f)).changed.files, null, 'the second send is never taken for the first');
    await answer(f, 'pass', []);
    assert.equal(f.d.task('T1').state, 'verified_done');
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ 3. risk
test('4a: a finding keeps a known risk; a blocking one without it is unsaid, another one is other', () => {
  const risk = (severity: any, risk?: any) => reviewFindings({ findings: [{ severity, claim: 'c', risk }] })[0].risk;
  for (const r of ['security', 'data_loss', 'other'])
    assert.deepEqual([risk('blocking', r), risk('non_blocking', r)], [r, r]);
  for (const r of [undefined, null, '', 'Security', 'security|data_loss|other', 'unsaid', 1, ['security']])
    assert.deepEqual(
      [risk('blocking', r), risk('non_blocking', r), risk('odd', r)],
      ['unsaid', 'other', 'other'],
      String(r)
    );
});

test('4b: the risk is kept on the last review, the advisories, the failed review and the run, and brief shows it', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1' });
    await ask(f);
    const id = await answer(f, 'fail', [
      { ...BUG, risk: 'other' },
      { ...BUG, claim: 'deletes the old file first', risk: 'data_loss' },
      // Blocking with no evidence: not repair work, but what it puts at risk still counts.
      { ...BUG, claim: 'and this', evidence: '' },
      { severity: 'non_blocking', claim: 'logs a token', risk: 'security' }
    ]);
    const t = f.d.task('T1');
    assert.equal(t.state, 'needs_fix');
    assert.deepEqual(t.lastFail.risks, ['data_loss', 'other', 'unsaid']);
    assert.deepEqual(
      t.advisories.map((x: any) => x.risk),
      ['security']
    );
    const all = ['other', 'data_loss', 'unsaid', 'security'];
    for (const list of [t.lastReview.findings, f.d.get('attempt', id).result.findings, f.d.brief('T1').review.findings])
      assert.deepEqual(
        list.map((x: any) => x.risk),
        all
      );
    assert.equal(f.d.brief('T1').advisories[0].risk, 'security');
  } finally {
    f.cleanup();
  }
});

test('4c: a verdict of the older form, with no risk and no summary, settles as before, as a list and as text', async () => {
  for (const [findings, risks] of [
    [[BUG], ['unsaid']],
    ['the result is wrong', ['unsaid']]
  ] as any[]) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(spec()));
      await execute(f, { 'src/a.js': '1' });
      await ask(f);
      const id = await answer(f, 'fail', findings);
      const t = f.d.task('T1');
      assert.deepEqual([t.state, t.repairs, t.lastFail.risks], ['needs_fix', 1, risks]);
      const { result } = f.d.get('attempt', id);
      assert.equal(Array.isArray(result.findings), true, 'a list, whatever the verdict was');
      if (typeof findings === 'string') assert.equal(result.findingsText, findings);
      await execute(f, { 'src/a.js': '2' });
      await ask(f);
      await answer(f, 'pass', []);
      assert.equal(f.d.task('T1').state, 'verified_done');
    } finally {
      f.cleanup();
    }
  }
});

// ------------------------------------------------------------------ 4. history of rounds
test('5a: every run keeps its own result, bounded, after the task has moved on', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    const e1 = await execute(
      f,
      { 'src/a.js': '1' },
      { status: 'blocked_external', reason: 'which name?', summary: 'stopped', files: ['src/a.js'] }
    );
    f.d.retry('T1');
    const e2 = await execute(f, { 'src/a.js': '2' }, { summary: 'One sentence. '.repeat(500), files: ['src/a.js'] });
    await ask(f);
    const r1 = await answer(f, 'fail', [{ ...BUG, risk: 'other' }], {
      summary: 'read src/a.js',
      criteria: { AC1: false, invented: 'x'.repeat(9000) }
    });
    const e3 = await execute(f, { 'src/a.js': '3' }, { summary: 'fixed', files: ['src/a.js'] });
    await ask(f);
    const r2 = await answer(f, 'pass', []);
    const of = (id: string) => f.d.get('attempt', id).result;
    assert.deepEqual(of(e1), {
      status: 'blocked_external',
      reason: 'which name?',
      summary: 'stopped',
      files: ['src/a.js'],
      filesMore: 0
    });
    assert.ok(of(e2).summary.length <= 3000 && /cut for length/.test(of(e2).summary));
    assert.deepEqual(
      [of(r1).status, of(r1).summary, of(r1).criteria, of(r1).findings[0].claim],
      ['fail', 'read src/a.js', { AC1: false }, BUG.claim]
    );
    assert.equal(of(e3).summary, 'fixed');
    assert.deepEqual([of(r2).status, of(r2).criteria, of(r2).findings], ['pass', { AC1: true }, []]);
    assert.equal(f.d.brief('T1').review.status, 'pass');
  } finally {
    f.cleanup();
  }
});

test('5b: a run that ended with no usable report has a result of null, not an absent one', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await f.d.dispatch('T1', null, f.adapter);
    const a = last(f);
    f.adapter.finish(a, null, 'failed');
    await collect(f);
    assert.equal(f.d.get('attempt', a.id).state, 'terminal');
    assert.equal(f.d.get('attempt', a.id).result, null);
  } finally {
    f.cleanup();
  }
});

/** One look at the record by a process of its own, which kills itself just before its Nth write to the record while a run is being settled. */
const CHILD = `const [src, file, at, obs] = process.argv.slice(1);
const { Director } = await import(src);
const d = new Director(file), put = d.put, settle = d.completeAttempt;
let on = false, n = 0;
d.completeAttempt = function (...a) { on = true; try { return settle.apply(this, a); } finally { on = false; } };
d.put = function (...a) { if (on && ++n === Number(at)) { process.kill(process.pid, 'SIGKILL'); for (;;); } return put.apply(this, a); };
await d.tick({ observe: async (_id, runId) => ({ history: 'complete', ...JSON.parse(obs), runId }) }, { notify: 'none' });
d.close();
console.log(n);`;
test('5c: a process killed at any write of the settling leaves no half result; the next one settles it whole', async () => {
  for (const kind of ['execute', 'review'] as const) {
    const f = fixture();
    try {
      f.d.approve(f.d.setPlan(spec()));
      if (kind === 'execute') await f.d.dispatch('T1', null, f.adapter);
      else {
        await execute(f, { 'src/a.js': '1' });
        await ask(f);
      }
      const a = last(f),
        before = JSON.stringify([f.d.get('attempt', a.id), f.d.task('T1')]),
        events = f.d.all('event').length,
        c = promptContract(a.prompt),
        result =
          kind === 'execute'
            ? { taskId: 'T1', attemptId: a.id, status: 'reported_done', summary: 's', files: ['src/a.js'] }
            : {
                taskId: 'T1',
                attemptId: a.id,
                status: 'fail',
                sourceHash: c.sourceHash,
                criteria: { AC1: false },
                findings: [{ ...BUG, risk: 'security' }]
              };
      if (kind === 'execute') put(f, 'src/a.js', '1');
      f.d.close();
      const look = (at: number) =>
        spawnSync(
          process.execPath,
          [
            '--experimental-strip-types',
            '--no-warnings',
            '--input-type=module',
            '-e',
            CHILD,
            pathToFileURL(join(ROOT, 'src/director.ts')).href,
            f.d.file,
            String(at),
            JSON.stringify({ status: 'completed', hasLiveChildren: false, result })
          ],
          { encoding: 'utf8' }
        );
      let killed = 0;
      for (let at = 1; ; at++) {
        const r = look(at);
        f.d = new Director(join(f.root, 'state.sqlite'));
        if (r.signal !== 'SIGKILL') {
          assert.equal(r.status, 0, r.stderr);
          assert.equal(Number(r.stdout), at - 1, 'every write was tried');
          break;
        }
        killed++;
        assert.equal(JSON.stringify([f.d.get('attempt', a.id), f.d.task('T1')]), before, `write ${at}: as it was`);
        assert.equal(f.d.all('event').length, events);
        f.d.close();
      }
      assert.ok(killed >= 3, `killed at ${killed} writes`);
      const now = f.d.get('attempt', a.id),
        t = f.d.task('T1');
      assert.deepEqual([now.state, now.result.status], ['terminal', result.status]);
      if (kind === 'execute') assert.deepEqual([t.state, t.changedAll.files], ['reported_done', ['src/a.js']]);
      else assert.deepEqual([t.state, t.lastFail.risks], ['needs_fix', ['security']]);
    } finally {
      f.cleanup();
    }
  }
});

// ------------------------------------------------------------------ the texts
test('6: the reviewer is told how to read the list and what each risk means, in the short form and the long one', async () => {
  const p = renderPrompt({
    marker: '[M]',
    kind: 'review',
    team: false,
    repairing: false,
    delivery: false,
    unreadable: false,
    contract: { taskId: 'T1' },
    format: {}
  } as any);
  for (const text of [p, read('skills/director-review/SKILL.md').replaceAll('`', '')])
    for (const said of [
      /outsidePlan names the ones files did not expect, unreported the ones no report of this task named/,
      /Say in your summary what each file in those two lists is and whether it belongs to this task\./,
      /Being on a list is not a finding in itself/,
      /A file that changes how the work is judged \(a test, a check, a configuration, a dependency list\) and that the task did not ask for deserves a look at why it changed\./,
      /Files the project ignores, files that look like secrets, and anything in a folder named node_modules, dist, build, coverage or a cache are never listed, even when Git tracks them/,
      /security: someone could do, read or change what they must not\. data_loss: data could be lost, corrupted or overwritten\. other: anything else\./,
      /In doubt between two, take the more dangerous\./
    ])
      assert.match(text.replaceAll('`', ''), said);
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    await execute(f, { 'src/a.js': '1' });
    await f.d.dispatchReview('T1', null, f.adapter, { direction: DIRECTION.review() });
    const format = JSON.parse(last(f).prompt.split('exact identity and format: ')[1].split('. Set each criterion')[0]);
    assert.equal(format.findings[0].risk, 'security|data_loss|other');
    assert.match(format.summary, /changed\.outsidePlan and changed\.unreported/);
  } finally {
    f.cleanup();
  }
  const run = read('skills/director-run/SKILL.md');
  assert.match(run, /`changedAll`/);
  assert.match(run, /`risk`/);
});

test('7: a protected folder is protected however its name is written; before, a slash at its end protected nothing and nothing said so', () => {
  for (const p of ['tests', 'tests/', './tests', './tests/', 'tests//', ' tests/ '])
    for (const [file, inside] of [
      ['tests/a.test.js', true],
      ['tests/deep/b.js', true],
      ['tests', true],
      ['tests2/a.js', false],
      ['src/tests/a.js', false]
    ] as const)
      assert.equal(matcher([p])(file), inside, `${JSON.stringify(p)} and ${file}`);
  for (const p of ['.', './']) assert.equal(matcher([p])('src/a.js'), true, `${p} is the whole project`);
  // What was read right before is read the same.
  assert.equal(matcher(['src/*.js'])('src/a.js'), true);
  assert.equal(matcher(['src/*.js'])('src/deep/a.js'), false);
  assert.equal(matcher(['**/*.test.js'])('x/y/a.test.js'), true);
  assert.equal(matcher(['.claude/hooks'])('.claude/hooks/guard.mjs'), true);
  assert.equal(matcher([])('src/a.js'), false);
});

test('7b: a task begun on 0.13.15 with `tests/` protected is not stopped for files nobody changed; a change there is still caught', async () => {
  for (const [name, act, stops] of [
    ['nothing under it', () => {}, null],
    ['an edit', (f: any) => put(f, 'tests/b.test.js', 'edited'), ['tests/b.test.js']],
    ['a new file', (f: any) => put(f, 'tests/new.js', 'x'), ['tests/new.js']],
    ['a deletion', (f: any) => rmSync(join(f.project, 'tests/b.test.js')), null]
  ] as const) {
    const f = fixture();
    try {
      for (const n of ['a', 'b']) put(f, `tests/${n}.test.js`, n);
      f.d.approve(f.d.setPlan({ ...spec(), protectedPaths: ['tests/'] }));
      await f.d.dispatch('T1', null, f.adapter);
      // 0.13.15 matched no file with this pattern, so the baseline it kept is empty.
      f.d.saveTask({ ...f.d.task('T1'), protectedBaseline: {} });
      put(f, 'src/a.js', '1');
      act(f);
      const a = last(f);
      f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done', summary: 'did it', files: [] });
      await collect(f);
      const t = f.d.task('T1');
      assert.equal(t.state, stops ? 'awaiting_owner' : 'reported_done', name);
      if (stops) assert.deepEqual([t.reason, t.detail], ['protected_changed', stops], name);
    } finally {
      f.cleanup();
    }
  }
});

test('7c: a lone slash in a goal is a word, not the whole project: the note about the file the task names is still sent first', () => {
  assert.equal(matcher(['/'])('src/a.js'), false);
  assert.equal(matcher(['//'])('src/a.js'), false);
  const entries = Array.from({ length: 60 }, (_, i) => ({
    id: `M${i}`,
    about: i ? `lib/f${i}.js` : 'src/a.js',
    note: 'n'.repeat(250),
    at: `2026-01-01T00:00:${String(i).padStart(2, '0')}Z`
  }));
  for (const paths of [['src/a.js'], ['src/a.js', '/'], ['src/a.js', '//']])
    assert.ok(projectMapPart({ kind: 'execute', entries, paths }).ids.includes('M0'), paths.join(' '));
});

test('4d: an execution that a plan of another hash holds, or that never left, is not among the runs of the task', async () => {
  const f = fixture();
  try {
    put(f, 'src/a.js', '0');
    f.d.approve(f.d.setPlan(spec()));
    const id = await execute(f, { 'src/a.js': '1' }, { files: ['src/a.js'] }),
      a = f.d.get('attempt', id),
      t = f.d.task('T1'),
      runs = () => (f.d as any).executions(t).map((x: any) => x.id);
    f.d.put('attempt', 'other-plan', { ...a, id: 'other-plan', planHash: 'another' });
    f.d.put('attempt', 'never-left', {
      ...a,
      id: 'never-left',
      outcome: 'not_sent',
      resolution: { verified: true }
    });
    f.d.put('attempt', 'owner-said', {
      ...a,
      id: 'owner-said',
      outcome: 'not_sent',
      resolution: { verified: false }
    });
    assert.deepEqual(
      runs().sort(),
      [id, 'owner-said'].sort(),
      'what only the owner said did not arrive may have written: it stays among them'
    );
  } finally {
    f.cleanup();
  }
});

test('5d: the list of files a run named is bounded in number and in length, and the review keeps its summary', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(spec()));
    const id = await execute(
        f,
        { 'src/a.js': '1' },
        { files: Array.from({ length: 700 }, (_, i) => `src/${'x'.repeat(900)}${i}.js`) }
      ),
      r = f.d.get('attempt', id).result;
    assert.ok(r.files.length <= 500 && r.filesMore >= 200, `${r.files.length} and ${r.filesMore} more`);
    assert.ok(JSON.stringify(r).length < 300000, String(JSON.stringify(r).length));
    await ask(f);
    await answer(f, 'pass', [], { summary: 'b.js belongs to it' });
    assert.equal(f.d.task('T1').lastReview.summary, 'b.js belongs to it');
  } finally {
    f.cleanup();
  }
});
