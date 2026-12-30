// v0.11.0: the prompts (docs/DESIGN-0.11.0.md). T1 the manager's forms, T2 the engine holds them and the three task fields, T3 the check
// results attached to a review, T4 the engine's own text in parts, and the small items (the GitHub email warning, GH007, no remote in a
// branch delivery). Self-contained: it reads prompts by their parts, so it runs unchanged against the 0.10.2 baseline (where it fails).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readFileSync,
  writeFileSync,
  rmSync,
  realpathSync,
  existsSync,
  readdirSync,
  mkdirSync,
  chmodSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../src/director.ts';
import * as G from '../src/delivery.ts';
import { guardTask } from '../src/guard.ts';
import { fixture, plan } from './helpers.ts';
import { labFixture, task as ltask, spec as lspec, sendWork, prs, opts } from './delivery-lab.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const TAGS = [
  'role',
  'rules',
  'task',
  'manager_guidance',
  'manager_direction',
  'check_results',
  'project_map',
  'protocol',
  'report_format'
];
/** The parts of a prompt, by tag, in the order they came. */
function parts(prompt: string): { order: string[]; [tag: string]: any } {
  const out: any = { order: [] };
  let cur: string | null = null,
    buf: string[] = [];
  for (const l of prompt.split('\n').slice(1)) {
    const open = /^<([a-z_]+)>$/.exec(l),
      close = /^<\/([a-z_]+)>$/.exec(l);
    if (!cur && open) {
      cur = open[1];
      buf = [];
      continue;
    }
    if (cur && close && close[1] === cur) {
      out[cur] = buf.join('\n');
      out.order.push(cur);
      cur = null;
      continue;
    }
    if (cur) buf.push(l);
  }
  return out;
}
const contractOf = (prompt: string) => JSON.parse(parts(prompt).task);
const sent = (f: any) => f.adapter.sends.filter((s: any) => s.threadId !== 'manager');
const lastPrompt = (f: any) => sent(f).at(-1).prompt as string;
const collect = (f: any) => f.d.tick(f.adapter, { collect: true, notify: 'none' });
const done = (f: any, extra: any = {}) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', summary: 'did it', ...extra });
  return collect(f);
};
const verdict = (f: any, pass: boolean) => {
  const a = f.d.all('attempt').at(-1),
    c = contractOf(a.prompt);
  f.adapter.finish(
    a,
    pass
      ? {
          taskId: c.taskId,
          attemptId: c.attemptId,
          status: 'pass',
          sourceHash: c.sourceHash,
          criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
          findings: []
        }
      : {
          taskId: c.taskId,
          attemptId: c.attemptId,
          status: 'fail',
          sourceHash: c.sourceHash,
          criteria: Object.fromEntries(c.criteria.map((k: string) => [k, false])),
          findings: [
            {
              severity: 'blocking',
              criterion: c.criteria[0],
              claim: 'the empty input returns the previous value',
              evidence: 'src/a.ts:12',
              challenge: 'ran it'
            }
          ]
        }
  );
  return collect(f);
};
/** The end of the stdout part of the first check's section: its whole output when the check wrote to stdout alone (v0.11.3, F4). */
const stdoutEnd = (section: string) => {
  const body = section.slice(section.indexOf('\n', section.indexOf('] argv=')) + 1);
  return body.includes('stdout (end):\n') ? body.split('stdout (end):\n')[1].split('\nstderr (end):\n')[0] : body;
};
const rows = (f: any) => JSON.stringify(f.d.db.prepare('SELECT kind,id,value FROM records ORDER BY kind,id').all());
function start(f: any, edit: (p: any) => void = () => {}) {
  const p: any = plan(1);
  edit(p);
  f.d.approve(f.d.setPlan(p));
}

// One complete direction per form, as a manager writes it.
const FORM: Record<string, string> = {
  first:
    'Since the last task: nothing; this is the first task.\nFocus: the parser.\nWatch: empty input.\nDone when: AC1 passes.',
  repair:
    'Still wrong: AC1 fails on empty input.\nWhy the last attempt missed: it changed the caller, not the parser.\nChange: fix the loop bound in the parser.\nKeep: the public API.',
  review:
    'Judge: AC1, by reading the parser.\nChallenge: would the tests pass without the change?\nEvidence: The director attaches the results of the approved checks on this source hash below.',
  answer: 'Question: which file name should the output use?\nAnswer: out.txt.\nFrom: the plan, criterion AC1.'
};
const LABELS: Record<string, string[]> = {
  first: ['Since the last task', 'Focus', 'Watch', 'Done when'],
  repair: ['Still wrong', 'Why the last attempt missed', 'Change', 'Keep'],
  review: ['Judge', 'Challenge', 'Evidence'],
  answer: ['Question', 'Answer', 'From']
};
const without = (text: string, label: string) =>
  text
    .split('\n')
    .filter(l => !l.startsWith(label + ':'))
    .join('\n');
const emptied = (text: string, label: string) =>
  text
    .split('\n')
    .map(l => (l.startsWith(label + ':') ? label + ':   ' : l))
    .join('\n');

/** A task brought to the state in which a direction of `form` is due. Returns the send to make. */
async function at(form: string, f: any): Promise<(dir?: string) => Promise<any>> {
  const execute = (d?: string) => f.d.dispatch('T1', null, f.adapter, d === undefined ? {} : { direction: d });
  if (form === 'first') {
    start(f);
    return execute;
  }
  if (form === 'repair') {
    start(f, p => {
      p.tasks[0].checks = [
        { id: 'AC1', argv: [process.execPath, '-e', "console.error('EXPECTED 42 GOT 41');process.exit(3)"] }
      ];
    });
    await execute();
    await done(f);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    return execute;
  }
  if (form === 'review') {
    start(f);
    await execute();
    await done(f);
    assert.equal(f.d.task('T1').state, 'reported_done');
    return (d?: string) => f.d.dispatchReview('T1', null, f.adapter, d === undefined ? {} : { direction: d });
  }
  start(f);
  await execute();
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, {
    taskId: 'T1',
    attemptId: a.id,
    status: 'blocked_external',
    reason: 'Which file name should the output use?'
  });
  await collect(f);
  assert.equal(f.d.task('T1').state, 'blocked_external');
  f.d.retry('T1');
  return execute;
}

// ------------------------------------------------------------------ T2: the engine holds the form
for (const form of ['first', 'repair', 'review', 'answer']) {
  test(`T2: the ${form} form is accepted complete, and refused before anything is recorded when a label is missing or a slot is empty`, async () => {
    for (const bad of [
      ...LABELS[form].map(l => ({ text: without(FORM[form], l), missing: l })),
      ...LABELS[form].map(l => ({ text: emptied(FORM[form], l), empty: l }))
    ]) {
      const f = fixture();
      try {
        const send = await at(form, f),
          before = rows(f),
          sends = f.adapter.sends.length;
        await assert.rejects(
          send(bad.text),
          (e: any) => {
            assert.match(e.message, new RegExp(`the ${form} form`));
            assert.match(e.message, new RegExp(`prompts/direction-${form}\\.md`));
            if ('missing' in bad) assert.match(e.message, new RegExp(`missing: [^;]*${bad.missing}:`));
            else assert.match(e.message, new RegExp(`empty: [^;]*${bad.empty}:`));
            assert.match(e.message, /Nothing was recorded or sent/);
            return true;
          },
          JSON.stringify(bad)
        );
        assert.equal(rows(f), before, 'nothing recorded: no attempt, no event, no owner stop');
        assert.equal(f.adapter.sends.length, sends, 'nothing sent');
        assert.ok(
          !f.d.all('inbox').some((e: any) => e.type === 'needs_owner'),
          'a refused direction is never an owner stop'
        );
        const a = await send(FORM[form]);
        assert.equal(a.state, 'running');
        assert.match(lastPrompt(f), new RegExp(FORM[form].split('\n')[1].replace(/[.?()]/g, '\\$&')));
      } finally {
        f.cleanup();
      }
    }
  });
}

test('T2: the form is chosen from the state: first, repair after failed checks, repair after review findings, review, answer after a question', async () => {
  const forms = ['first', 'repair', 'review', 'answer'];
  for (const due of forms) {
    const f = fixture();
    try {
      const send = await at(due, f);
      for (const other of forms.filter(x => x !== due))
        await assert.rejects(send(FORM[other]), new RegExp(`the ${due} form`), `${due} is due, ${other} was written`);
      await send(FORM[due]);
      assert.equal(D.directionKind?.({ state: 'ready' }, 'execute'), 'first');
    } finally {
      f.cleanup();
    }
  }
  // Repair after a review's blocking finding (not failed checks): the same form.
  const f = fixture();
  try {
    start(f);
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter);
    await verdict(f, false);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    assert.equal(f.d.task('T1').lastFail.by, 'review');
    await assert.rejects(f.d.dispatch('T1', null, f.adapter, { direction: FORM.first }), /the repair form/);
    await f.d.dispatch('T1', null, f.adapter, { direction: FORM.repair });
    assert.match(lastPrompt(f), /Repair protocol:/);
    assert.match(contractOf(lastPrompt(f)).findings, /empty input returns the previous value/);
  } finally {
    f.cleanup();
  }
  // A quota stop is not a question: the retry is a first send. And the question's mark is gone once the answer is sent.
  const g = fixture();
  try {
    start(g);
    await g.d.dispatch('T1', null, g.adapter);
    let a = g.d.all('attempt').at(-1);
    g.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'blocked_external', reason: 'quota' });
    await collect(g);
    g.d.retry('T1');
    assert.equal(g.d.task('T1').pendingQuestion ?? null, null);
    await g.d.dispatch('T1', null, g.adapter, { direction: FORM.first });
    a = g.d.all('attempt').at(-1);
    g.adapter.finish(a, {
      taskId: 'T1',
      attemptId: a.id,
      status: 'blocked_external',
      reason: 'May I overwrite out.txt?'
    });
    await collect(g);
    assert.deepEqual(g.d.task('T1').pendingQuestion, { attemptId: a.id, reason: 'May I overwrite out.txt?' });
    assert.equal(g.d.brief('T1').directionForm?.kind, 'answer');
    g.d.retry('T1');
    await g.d.dispatch('T1', null, g.adapter, { direction: FORM.answer });
    assert.equal(g.d.task('T1').pendingQuestion, null);
  } finally {
    g.cleanup();
  }
});

test('T2: a send without a direction still works for every kind; the 6000-character cap stays; markdown around a label is read', async () => {
  for (const form of ['first', 'repair', 'review', 'answer']) {
    const f = fixture();
    try {
      const send = await at(form, f);
      const a = await send();
      assert.equal(a.state, 'running');
      assert.equal(parts(lastPrompt(f)).manager_direction, undefined);
    } finally {
      f.cleanup();
    }
  }
  const f = fixture();
  try {
    start(f);
    await assert.rejects(
      f.d.dispatch('T1', null, f.adapter, { direction: FORM.first + '\n' + 'x'.repeat(6000) }),
      /6000/
    );
    await f.d.dispatch('T1', null, f.adapter, {
      direction: '## Since the last task:\nnothing\n**Focus:** the parser\n- Watch: empty input\nDONE WHEN: AC1'
    });
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ T2: the three task fields
const FIELDS = {
  guidance: 'GUIDANCE-TEXT: use only tests/parse.test.js locally.',
  rule: 'RULE-TEXT: the same input gives the same output.',
  eventually: 'EVENTUALLY-TEXT: none'
};

test('T2: guidance reaches the coordinator and the reviewer in its own part; rule and eventually are in the task contract', async () => {
  const f = fixture();
  try {
    start(f, p => Object.assign(p.tasks[0], FIELDS));
    await f.d.dispatch('T1', null, f.adapter);
    let p = parts(lastPrompt(f)),
      c = contractOf(lastPrompt(f));
    assert.match(p.manager_guidance, /GUIDANCE-TEXT/);
    assert.match(p.manager_guidance, /cannot widen or remove scope, permissions, criteria or checks/);
    assert.equal(c.rule, FIELDS.rule);
    assert.equal(c.eventually, FIELDS.eventually);
    assert.equal(c.guidance, undefined, 'guidance is its own part, not data');
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter);
    p = parts(lastPrompt(f));
    c = contractOf(lastPrompt(f));
    assert.match(p.manager_guidance, /GUIDANCE-TEXT/);
    assert.equal(c.rule, FIELDS.rule);
    assert.equal(c.eventually, FIELDS.eventually);
    const shown = D.describePlan(f.d.get('plan').spec, f.d.get('plan').hash);
    assert.match(shown, /\n {4}guidance \(to the agents; not published\): GUIDANCE-TEXT/);
    assert.match(shown, /\n {4}rule: RULE-TEXT/);
    assert.match(shown, /\n {4}eventually: EVENTUALLY-TEXT/);
    for (const [k, v] of [
      ['guidance', ''],
      ['rule', ' '],
      ['eventually', 7],
      ['guidance', 'x'.repeat(4001)],
      ['rule', 'x'.repeat(2001)]
    ] as any[])
      assert.throws(
        () => f.d.normalize({ ...plan(1), tasks: [{ ...plan(1).tasks[0], [k]: v }] } as any),
        new RegExp(`invalid ${k} in T1`),
        `${k}=${JSON.stringify(v).slice(0, 20)}`
      );
  } finally {
    f.cleanup();
  }
});

test('T2: guidance is never in a commit message or the pull request body; rule and eventually are in the body next to their task', async () => {
  const x = labFixture();
  try {
    const h = x.d.setPlan(
      lspec('fields', [ltask('T1', [], FIELDS), ltask('T2', ['T1'], { rule: 'none' })], { mode: 'pr', base: 'main' })
    );
    x.d.approve(h);
    for (const id of ['T1', 'T2']) {
      await sendWork(x, id, { [`${id}.txt`]: id });
      await x.d.tick(x.adapter, opts);
      await x.d.dispatchReview(id, 'review', x.adapter);
      verdictLab(x, id);
      await x.d.tick(x.adapter, opts);
    }
    assert.ok(x.d.currentTasks().every((t: any) => t.state === 'verified_done'));
    const branch = x.d.deliveryStatus().branch,
      log = x.git('log', '--format=%B', `main..${branch}`);
    assert.match(log, /Director-Task: T1/);
    assert.doesNotMatch(log, /GUIDANCE-TEXT/, 'guidance is not in any commit message');
    const body = prs(x.root)[0].body;
    assert.doesNotMatch(body, /GUIDANCE-TEXT/, 'nor in the pull request body');
    assert.match(
      body,
      /### T1: work T1\n(?:- [^\n]*\n)*- Rule: RULE-TEXT: the same input gives the same output\.\n- Eventually: EVENTUALLY-TEXT: none\n/
    );
    assert.match(body, /### T2: work T2\n(?:- [^\n]*\n)*- Rule: none\n/);
    assert.doesNotMatch(body.split('### T2')[1], /Eventually:/);
    assert.doesNotMatch(x.d.prBody(), /GUIDANCE-TEXT/);
  } finally {
    x.cleanup();
  }
});
function verdictLab(x: any, id: string) {
  const a = x.d.all('attempt').at(-1),
    c = contractOf(x.adapter.sends.at(-1).prompt);
  x.adapter.finish(a, {
    taskId: id,
    attemptId: a.id,
    status: 'pass',
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
    findings: []
  });
}

test('T2: a plan without the fields hashes exactly as on 0.10.2; with them it is another plan', () => {
  const spec = JSON.parse(readFileSync(join(ROOT, 'tests', 'fixtures', 'v0.11.0', 'plan-pr.json'), 'utf8')),
    d = new D.Director(':memory:');
  try {
    // Computed by the untouched 0.10.2 engine for this very file (a plan a live manager wrote): /home/claude/scratch/logs/v0110/01-baseline-plan-hash.log
    assert.equal(
      D.digest(d.normalize(structuredClone(spec))),
      '9ba812fecfcd4f3db9c2f74ee752fcbb21baf070a40758e627c4fac7ba074d4e'
    );
    for (const k of ['guidance', 'rule', 'eventually']) {
      const s = structuredClone(spec);
      s.tasks[0][k] = 'none';
      assert.notEqual(D.digest(d.normalize(s)), '9ba812fecfcd4f3db9c2f74ee752fcbb21baf070a40758e627c4fac7ba074d4e', k);
    }
  } finally {
    d.close();
  }
});

test('T2: the summary warns once for every task without a rule; not when all have one, and the guard task does not cause it', () => {
  const t = (id: string, over: any = {}) => ({
    id,
    goal: 'g ' + id,
    criteria: ['c'],
    checks: [{ id: 'c', argv: ['node', '-e', '0'] }],
    ...over
  });
  const show = (tasks: any[]) =>
    D.describePlan(
      {
        title: 'p',
        maxRuns: 99,
        maxRepairs: 2,
        protectedPaths: ['tests'],
        readiness: { summary: 'nothing needed', items: [] },
        tasks
      },
      'h'.repeat(64)
    );
  const warn = /WARNING: the rule question has no recorded answer for ([^;\n]*); "none" is an answer/;
  assert.equal(warn.exec(show([t('T1'), t('T2', { rule: 'none' }), t('T3')]))?.[1], 'T1, T3');
  assert.equal(show([t('T1'), t('T3')]).match(new RegExp(warn.source, 'g'))?.length, 1, 'one line for the whole plan');
  assert.doesNotMatch(show([t('T1', { rule: 'none' }), t('T2', { rule: 'x stays y' })]), /rule question/);
  const sg = guardTask(ROOT, 'SG');
  assert.equal(sg.rule, 'none');
  assert.doesNotMatch(
    show([sg, t('T1', { dependsOn: ['SG'], rule: 'none' })]),
    /rule question/,
    'the guard task alone causes no warning'
  );
  assert.equal(warn.exec(show([sg, t('T1', { dependsOn: ['SG'] })]))?.[1], 'T1');
});

// ------------------------------------------------------------------ T3: check results attached to the review
test("T3: the review carries the director's own results on this source hash: id, argv, exit, timeout, ms and the end of the output", async () => {
  const f = fixture();
  try {
    start(f, p => {
      p.tasks[0].checks = [
        {
          id: 'AC1',
          argv: [
            process.execPath,
            '-e',
            "console.log('HEAD LINE');console.log('x'.repeat(30000));console.log('# pass 7')"
          ]
        }
      ];
    });
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter, { direction: FORM.review });
    const prompt = lastPrompt(f),
      p = parts(prompt),
      c = contractOf(prompt),
      e = f.d.get('evidence', f.d.task('T1').checkEvidence);
    assert.ok(p.check_results, 'attached');
    assert.ok(p.check_results.includes(`on sourceHash ${c.sourceHash}`));
    assert.equal(e.sourceHash, c.sourceHash);
    assert.match(p.check_results, /Checks run \(1\): \[AC1\] exit=0 ms=\d+/);
    assert.ok(p.check_results.includes(`[AC1] argv=${JSON.stringify(e.results[0].argv).slice(0, 300)}`));
    // v0.11.3 (F4): the totals end the stdout part. A warning Node writes to stderr (NODE_USE_ENV_PROXY=1, for one) comes after it, rightly.
    assert.match(p.check_results, /exit=0 timedOut=false ms=\d+/);
    assert.match(stdoutEnd(p.check_results), /# pass 7\s*$/, 'the last lines of stdout, with the totals, survive');
    assert.ok(p.check_results.length < 6500, `bounded: ${p.check_results.length}`);
    assert.match(p.protocol, /produced by the director on this sourceHash/);
    assert.match(p.protocol, /evidence for the criteria that have a check/);
    assert.match(p.protocol, /need not re-run a long suite to trust an exit code the director recorded/);
    assert.match(p.protocol, /Judge the remaining criteria by reading the files/);
    assert.deepEqual(p.order, [
      'role',
      'rules',
      'task',
      'manager_direction',
      'check_results',
      'protocol',
      'report_format'
    ]);
  } finally {
    f.cleanup();
  }
});

// v0.11.3 (F4): a check that writes a warning on stderr: the section carries both the totals from stdout and the warning.
test('T3: a warning on stderr does not hide the totals: both are in the section, the totals at the end of the stdout part', async () => {
  const f = fixture();
  try {
    start(f, p => {
      p.tasks[0].checks = [
        {
          id: 'AC1',
          argv: [
            process.execPath,
            '-e',
            "console.log('HEAD LINE');console.log('x'.repeat(30000));console.log('# pass 7');console.error('(node:1) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental')"
          ]
        }
      ];
    });
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter, { direction: FORM.review });
    const r = parts(lastPrompt(f)).check_results;
    assert.match(stdoutEnd(r), /# pass 7\s*$/, 'the totals end the stdout part');
    assert.ok(
      r.split('\nstderr (end):\n')[1]?.includes('(node:1) [UNDICI-EHPA] Warning: EnvHttpProxyAgent is experimental'),
      'and the warning is there, in the stderr part after it'
    );
  } finally {
    f.cleanup();
  }
});

test('T3: bounded in total with many loud checks: every check named, each share capped', async () => {
  const f = fixture(),
    loud = (n: number) => ({
      id: 'AC' + n,
      argv: [process.execPath, '-e', `console.log('START${n}');console.log('y'.repeat(60000));console.log('END${n}')`]
    });
  try {
    start(f, p => {
      p.tasks[0].criteria = ['AC1', 'AC2', 'AC3', 'AC4'];
      p.tasks[0].checks = [1, 2, 3, 4].map(loud);
    });
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter);
    const r = parts(lastPrompt(f)).check_results;
    assert.ok(r.length <= 6000 + 300, `at most 6000 characters of results plus the header: ${r.length}`);
    assert.match(
      r,
      /Checks run \(4\): \[AC1\] exit=0 ms=\d+; \[AC2\] exit=0 ms=\d+; \[AC3\] exit=0 ms=\d+; \[AC4\] exit=0 ms=\d+/
    );
    for (const n of [1, 2, 3, 4]) assert.match(r, new RegExp(`END${n}`), `the end of check ${n}`);
    assert.equal(
      D.checkResultsReport(
        [1, 2, 3].map(n => ({ id: 'C' + n, argv: ['x'], exitCode: 0, ms: 5, stdout: 'z'.repeat(90000) }))
      ).length <= 6000,
      true
    );
  } finally {
    f.cleanup();
  }
});

test('T3: the results are those of this source hash: a failed run before the repair is not attached; evidence about another hash stops the review', async () => {
  const f = fixture();
  try {
    start(f, p => {
      p.tasks[0].checks = [
        {
          id: 'AC1',
          argv: [
            process.execPath,
            '-e',
            "const fs=require('fs');if(!fs.existsSync('ok.txt')){console.log('FIRST'+'-RUN-OUTPUT');process.exit(1)}console.log('SECOND'+'-RUN-OUTPUT')"
          ]
        }
      ];
    });
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    assert.equal(f.d.task('T1').state, 'needs_fix');
    await f.d.dispatch('T1', null, f.adapter, { direction: FORM.repair });
    // Second verification (7 December): a repair is told what failed by the repair protocol; the results part is the reviewer's alone.
    assert.equal(
      parts(lastPrompt(f)).check_results,
      undefined,
      'an execute send, repair included, carries no check_results part'
    );
    writeFileSync(join(f.project, 'ok.txt'), 'ok');
    await done(f);
    assert.equal(f.d.all('evidence').length, 2);
    await f.d.dispatchReview('T1', null, f.adapter);
    const r = parts(lastPrompt(f)).check_results;
    assert.match(r, /SECOND-RUN-OUTPUT/);
    assert.doesNotMatch(r, /FIRST-RUN-OUTPUT/);
  } finally {
    f.cleanup();
  }
  const g = fixture();
  try {
    start(g);
    await g.d.dispatch('T1', null, g.adapter);
    await done(g);
    const id = g.d.task('T1').checkEvidence;
    g.d.put('evidence', id, { ...g.d.get('evidence', id), sourceHash: 'f'.repeat(64) });
    const n = g.adapter.sends.length;
    await assert.rejects(g.d.dispatchReview('T1', null, g.adapter), /source or check evidence changed/);
    assert.equal(g.adapter.sends.length, n);
    assert.equal(g.d.task('T1').reason, 'source_drift');
  } finally {
    g.cleanup();
  }
});

test('T3: a task with no checks gets no results and no word about attached results', async () => {
  const f = fixture();
  try {
    start(f, p => {
      p.tasks[0].checks = [];
    });
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter);
    const prompt = lastPrompt(f);
    assert.equal(parts(prompt).check_results, undefined);
    assert.doesNotMatch(prompt, /check_results|produced by the director|attache/);
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ T4: the engine's own text, in parts, every rule kept
type Kind = {
  name: string;
  prompt: string;
  execute: boolean;
  team?: boolean;
  repair?: boolean;
  delivery?: boolean;
  direction?: boolean;
  unreadable?: boolean;
  checks?: boolean;
};
async function kinds(): Promise<Kind[]> {
  const out: Kind[] = [];
  const run = async (name: string, k: Omit<Kind, 'name' | 'prompt'>, body: (f: any) => Promise<void>) => {
    const f = fixture();
    try {
      await body(f);
      out.push({ name, prompt: lastPrompt(f), ...k });
    } finally {
      f.cleanup();
    }
  };
  const protect = (p: any) => {
    p.protectedPaths = ['tests'];
  };
  await run('execute as worker', { execute: true }, async f => {
    start(f, protect);
    await f.d.dispatch('T1', null, f.adapter);
  });
  await run('execute as worker, with a direction', { execute: true, direction: true }, async f => {
    start(f);
    await f.d.dispatch('T1', null, f.adapter, { direction: FORM.first });
  });
  await run('execute as coordinator', { execute: true, team: true }, async f => {
    start(f);
    f.d.setTeam({ subagents: { text: 'one sub-agent', target: { model: 'm' } } }, 'وكيل واحد');
    await f.d.dispatch('T1', null, f.adapter);
  });
  await run('repair', { execute: true, repair: true, direction: true }, async f => {
    const send = await at('repair', f);
    await send(FORM.repair);
  });
  await run('review', { execute: false, checks: true, direction: true }, async f => {
    const send = await at('review', f);
    await send(FORM.review);
  });
  await run('review without checks', { execute: false }, async f => {
    start(f, p => {
      p.tasks[0].checks = [];
    });
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    await f.d.dispatchReview('T1', null, f.adapter);
  });
  await run('execute, previous report unreadable', { execute: true, unreadable: true }, async f => {
    start(f);
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'completed',
      hasLiveChildren: false,
      unreadableReport: true,
      history: 'complete'
    } as any);
    await collect(f);
    f.d.retry('T1');
    await f.d.dispatch('T1', null, f.adapter);
  });
  // With delivery: on a real repository.
  const x = labFixture();
  try {
    x.d.approve(x.d.setPlan(lspec('d', [ltask('T1')], { mode: 'branch' })));
    await x.d.dispatch('T1', null, x.adapter);
    out.push({ name: 'execute with delivery', prompt: x.adapter.sends.at(-1).prompt, execute: true, delivery: true });
  } finally {
    x.cleanup();
  }
  return out;
}
/** Every rule of the 0.10.2 prompt (docs/evidence/v0.11.0/prompt-mapping.md), by a short distinctive phrase of its new wording, and when it applies. */
const RULES: [string, RegExp, (k: Kind) => boolean][] = [
  ['approved scoped task', /one approved task/, () => true],
  [
    'only the project folder; scratch in the temporary folder',
    /Work only in the project folder named in the task; scratch files may go in the system temporary folder/,
    () => true
  ],
  [
    'no publish, spending, Git mutation, credentials or unrelated data',
    /Leave publishing, spending, Git changes, credentials and unrelated data alone/,
    () => true
  ],
  [
    "the guard's refusal is not worked around",
    /If the project's guard refuses a command \("Blocked by the project guard"\), do not reach the same effect another way \(a script, another command\)/,
    () => true
  ],
  [
    "the guard's refusal: without it, or blocked_external",
    /Do the work without it, or report blocked_external with the guard's reason/,
    () => true
  ],
  [
    'delivery: no commit, stage, branch or push',
    /The director commits your work after it is verified, so leave Git alone: no commit, stage, branch or push/,
    k => k.execute && !!k.delivery
  ],
  ['review only: no change to project source', /Review only: change no project source/, k => !k.execute],
  [
    'examine actual files and checks; no unsupported pass',
    /Examine the actual files and checks, and never pass a criterion you could not support/,
    k => !k.execute
  ],
  [
    'coordinator: delegate as team says, follow How to coordinate',
    /Do not do this task's work yourself: delegate it to sub-agents exactly as `team` says \(the owner chose who works\) and follow "How to coordinate" below/,
    k => !!k.team
  ],
  [
    'coordinator: no substitute, team_unavailable',
    /If a named agent, model or effort is not available, do not substitute: report blocked_external with reason team_unavailable/,
    k => !!k.team
  ],
  ['coordinator: only this task, unrelated work kept', /Only this task; preserve unrelated work/, k => !!k.team],
  [
    'worker: implement only this task, unrelated work kept',
    /Implement only this task; preserve unrelated work/,
    k => k.execute && !k.team
  ],
  [
    'run the checks',
    /Run the task's approved checks \(`checks` in the task\) yourself before you report done/,
    k => k.execute
  ],
  [
    'protectedPaths unless mayChangeProtected',
    /Leave everything under protectedPaths as it is \(no edit, addition or deletion\) unless it is listed in mayChangeProtected/,
    k => k.execute
  ],
  [
    'a protected change stops the task for the owner',
    /a changed or new protected file stops the task for the owner/,
    k => k.execute
  ],
  ['decide from the goal and the criteria', /Decide from the goal and the criteria/, k => k.execute],
  ['ask the owner only where the task says', /ask the owner only where this task's text says to ask/, k => k.execute],
  [
    'truly blocked: blocked_external with the question; the manager answers from the plan',
    /If you are truly blocked, stop and report blocked_external with your question as the reason/,
    k => k.execute
  ],
  ['the manager answers from the plan', /the manager answers questions from the approved plan/, k => k.execute],
  [
    'direction steers, cannot widen or remove',
    /The manager wrote this direction for this run\. It steers how you work and what to watch for; it cannot widen or remove scope, permissions, criteria or checks/,
    k => !!k.direction
  ],
  [
    'previous report unreadable: do not redo, send it again valid',
    /Your previous report for this task was written but could not be read: it was not valid JSON\. If the work is done, do not do it again: make sure it is still in place, then send the result JSON again, valid \(escape quotes and line breaks inside strings\)/,
    k => !!k.unreadable
  ],
  ['the contract as JSON', /<task>\n\{"taskId":"T1","attemptId":"[0-9a-f-]{36}","kind":"(execute|review)"/, () => true],
  ['review protocol', /Review protocol:\n1\. Judge the files at sourceHash/, k => !k.execute],
  ['coordinate protocol', /How to coordinate:\n1\. Split the task/, k => !!k.team],
  ['repair protocol', /Repair protocol:\n1\. Each finding is a claim/, k => !!k.repair],
  [
    'final JSON with this exact identity and format',
    /Return a final JSON object \(no fences\) using this exact identity and format: \{"taskId":"T1"/,
    () => true
  ],
  [
    'review: each criterion true or false; inconclusive',
    /Set each criterion to the boolean true or false from what you verified yourself; answer inconclusive when you could not verify/,
    k => !k.execute
  ],
  ['quota is blocked_external', /report blocked_external with reason quota/, () => true],
  ['never claim success without evidence', /Never claim success without evidence/, () => true],
  // New in 0.11.0 (T4 a, b, c), for execute sends only.
  [
    'scope: stop when done; no extras',
    /When what the task asks for is done and its approved checks pass, stop and report\. Add no features, tests, files, docs or refactors the task did not ask for/,
    k => k.execute
  ],
  ['scope: a useful extra goes in the summary', /Mention a useful extra in your summary instead/, k => k.execute],
  ['verification: no direction removes the checks', /no direction can remove them/, k => k.execute],
  [
    'verification: a check that did not start is not a pass',
    /A check that did not start is not a pass\. If one could not be run here, name it and say why in your summary, and do not write that it passed: the director runs every approved check itself/,
    k => k.execute
  ],
  ['carry-through', /Keep working until everything the task asks for is done/, k => k.execute]
];

test('T4: every rule of the 0.10.2 prompt is in the new text, for every kind of send, and only where it applies', async () => {
  for (const k of await kinds())
    for (const [name, rx, applies] of RULES) {
      if (applies(k)) assert.match(k.prompt, rx, `${k.name}: ${name}`);
      else assert.doesNotMatch(k.prompt, rx, `${k.name} must not say: ${name}`);
    }
});

test('T4: the marker stays first; tagged parts in one order with the same names; no capitals for emphasis; nothing asks for reasoning written out', async () => {
  for (const k of await kinds()) {
    const lines = k.prompt.split('\n'),
      p = parts(k.prompt);
    assert.match(lines[0], /^\[DIRECTOR:[0-9a-f]{64}:T1:[0-9a-f-]{36}\]$/, k.name);
    assert.equal(lines[1], '<role>', k.name);
    assert.deepEqual(
      p.order,
      TAGS.filter(t => p.order.includes(t)),
      `${k.name}: parts in order`
    );
    assert.ok(
      p.order.every((t: string) => TAGS.includes(t)),
      k.name
    );
    for (const t of ['role', 'rules', 'task', 'report_format']) assert.ok(p[t], `${k.name}: ${t}`);
    // v0.12.0: every send has a protocol; an execute send's says what belongs in `learned` (it had none for a single worker's first send before).
    assert.ok(p.order.includes('protocol'), `${k.name}: protocol`);
    assert.equal(
      lines.filter(l => /^<\/?[a-z_]+>$/.test(l)).length,
      p.order.length * 2,
      `${k.name}: every tag on a line of its own, opened and closed once`
    );
    assert.doesNotThrow(() => JSON.parse(p.task), k.name);
    const words = k.prompt.replace(/<task>\n.*\n<\/task>/, '').replace(/format: \{.*?\}\. /, '');
    assert.doesNotMatch(words, /\b(REVIEW|ONLY|NEVER|MUST|NOT|DO|ALWAYS)\b/, `${k.name}: no capitals for emphasis`);
    assert.doesNotMatch(
      words,
      /reasoning|step by step|chain of thought|think (aloud|out loud)|explain your thinking/i,
      `${k.name}: nothing asks to write out reasoning`
    );
  }
});

// ------------------------------------------------------------------ T1: the templates, copied by new and refresh
const FORMS = ['first', 'repair', 'review', 'answer'];
const fenced = (s: string) => [...s.matchAll(/```text\n([\s\S]*?)```/g)].map(m => m[1]);
test('T1: each direction template gives its form in order and an example the engine accepts; goal.md says what belongs elsewhere', () => {
  for (const form of FORMS) {
    const s = readFileSync(join(ROOT, 'templates', 'manager', 'prompts', `direction-${form}.md`), 'utf8'),
      [shape] = fenced(s),
      example = fenced(s.split('## Example')[1] ?? '')[0];
    assert.deepEqual(
      shape
        .trim()
        .split('\n')
        .map(l => l.split(':')[0]),
      LABELS[form],
      `${form}: the form, in order`
    );
    assert.ok(example, `${form}: an example`);
    assert.deepEqual(
      D.directionProblems(example, form as any),
      { missing: [], empty: [] },
      `${form}: the example passes the engine's check`
    );
    assert.match(s, /## What does not belong here/);
    assert.ok(s.split('\n\n')[1].split('. ').length >= 2, `${form}: says what it is for and who reads it`);
  }
  const goal = readFileSync(join(ROOT, 'templates', 'manager', 'prompts', 'goal.md'), 'utf8');
  assert.match(goal, /`guidance`/);
  assert.match(goal, /`rule` and `eventually`/);
  assert.match(goal, /commit message/);
  assert.match(goal, /pull request/);
});

test('T1: new and refresh copy the seven templates into the manager folder; a changed one is kept as .before-refresh', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-c0110-'))),
    m = join(dir, 'm'),
    cli = join(ROOT, 'src', 'cli.ts');
  const run = (...a: string[]) =>
    spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...a], {
      encoding: 'utf8',
      env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
    });
  // v0.12.1: the skill form is the sixth template, and prompts/skills/ (the manager's own skills) is created beside them.
  const names = [
      'direction-answer.md',
      'direction-first.md',
      'direction-repair.md',
      'direction-review.md',
      'goal.md',
      'skill.md',
      'win-hunt.md'
    ],
    pkg = (n: string) => readFileSync(join(ROOT, 'templates', 'manager', 'prompts', n), 'utf8');
  try {
    assert.equal(run('new', '--dir', m).status, 0);
    assert.deepEqual(readdirSync(join(m, 'prompts')).sort(), [...names, 'skills'].sort());
    for (const n of names) assert.equal(readFileSync(join(m, 'prompts', n), 'utf8'), pkg(n));
    writeFileSync(join(m, 'prompts', 'direction-first.md'), "the manager's own older text\n");
    const r = run('refresh', '--state', join(m, 'instance', 'state.sqlite'));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(m, 'prompts', 'direction-first.md'), 'utf8'), pkg('direction-first.md'));
    assert.equal(
      readFileSync(join(m, 'prompts', 'direction-first.md.before-refresh'), 'utf8'),
      "the manager's own older text\n"
    );
    assert.ok(!existsSync(join(m, 'prompts', 'goal.md.before-refresh')), 'an unchanged template leaves no copy');
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ------------------------------------------------------------------ small items
const git = (cwd: string, ...a: string[]) =>
  execFileSync('git', a, {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'pipe'],
    env: { ...process.env, GIT_CONFIG_NOSYSTEM: '1' }
  }).trim();
test("small: preflight (pr, github.com) warns when user.email is not GitHub's no-reply address, and never prints the address", () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-email-')));
  try {
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.name', 'Owner');
    git(dir, 'config', 'user.email', 'private.person@example.org');
    writeFileSync(join(dir, 'a.txt'), 'a');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'init');
    git(dir, 'remote', 'add', 'origin', 'https://github.com/acme/demo.git');
    const pr = { mode: 'pr' as const, remote: 'origin', draft: false, base: 'main' },
      o = { title: 't', root: 'a'.repeat(64) };
    let r = G.preflight(dir, pr, o);
    assert.ok(
      r.warnings.some(
        w =>
          /not GitHub's no-reply address/.test(w) && /GH007/.test(w) && /The owner sets the repository's email/.test(w)
      ),
      JSON.stringify(r)
    );
    assert.doesNotMatch(JSON.stringify(r), /private\.person/, 'the address is not printed');
    assert.ok(!r.problems.some(p => /no-reply/.test(p)), 'a warning, not a problem');
    git(dir, 'config', 'user.email', '123+owner@users.noreply.github.com');
    r = G.preflight(dir, pr, o);
    assert.ok(!r.warnings.some(w => /no-reply/.test(w)));
    git(dir, 'config', 'user.email', 'private.person@example.org');
    git(dir, 'remote', 'set-url', 'origin', join(dir, 'elsewhere.git'));
    r = G.preflight(dir, pr, o);
    assert.ok(!r.warnings.some(w => /no-reply/.test(w)), 'not on github.com');
    git(dir, 'remote', 'set-url', 'origin', 'git@github.com:acme/demo.git');
    assert.ok(
      G.preflight(dir, pr, o).warnings.some(w => /no-reply/.test(w)),
      'scp form too'
    );
    assert.ok(
      !G.preflight(dir, { mode: 'branch', remote: 'origin', draft: false }, o).warnings.some(w => /no-reply/.test(w)),
      'branch delivery pushes nothing'
    );
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

async function pushRefusedBy(message: string) {
  const x = labFixture(),
    hook = join(x.bare, 'hooks', 'pre-receive');
  writeFileSync(hook, `#!/bin/sh\necho "${message}" >&2\nexit 1\n`);
  chmodSync(hook, 0o755);
  x.d.approve(x.d.setPlan(lspec('push', [ltask('T1', [], { rule: 'none' })], { mode: 'pr', base: 'main' })));
  await sendWork(x, 'T1', { 'a.txt': 'a' });
  await x.d.tick(x.adapter, opts);
  await x.d.dispatchReview('T1', 'review', x.adapter);
  verdictLab(x, 'T1');
  await x.d.tick(x.adapter, opts);
  return x;
}
test('small: a push refused with GH007 keeps the literal text and adds the remedy; another refusal does not', async () => {
  let x = await pushRefusedBy('error: GH007: Your push would publish a private email address.');
  try {
    const b = x.d.deliveryStatus().blocked;
    assert.equal(b?.cause, 'push_failed');
    assert.ok(
      b.detail.some((l: string) => /remote: error: GH007: Your push would publish a private email address\./.test(l)),
      'the literal text, as today'
    );
    assert.equal(
      b.detail.filter((l: string) =>
        /^GH007: GitHub refused the push because a commit carries an email the account keeps private\. The owner sets this repository's email/.test(
          l
        )
      ).length,
      1
    );
  } finally {
    x.cleanup();
  }
  x = await pushRefusedBy('error: the server is read-only');
  try {
    const b = x.d.deliveryStatus().blocked;
    assert.equal(b?.cause, 'push_failed');
    assert.ok(!b.detail.some((l: string) => /GH007/.test(l)));
  } finally {
    x.cleanup();
  }
});

test('small: deliver --status shows no remote in branch mode; pr mode still names it', () => {
  for (const mode of ['branch', 'pr']) {
    const x = labFixture();
    try {
      x.d.setPlan(lspec('s', [ltask('T1', [], { rule: 'none' })], { mode, base: 'main' }));
      const s = x.d.deliveryStatus();
      assert.equal('remote' in s, mode === 'pr', mode);
      if (mode === 'pr') assert.equal(s.remote, 'origin');
    } finally {
      x.cleanup();
    }
  }
});

// ------------------------------------------------------------------ the skills and the manager's documents point at the forms
test('docs: the run skill and AGENTS.md point the loop at the forms and say the director attaches check results; the plan skill moves the answers', () => {
  const read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8');
  // v0.13.0: the loop has one home, the run skill (it was in AGENTS.md too); AGENTS.md names that skill for the moment it is read.
  for (const [name, t] of [['director-run', read('skills', 'director-run', 'SKILL.md')]]) {
    for (const f of ['direction-first.md', 'direction-repair.md', 'direction-review.md', 'direction-answer.md'])
      assert.ok(t.includes(`prompts/${f}`), `${name}: ${f}`);
    assert.match(t, /attaches the check results/, name);
    assert.match(t, /never paste/i, name);
  }
  assert.match(
    read('templates', 'manager', 'AGENTS.md'),
    /\| `\.claude\/skills\/director-run\/SKILL\.md` \| the loop per task: send/
  );
  const plan = read('skills', 'director-plan', 'SKILL.md');
  assert.match(plan, /`rule`/);
  assert.match(plan, /`eventually`/);
  assert.match(plan, /`guidance`, never in `goal`/);
  assert.match(plan, /also becomes a criterion with its check/);
  const tools = read('templates', 'manager', 'tool-docs.md'),
    sec = tools.split('\n## Prompts')[1]?.split('\n## ')[0] ?? '';
  assert.ok(sec, 'a Prompts section');
  for (const w of [
    '<role>',
    '<manager_direction>',
    '<check_results>',
    '`guidance`',
    '`rule`',
    '`eventually`',
    'published',
    'prompts/'
  ])
    assert.ok(sec.includes(w), w);
});

test('release: 0.12.4 is printed and installed', () => {
  assert.equal(JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version, '0.18.1');
  const help = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'help'],
    { encoding: 'utf8' }
  );
  assert.match(help.stdout, /^Project Director v0\.18\.1 /);
  const sh = readFileSync(join(ROOT, 'docs', 'install', 'install-0.18.1.sh'), 'utf8');
  assert.match(sh, /^TARGET="0\.18\.1"$/m);
  assert.match(
    sh,
    /^usage\(\) \{ printf '%s\\n' "usage: bash install-0\.18\.1\.sh PACKAGE_FOLDER \[MANAGER_FOLDER \.\.\.\]"/m
  );
  for (const old of [
    'install-0.13.2.sh',
    'install-0.13.1.sh',
    'install-0.13.0.sh',
    'install-0.10.2.sh',
    'install-0.11.1.sh',
    'install-0.11.2.sh',
    'install-0.11.3.sh',
    'install-0.12.0.sh',
    'install-0.12.1.sh',
    'install-0.12.2.sh',
    'install-0.12.3.sh'
  ])
    assert.ok(!existsSync(join(ROOT, 'docs', 'install', old)), `${old} replaced, not kept beside it`);
});

// Second verification (7 December 2026): a mutant that let a label count anywhere in a line survived the first test set.
test('T2: a label counts only where it starts a line: the same words inside a sentence do not fill the form', () => {
  const inline =
    'I think the Focus: is the parser, and Since the last task: nothing changed, so Watch: the tests and Done when: they pass.';
  assert.deepEqual(D.directionProblems(inline, 'first'), {
    missing: ['Since the last task', 'Focus', 'Watch', 'Done when'],
    empty: []
  });
  assert.throws(() => D.assertDirection(inline, 'first'), /direction refused: this send takes the first form/);
  const mixed =
    'Since the last task: nothing\nFocus: the parser\nplease also Watch: the tests\nDone when: the approved check passes';
  assert.deepEqual(D.directionProblems(mixed, 'first'), { missing: ['Watch'], empty: [] });
});
