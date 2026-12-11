// v0.13.1 (docs/PLAN-0.13.1.md, A to F; docs/DESIGN-0.13.1.md): what an independent review of 0.13.0 found. A a refresh is whole or does not
// begin; B a run limit that cannot cover the plan waits for the owner's choice, and every command says the same; C every delivery stop can be
// left with a task open, and gh is told its host; D no next move is printed that the engine would refuse, and a reading by task id takes the
// current plan only; E three texts, and a test that reads every sentence of the 0.12.5 instructions; F the install says what it stopped. Each
// finding was reproduced red on an untouched 0.13.0 for the reason the plan gives (docs/evidence/v0.13.1/01-red-*.log); the tests named
// "guard" passed there too and hold what must stay. Every delivery test asserts the outside world where nothing may be written: the engine's
// own trace of every command (no git push, gh pr create or gh pr edit), the remote branch and each request.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  readdirSync,
  lstatSync,
  readlinkSync,
  renameSync,
  chmodSync
} from 'node:fs';
import { join, dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab, bin } from './cli-lab.ts';
import { fixture, plan, DIRECTION } from './helpers.ts';
import { Director } from '../src/director.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const text = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const CLI = join(ROOT, 'src', 'cli.ts');
const cli = (state: string, ...x: string[]) =>
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', CLI, ...x, '--state', state], {
    encoding: 'utf8',
    env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
  });
const FURNISHED = '.director-furnished.json',
  OLD = 'tests/fixtures/agents-0.12.5.md';
/** Every file under a folder with its bytes' hash (the record's own folder left out): the folder as it is. */
function tree(dir: string, skip = ['instance']): Record<string, string> {
  const out: Record<string, string> = {};
  const walk = (d: string) => {
    for (const n of readdirSync(d)) {
      const p = join(d, n),
        r = relative(dir, p);
      if (skip.includes(r)) continue;
      const s = lstatSync(p);
      if (s.isSymbolicLink()) out[r] = `link to ${readlinkSync(p)}`;
      else if (s.isDirectory()) {
        out[r + '/'] = 'folder';
        walk(p);
      } else out[r] = `${sha(readFileSync(p))}:${(s.mode & 0o777).toString(8)}`;
    }
  };
  walk(dir);
  return out;
}
/** A manager folder as 0.12.5 left it: its AGENTS.md, CLAUDE.md and run skill, no guides, the hashes of what it wrote on record. */
function as0125(mgr: string) {
  const oldAgents = text(OLD),
    oldRun = text('tests/fixtures/director-run-0.12.5.md'),
    recFile = join(mgr, FURNISHED),
    rec = JSON.parse(readFileSync(recFile, 'utf8'));
  writeFileSync(join(mgr, 'AGENTS.md'), oldAgents);
  writeFileSync(join(mgr, 'CLAUDE.md'), oldAgents);
  writeFileSync(join(mgr, '.claude/skills/director-run/SKILL.md'), oldRun);
  rmSync(join(mgr, 'guides'), { recursive: true, force: true });
  for (const k of Object.keys(rec)) if (k.startsWith('guides/')) delete rec[k];
  Object.assign(rec, {
    'AGENTS.md': sha(oldAgents),
    'CLAUDE.md': sha(oldAgents),
    '.claude/skills/director-run/SKILL.md': sha(oldRun)
  });
  writeFileSync(recFile, JSON.stringify(rec, null, 1) + '\n');
}

// ================================================================== A: a refresh is whole or it does not begin (R2)
// A1, the review's R2: a regular file named `guides` in a manager folder of 0.12.5. 0.13.0 replaced AGENTS.md and CLAUDE.md, then failed to
// make the folder: the new index named four files that were not there. Now nothing is written, the refusal names the path and what to do,
// and once the owner moves the file away the refresh is whole.
test('A1: a file named `guides` in a 0.12.5 folder: refresh writes nothing, names the path and the way out; moved away, the refresh is whole', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    writeFileSync(join(l.mgr, 'guides'), "the owner's own notes, in a file named guides\n");
    const before = tree(l.mgr),
      r = l.director('refresh');
    assert.equal(
      readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'),
      text(OLD),
      'the old index, which names nothing that is absent'
    );
    assert.deepEqual(
      tree(l.mgr),
      before,
      'every file as it was: AGENTS.md, CLAUDE.md, the skills, the record of what was furnished, the command'
    );
    assert.notEqual(r.status, 0, 'refused');
    assert.match(r.stderr, /nothing was written/);
    assert.match(r.stderr, /- guides: a file where refresh needs a folder/);
    assert.match(r.stderr, /Move each of them to another name.*then run \.\/director refresh again/s);
    renameSync(join(l.mgr, 'guides'), join(l.mgr, 'my-guides.txt'));
    const ok = l.director('refresh');
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'), text('templates/manager/AGENTS.md'));
    for (const g of readdirSync(join(ROOT, 'templates/manager/guides')))
      assert.equal(readFileSync(join(l.mgr, 'guides', g), 'utf8'), text(`templates/manager/guides/${g}`), g);
    assert.equal(
      readFileSync(join(l.mgr, 'my-guides.txt'), 'utf8'),
      "the owner's own notes, in a file named guides\n",
      "the owner's file is kept"
    );
  } finally {
    l.cleanup();
  }
});

// A1: every conflict is named at once, of every kind: a folder where a file goes, a file where a folder goes deeper down, a link to nothing.
test('A1: every conflicting path is named in one refusal, and nothing is written', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    rmSync(join(l.mgr, 'CLAUDE.md'));
    mkdirSync(join(l.mgr, 'CLAUDE.md'));
    rmSync(join(l.mgr, '.claude/skills/director-run'), { recursive: true });
    writeFileSync(join(l.mgr, '.claude/skills/director-run'), 'x');
    rmSync(join(l.mgr, 'guides/stops.md'));
    spawnSync('ln', ['-s', join(l.mgr, 'nowhere', 'stops.md'), join(l.mgr, 'guides/stops.md')]);
    const before = tree(l.mgr),
      r = l.director('refresh');
    assert.notEqual(r.status, 0);
    for (const p of [
      'CLAUDE.md: a folder where refresh writes a file',
      '.claude/skills/director-run: a file where refresh needs a folder',
      'guides/stops.md: neither a file nor absent'
    ])
      assert.ok(r.stderr.includes(p), `${p}\n${r.stderr}`);
    assert.deepEqual(tree(l.mgr), before);
    const c = l.director('refresh', '--check');
    assert.equal(c.status, 1, 'the check says the same, exit 1');
    for (const p of ['CLAUDE.md', '.claude/skills/director-run', 'guides/stops.md'])
      assert.ok(c.stdout.includes(`- ${p}: `), p);
    assert.deepEqual(tree(l.mgr), before, 'the check writes nothing');
  } finally {
    l.cleanup();
  }
});

// A2: the order of the writes. A stop in the middle (here the write of the first file after the skills fails) leaves the old AGENTS.md and
// CLAUDE.md, the old record of what was furnished, and the command as they were; what was written before it is this version's text.
// v0.13.2 (C.3, test-changes.md): every text is now written beside its target and renamed into place; the order is the order of the renames,
// and a write that fails before the renames begin leaves every target as it was (0.13.1 had written the guides before the stop).
test('A2: the index is written after every file it names, and only the record and the command after it; a stop in the middle leaves the old index', async () => {
  const F = await import('../src/furnish.ts'),
    l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    const order: string[] = [];
    /** The file system calls of one furnish, each logged by its path in `base`; `fail` names a file whose write fails. A rename is logged by its target. */
    const writer = (base: string, fail?: string) => ({
      mkdir: (p: string) => {
        order.push(relative(base, p) + '/');
        mkdirSync(p, { recursive: true });
      },
      write: (p: string, d: any) => {
        if (relative(base, p).startsWith(`${fail}.refresh-`)) throw new Error('ENOSPC: no space left on device');
        writeFileSync(p, d);
      },
      rename: (a: string, b: string) => {
        order.push(relative(base, b));
        renameSync(a, b);
      },
      chmod: (p: string, m: number) => chmodSync(p, m),
      remove: (p: string) => rmSync(p, { force: true })
    });
    const copy = join(l.root, 'copy');
    spawnSync('cp', ['-a', l.mgr, copy]);
    F.furnish(copy, ROOT, writer(copy));
    const at = (x: string) => {
      const i = order.indexOf(x);
      assert.ok(i >= 0, `${x} written: ${order.join(', ')}`);
      return i;
    };
    const index = Math.min(at('AGENTS.md'), at('CLAUDE.md')),
      named = order.filter(
        x =>
          /^(guides\/|prompts\/|\.claude\/skills\/|tool-docs\.md$|README\.md$|CONSTRAINTS\.md|notes\.md$)/.test(x) &&
          !x.endsWith('/')
      );
    assert.ok(
      named.length >= 4 + 1,
      `the files the index names that this refresh changes (the guides and the run skill): ${named.join(', ')}`
    );
    for (const x of named) assert.ok(at(x) < index, `${x} before the index`);
    assert.ok(at(FURNISHED) > Math.max(at('AGENTS.md'), at('CLAUDE.md')), 'the record after the index');
    // A stop in the middle: the write of README.md beside it fails (a disk that is full, a folder that changed under it). README.md differs
    // in this folder so that it is written.
    writeFileSync(join(l.mgr, 'README.md'), 'an older readme\n');
    const keep = {
      agents: readFileSync(join(l.mgr, 'AGENTS.md')),
      claude: readFileSync(join(l.mgr, 'CLAUDE.md')),
      rec: readFileSync(join(l.mgr, FURNISHED)),
      cmd: readFileSync(join(l.mgr, 'director'))
    };
    assert.throws(() => F.furnish(l.mgr, ROOT, writer(l.mgr, 'README.md')), /ENOSPC/);
    assert.deepEqual(readFileSync(join(l.mgr, 'AGENTS.md')), keep.agents, 'the old AGENTS.md');
    assert.deepEqual(readFileSync(join(l.mgr, 'CLAUDE.md')), keep.claude, 'the old CLAUDE.md');
    assert.deepEqual(readFileSync(join(l.mgr, FURNISHED)), keep.rec);
    assert.deepEqual(readFileSync(join(l.mgr, 'director')), keep.cmd);
    assert.deepEqual(
      readdirSync(join(l.mgr, 'guides')),
      [],
      'no guide renamed into place before the stop (v0.13.2: the renames begin only after every write beside)'
    );
    // Run again with nothing in the way: whole, and nothing is kept as the manager's.
    const ok = l.director('refresh');
    assert.equal(ok.status, 0, ok.stderr);
    assert.equal(readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'), text('templates/manager/AGENTS.md'));
    assert.deepEqual(
      readdirSync(join(l.mgr, 'guides')).filter(n => n.includes('before-refresh')),
      []
    );
  } finally {
    l.cleanup();
  }
});

// A3: refresh --check writes nothing and says what a refresh would do.
test('A3: refresh --check on a 0.12.5 folder lists what it would write and writes nothing; after the refresh it has nothing to write', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    as0125(l.mgr);
    writeFileSync(join(l.mgr, 'guides.txt'), 'not in the way');
    const before = tree(l.mgr),
      c = l.director('refresh', '--check');
    assert.equal(c.status, 0, c.stderr);
    assert.deepEqual(tree(l.mgr), before, 'nothing written');
    for (const p of [
      'create the folder guides/',
      'write guides/start.md',
      'replace AGENTS.md',
      'replace CLAUDE.md',
      'replace .claude/skills/director-run/SKILL.md'
    ])
      assert.ok(c.stdout.includes(p), `${p}\n${c.stdout}`);
    assert.ok(!/- .*notes\.md/.test(c.stdout), 'the notebook is not touched');
    assert.equal(l.director('refresh').status, 0);
    const again = l.director('refresh', '--check');
    assert.equal(again.status, 0);
    assert.match(again.stdout, /^refresh has nothing to write/);
  } finally {
    l.cleanup();
  }
});

// A4: the install script. Before the installed package is touched, the new version's `refresh --check` runs from the tested copy for every
// manager named, and a conflict in any of them stops the install there. After the package is updated it refreshes every manager even when
// one fails, checks each with `refresh --check`, and says DONE only when all are whole; the success is not read from `help`.
test('A4: the install script checks every manager with the new refresh --check before the package is touched, refreshes all, checks all, and says DONE only when all are whole', () => {
  const name = readdirSync(join(ROOT, 'docs', 'install')).find(n => /^install-.*\.sh$/.test(n))!,
    sh = readFileSync(join(ROOT, 'docs', 'install', name), 'utf8');
  const at = (s: string, from = 0) => {
    const i = sh.indexOf(s, from);
    assert.ok(i > 0, `the script has: ${s}`);
    return i;
  };
  // v0.13.2 (C.4, test-changes.md): the check is the function `check`, which runs refresh --check --json by path and reads its exit code and JSON.
  const check = at('check "$S/src/cli.ts" "$M"');
  assert.ok(
    check > at('npm test FAILED on the copy') && check < at('== 4.') && check < at('mark_upgrading', at('== 4.')),
    'after the tests passed, before the mark, the hold and the patch'
  );
  assert.match(
    sh.slice(check, check + 900),
    /\[ -z "\$BAD" \] \|\| stop "a refresh by \$TARGET could not be whole/,
    'a conflict in any manager stops the install there'
  );
  const six = sh.slice(at('== 6.'));
  // v0.13.2 (C.4, test-changes.md): each manager refreshed by the package's own src/cli.ts, by path, then checked by `check` (exit code and JSON).
  const refresh =
    'node --experimental-strip-types --no-warnings "$PKG/src/cli.ts" refresh --state "$M/instance/state.sqlite"';
  assert.doesNotMatch(
    six,
    /refresh --state "\$M\/instance\/state\.sqlite" \|\| stop/,
    'no stop at the first manager that fails'
  );
  assert.ok(six.includes(refresh + ' || say "refresh failed in $M (above)"'), 'every manager refreshed, by path');
  assert.match(six, /check "\$PKG\/src\/cli\.ts" "\$M"/);
  assert.ok(six.indexOf('check "$PKG/src/cli.ts" "$M"') > six.indexOf(refresh), 'checked after every refresh');
  assert.ok(
    six.indexOf('say "DONE: Project Director') > six.indexOf('check "$PKG/src/cli.ts" "$M"'),
    'DONE after the checks'
  );
  const notWhole = six.slice(
    six.indexOf('if [ -n "${NOTWHOLE:-}" ]; then'),
    six.indexOf('say "DONE: Project Director')
  );
  assert.match(
    notWhole,
    /NOT DONE: .*\n[\s\S]*\n {2}exit 1\nfi\n/,
    'a manager not whole: NOT DONE, exit 1, before DONE'
  );
  assert.doesNotMatch(sh, /director help/, 'the success is not read from help');
  assert.equal(spawnSync('bash', ['-n', join(ROOT, 'docs', 'install', name)]).status, 0, 'bash -n');
});

// ================================================================== B: a run limit that cannot cover the plan (R1)
const finishRun = (f: any, over: any = {}) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', ...over });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const passReview = (f: any) => {
  const a = f.d.all('attempt').at(-1),
    c = JSON.parse(
      String(f.adapter.sends.at(-1).prompt).split('\n')[
        String(f.adapter.sends.at(-1).prompt).split('\n').indexOf('<task>') + 1
      ]
    );
  f.adapter.finish(a, {
    taskId: a.taskId,
    attemptId: a.id,
    status: 'pass',
    sourceHash: c.sourceHash,
    criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
    findings: []
  });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
/** The fixture's record closed while the command line runs `args`, then opened again (whatever the command did). */
const viaCli = (f: any, ...args: string[]) => {
  f.d.close();
  try {
    return cli(join(f.root, 'state.sqlite'), ...args);
  } finally {
    f.d = new Director(join(f.root, 'state.sqlite'));
  }
};
/** Two tasks, four runs. T1's work is reported and checked; one run was spent before on this plan: 2 left, 3 needed at least. */
async function shortAtReview() {
  const f = fixture();
  f.d.approve(f.d.setPlan({ ...plan(2), maxRuns: 4 }));
  await f.d.dispatch('T1', null, f.adapter);
  await finishRun(f);
  const h = f.d.get('plan').hash;
  f.d.put('attempt', 'spent-earlier', {
    id: 'spent-earlier',
    planHash: h,
    taskId: 'T1',
    kind: 'execute',
    threadId: 'worker',
    state: 'terminal',
    outcome: 'failed'
  });
  assert.equal(f.d.task('T1').state, 'reported_done');
  assert.ok(f.d.task('T1').checkEvidence, 'the evidence is there');
  assert.deepEqual(f.d.runs(), { max: 4, used: 2, left: 2, needed: 3, short: true });
  return f;
}
/** The decision as the engine words it: from "the run limit cannot cover" to the guide. */
const decision = (s: string) => {
  const m = /the run limit cannot cover what is left[\s\S]*?Guide: guides\/stops\.md\./.exec(s);
  assert.ok(m, `the decision in: ${s.slice(0, 400)}`);
  return m![0];
};

// B1, the review's R1: report asked for the owner's decision while brief, collect and the wake-up said to request the review.
test('B1: with fewer runs left than the plan needs, brief, collect, the wake-up and report give the same decision, its exits and its guide; none names the review', async () => {
  const f = await shortAtReview();
  try {
    const said = decision(f.d.brief('T1').next);
    assert.match(said, /\(2 of 4 runs left, at least 3 needed\)/);
    assert.match(said, /\.\/director spend --owner-said "<their words>"/);
    assert.match(said, /\.\/director abandon --reason/);
    assert.doesNotMatch(f.d.brief('T1').next, /verify --task/, 'the review spends a run: not printed as the move');
    // The wake-up: the relay's message to the manager carries the same sentence.
    f.d.eventOnce('evidence:test', { taskId: 'T1', type: 'evidence_ready', reason: null });
    await f.d.deliverNotifications(f.adapter, 'decisions');
    const woke = f.adapter.sends
      .filter((s: any) => s.threadId === 'manager')
      .map((s: any) => String(s.prompt))
      .at(-1)!;
    assert.equal(decision(woke), said, 'the wake-up says the same');
    const c = viaCli(f, 'collect', '--task', 'T1');
    assert.equal(c.status, 0, c.stderr);
    assert.equal(decision(JSON.parse(c.stdout).next), said, 'collect says the same');
    const r = viaCli(f, 'report');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /الباقي \(2\) لا يكفي/);
    assert.match(r.stdout, /\.\/director spend --owner-said "…"/);
    assert.match(r.stdout, /abandon --reason "…"/);
    assert.match(r.stdout, /← الدليل: guides\/stops\.md/);
  } finally {
    f.cleanup();
  }
});

// B3: until the owner's choice is recorded nothing spends a run by itself: the manager's dispatch and verify are refused with the same
// sentence (nothing recorded, nothing sent); the engine's lead (tick --advance, `watch --lead engine`) sends nothing and notes the stop once.
test("B3: before the owner chose, verify and dispatch are refused with the same sentence, and the engine's lead sends nothing and says so once", async () => {
  const f = await shortAtReview();
  try {
    const said = decision(f.d.brief('T1').next),
      attempts = f.d.all('attempt').length,
      sends = f.adapter.sends.length;
    await assert.rejects(f.d.dispatchReview('T1', 'review', f.adapter), (e: any) => {
      assert.ok(String(e.message).includes(said), e.message);
      return true;
    });
    assert.equal(f.d.all('attempt').length, attempts, 'nothing recorded');
    assert.equal(f.adapter.sends.length, sends, 'nothing sent');
    f.d.setOwnerNotify({ on: true, argv: ['true'] }, 'tell me');
    for (let i = 0; i < 3; i++) await f.d.tick(f.adapter, { advance: true, notify: 'exceptions' });
    assert.equal(f.d.all('attempt').length, attempts, "the engine's lead started no review");
    assert.equal(f.d.task('T1').state, 'reported_done', 'the task is as it was');
    const noted = f.d.all('inbox').filter((e: any) => e.reason === 'runs_short');
    assert.equal(noted.length, 1, 'noted once');
    assert.equal(f.d.owedToOwner().filter((e: any) => e.reason === 'runs_short').length, 1, 'the owner is told once');
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'runs_short_held').length, 1);
    const toManager = f.adapter.sends.filter((s: any) => s.threadId === 'manager');
    assert.equal(toManager.length, 1, 'the manager is told once');
  } finally {
    f.cleanup();
  }
});

// B3 (guard): at zero runs left nothing waits for a choice: the limit itself stops the send (run_limit), as in 0.13.0, and spend is refused.
test('B3 (guard): with no run left the limit stops the send as before (run_limit, its exits), and there is nothing to spend', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...plan(1), maxRuns: 2 }));
    assert.equal(f.d.runs()!.short, false);
    await f.d.dispatch('T1', null, f.adapter);
    await finishRun(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    {
      const a = f.d.all('attempt').at(-1),
        c = JSON.parse(
          String(f.adapter.sends.at(-1).prompt).split('\n')[
            String(f.adapter.sends.at(-1).prompt).split('\n').indexOf('<task>') + 1
          ]
        );
      f.adapter.finish(a, {
        taskId: 'T1',
        attemptId: a.id,
        status: 'fail',
        sourceHash: c.sourceHash,
        criteria: { AC1: false },
        findings: [{ severity: 'blocking', criterion: 'AC1', claim: 'wrong', evidence: 'a.js:1', challenge: 'ran it' }]
      });
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    }
    assert.deepEqual(f.d.runs(), { max: 2, used: 2, left: 0, needed: 2, short: true });
    assert.equal(f.d.runsHeld(), false, 'nothing left to hold');
    assert.throws(() => f.d.spend('spend it'), /no run is left to spend/);
    assert.match(f.d.brief('T1').next, /0 of 2 runs left, at least 2 needed\)\. Tell the owner now/);
    await assert.rejects(f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.repair() }), /run limit exhausted/);
    assert.equal(f.d.task('T1').reason, 'run_limit', 'the limit itself, as before');
  } finally {
    f.cleanup();
  }
});

// B2: the owner's choice to spend what is left, with their words: refused when the runs are not short; recorded once per plan; the report
// shows it with the words; then everything goes on as before, to the limit itself, whose stop and exits are unchanged.
test("B2: spend --owner-said records the owner's choice once, the report shows their words, and the work goes on to the limit, whose stop is unchanged", async () => {
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    assert.throws(() => g.d.spend('spend it'), /not short/, 'refused when the runs cover the plan');
    assert.equal(g.d.spent(), null);
  } finally {
    g.cleanup();
  }
  const f = await shortAtReview();
  try {
    assert.throws(() => f.d.spend('  '), /owner's words/);
    const s = viaCli(f, 'spend', '--owner-said', 'اصرف الباقي');
    assert.equal(s.status, 0, s.stderr);
    const again = viaCli(f, 'spend', '--owner-said', 'again');
    assert.notEqual(again.status, 0);
    assert.match(again.stderr, /already recorded/);
    const r = viaCli(f, 'report');
    assert.match(r.stdout, /اختار المالك صرف الباقي: «اصرف الباقي»/);
    assert.equal(f.d.spent()?.ownerSaid, 'اصرف الباقي');
    assert.match(f.d.brief('T1').next, /verify --task T1/, 'the review is the move again');
    await f.d.dispatchReview('T1', 'review', f.adapter);
    await passReview(f);
    assert.equal(f.d.task('T1').state, 'verified_done');
    await f.d.dispatch('T2', null, f.adapter);
    await finishRun(f);
    assert.equal(f.d.runs()!.left, 0);
    await assert.rejects(f.d.dispatchReview('T2', 'review', f.adapter), /run limit exhausted/);
    assert.equal(f.d.task('T2').reason, 'run_limit', 'the limit itself, as before');
    const end = viaCli(f, 'report');
    assert.match(end.stdout, /T2: awaiting_owner — run_limit\n {3}← abandon --reason "…" ثم خطة جديدة/);
  } finally {
    f.cleanup();
  }
});

// ================================================================== D: no next move the engine would refuse (R3); this plan's only (T6)
const free = (n: number) => ({ ...plan(n), tasks: plan(n).tasks.map((t: any) => ({ ...t, dependsOn: [] })) });
// D1, the review's R3: brief, collect and the wake-up printed "dispatch" where the engine refuses it. Each state with the move printed, and
// the command it names, run: the engine takes it.
test('D1: the move printed in each state is one the engine takes: not approved, paused, another run in flight, another task to repair, tasks added and waiting', async () => {
  const f = fixture();
  try {
    const h = f.d.setPlan(free(2));
    let next = f.d.brief('T1').next;
    assert.doesNotMatch(next, /dispatch/, `not approved: ${next}`);
    assert.match(next, new RegExp(`approve --hash ${h}`));
    assert.match(next, /Guide: guides\/start\.md\.$/);
    f.d.approve(h);
    f.d.pause();
    next = f.d.brief('T1').next;
    assert.doesNotMatch(next, /dispatch/, `paused: ${next}`);
    assert.match(next, /\.\/director resume/);
    f.d.resume();
    await f.d.dispatch('T1', null, f.adapter);
    const run = f.d.all('attempt').at(-1);
    next = f.d.brief('T2').next;
    assert.doesNotMatch(next, /dispatch --task T2/, `another run in flight: ${next}`);
    assert.match(next, new RegExp(`runId=${run.runId}.*collect --task T1`));
    assert.match(next, /Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/);
    await finishRun(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    {
      const a = f.d.all('attempt').at(-1),
        c = JSON.parse(
          String(f.adapter.sends.at(-1).prompt).split('\n')[
            String(f.adapter.sends.at(-1).prompt).split('\n').indexOf('<task>') + 1
          ]
        );
      f.adapter.finish(a, {
        taskId: 'T1',
        attemptId: a.id,
        status: 'fail',
        sourceHash: c.sourceHash,
        criteria: { AC1: false },
        findings: [{ severity: 'blocking', criterion: 'AC1', claim: 'wrong', evidence: 'a.js:1', challenge: 'ran it' }]
      });
      await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    }
    assert.equal(f.d.task('T1').state, 'needs_fix');
    next = f.d.brief('T2').next;
    assert.doesNotMatch(next, /dispatch --task T2/, `another task to repair: ${next}`);
    assert.match(next, /dispatch --task T1 --direction-file/);
    await assert.rejects(
      f.d.dispatch('T2', null, f.adapter),
      /another task pending verification/,
      'what the engine would have refused'
    );
    await f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.repair() });
    await finishRun(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    await passReview(f);
    await f.d.dispatch('T2', null, f.adapter);
    await finishRun(f);
    await f.d.dispatchReview('T2', 'review', f.adapter);
    await passReview(f);
    assert.match(f.d.nextStep(undefined), /the plan is complete/);
    const am = f.d.prepareAmendment({
      tasks: [{ id: 'T3', goal: 'more', dependsOn: [], criteria: ['AC1'], checks: [] }]
    });
    next = f.d.nextStep(undefined);
    assert.doesNotMatch(next, /plan is complete/, `tasks added and waiting: ${next}`);
    assert.match(next, new RegExp(`approve --hash ${am}`));
    assert.match(next, /T3/);
    f.d.approve(am);
    assert.match(f.d.nextStep(undefined), /dispatch --task T3/);
  } finally {
    f.cleanup();
  }
});

// D2, the review's T6: brief's resolutions picked attempts by task id alone, so a task of another plan with the same id was shown under this one.
test("D2: brief shows the resolutions of this plan's attempts only, not those of an earlier plan's task with the same id", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const a = await f.d.dispatch('T1', null, f.adapter);
    f.adapter.observations.set(a.runId, { runId: a.runId, status: 'unknown', hasLiveChildren: null } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await f.d.resolveAttempt(a.id, 'stopped', 'the owner stopped it', f.adapter, { unverified: true });
    assert.equal(f.d.brief('T1').resolutions.length, 1, "this plan's resolution is shown");
    f.d.abandon('another plan');
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'the next plan' }));
    assert.deepEqual(f.d.brief('T1').resolutions, [], "the earlier plan's T1 is not this plan's");
    // The owner's notice of one stop marks its twin (the same task and reason in the other shape) told too: of this plan only.
    const earlier = f.d.all('event').find((e: any) => e.type === 'plan_abandoned').hash;
    f.d.put('inbox', 'earlier-stop', {
      id: 'earlier-stop',
      taskId: 'T1',
      type: 'needs_owner',
      reason: 'source_drift',
      planHash: earlier,
      notification: 'superseded',
      time: new Date().toISOString()
    });
    f.d.eventOnce('this-plan', { taskId: 'T1', type: 'awaiting_owner', reason: 'source_drift' });
    f.d.setOwnerNotify({ on: true, argv: ['true'] }, 'tell me');
    f.d.markOwnerNotified('this-plan', 'sent');
    assert.equal(
      f.d.get('inbox', 'earlier-stop').ownerNotified,
      undefined,
      "the earlier plan's stop is not this one's twin"
    );
  } finally {
    f.cleanup();
  }
});

// ================================================================== C: delivery stops that can be left (T2, T3, T4), and gh's host (T5)
const lab2 = () => import('./delivery-lab.ts');
async function settle(L: any, x: any, id: string, files: Record<string, string> = { [`${id}.txt`]: id }) {
  await L.sendWork(x, id, files);
  await x.d.tick(x.adapter, L.opts);
  await L.sendReview(x, id, true);
  await x.d.tick(x.adapter, L.opts);
}
const PR = (n: number) => `https://github.com/acme/demo/pull/${n}`;
/** A pull-request plan of one task, verified, pushed, and its request #1 opened by the director (to main). */
async function opened(L: any, x = L.labFixture()) {
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
  await settle(L, x, 'T1');
  const rec = x.d.deliveryRecord();
  assert.equal(rec.pr.url, PR(1));
  assert.equal(L.remoteSha(x.root, rec.branch), rec.head);
  return x;
}
async function laterTask(L: any, x: any, id = 'T2', dep = 'T1') {
  x.d.approve(x.d.prepareAmendment({ tasks: [L.task(id, [dep])] }));
  await settle(L, x, id);
  assert.equal(x.d.task(id).state, 'verified_done');
}
/** A task added and held: its send is stopped by the standing stop, and it waits as delivery_blocked. */
async function held(L: any, x: any, id: string, dep: string | null) {
  x.d.approve(x.d.prepareAmendment({ tasks: [L.task(id, dep ? [dep] : [])] }));
  await assert.rejects(L.sendWork(x, id, { [`${id}.txt`]: id }), /delivery is blocked/);
  assert.equal(x.d.task(id).reason, 'delivery_blocked');
}
const world = (L: any, x: any) =>
  JSON.stringify({
    branch: L.remoteSha(x.root, x.d.deliveryRecord().branch),
    main: L.remoteSha(x.root, 'main'),
    prs: L.prs(x.root).map((p: any) => [p.number, p.head, p.base, p.state, sha(p.body)])
  });
/** Every command the engine ran during `fn`, from its own trace; `writes` keeps the ones that write to the remote. */
async function traced(fn: () => Promise<unknown>): Promise<{ all: string[][]; writes: string[] }> {
  const G: any = await import('../src/delivery.ts'),
    all: string[][] = [];
  G.setGitTrace((a: string[]) => {
    all.push(a);
  });
  try {
    await fn();
  } finally {
    G.setGitTrace(null);
  }
  return {
    all,
    writes: all
      .filter(
        a =>
          (a[0] === 'git' && a.includes('push')) ||
          (a[0] === 'gh' && a[1] === 'pr' && ['create', 'edit'].includes(a[2]))
      )
      .map(a => a.slice(0, 3).join(' '))
  };
}
/** The owner's deliver with a task open: nothing is written anywhere; the stop it leaves (null when none) and the held task's state. */
async function deliverOpen(L: any, x: any, id: string) {
  const before = world(L, x);
  let st: any;
  const t = await traced(async () => {
    st = await x.d.deliver();
  });
  assert.deepEqual(t.writes, [], 'a task open: nothing written');
  assert.equal(world(L, x), before, 'the remote and the requests as they were');
  return { st, t, task: x.d.task(id) };
}
/** The held send goes out: the task is given back and the manager's send of it is taken (an attempt, a send to the worker). */
async function goesOut(L: any, x: any, id: string) {
  assert.equal(x.d.task(id).reason, null, `${id} given back`);
  const n = x.adapter.sends.length;
  await L.sendWork(x, id, { [`${id}.txt`]: id });
  assert.equal(x.adapter.sends.length, n + 1, `${id} sent`);
}

// T3: push_destination with a task open. 0.13.0's deliver with a task open did not read where a push goes, so the stop stood after the owner
// put it right, held the task's send, and nothing read it again.
test('T3: push_destination put right while a task is held: deliver reads where a push goes, clears the stop, and the held send goes out', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.otherRepo(x.root, 'other/demo');
    L.setPushUrls(x, ['git@github.com:other/demo.git']);
    await laterTask(L, x);
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'push_destination');
    await held(L, x, 'T3', 'T2');
    let r = await deliverOpen(L, x, 'T3');
    assert.equal(r.st.blocked?.cause, 'push_destination', 'not put right yet: it stands');
    assert.ok(
      r.t.all.some(a => a.join(' ').startsWith('git remote get-url --push --all')),
      'where a push goes was read'
    );
    L.setPushUrls(x, []);
    r = await deliverOpen(L, x, 'T3');
    assert.equal(r.st.blocked, null, 'put right: the stop is gone');
    await goesOut(L, x, 'T3');
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T3', true);
    await x.d.tick(x.adapter, L.opts);
    const rec = x.d.deliveryRecord();
    assert.equal(L.remoteSha(x.root, rec.branch), rec.head, 'at completion T2 and T3 are pushed');
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
  } finally {
    x.cleanup();
  }
});

// T2: a request at the wrong base, retargeted and merged before the engine's next reading. The reading (a task open) saw the merge; pr_base
// stood and held the next task's review. The judgement is not a stop of pr_base's cause: the stop is cleared and the review goes out.
test('T2: pr_base, the request retargeted and merged before the next reading: the reading with a task open clears pr_base, and the held review goes out', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1']), L.task('T3', ['T2'])] }));
    await settle(L, x, 'T2');
    await L.sendWork(x, 'T3', { 'T3.txt': 'T3' });
    await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.task('T3').state, 'reported_done');
    assert.equal(
      (await x.d.deliver()).blocked?.cause,
      'pr_base',
      'T2 committed, T3 reported: the reading finds the request at another base'
    );
    await assert.rejects(L.sendReview(x, 'T3', true), /delivery is blocked/);
    assert.equal(x.d.task('T3').reason, 'delivery_blocked', "T3's review is held");
    L.setBase(x.root, 1, 'main');
    L.mergePr(x.root, 1);
    const r = await deliverOpen(L, x, 'T3');
    assert.equal(r.st.blocked, null, 'the merge was read: pr_base is gone');
    assert.equal(x.d.task('T3').state, 'reported_done', 'T3 given back');
    const n = x.adapter.sends.length;
    await L.sendReview(x, 'T3', true);
    assert.equal(x.adapter.sends.length, n + 1, 'the held review goes out');
    await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.task('T3').state, 'verified_done');
    const st = x.d.deliveryStatus();
    assert.equal(
      st.blocked?.cause,
      'pr_merged',
      'at completion: merged without the later work, which is pushed; then the stop that says so'
    );
    assert.equal(L.remoteSha(x.root, x.d.deliveryRecord().branch), x.d.deliveryRecord().head);
  } finally {
    x.cleanup();
  }
});

// C2: with a task open, a reading of the same cause leaves the stop word for word (0.13.0 rewrote it when the request moved to another wrong
// base), and pr_merged is not cleared by a reading that shows the request merged with work still to come (a guard: 0.13.0 kept it too).
test('C2: with a task open the same cause stays word for word, and pr_merged stays while the request is merged with work to come (v0.13.2: the same cause with other facts is rewritten)', async () => {
  const L = await lab2();
  {
    const x = await opened(L);
    try {
      L.setBase(x.root, 1, 'staging');
      await x.d.deliver();
      const first = x.d.deliveryRecord().blocked;
      assert.equal(first.cause, 'pr_base');
      await held(L, x, 'T2', 'T1');
      const r = await deliverOpen(L, x, 'T2');
      assert.deepEqual({ ...r.st.blocked, unreadAt: undefined }, { ...first, unreadAt: undefined }, 'word for word');
      assert.equal(x.d.task('T2').reason, 'delivery_blocked');
      // v0.13.2 (A.4, test-changes.md): another wrong base is the same cause with other facts: the stop is told as read now (0.13.1 kept it
      // word for word, the plan's error), and the task stays held.
      L.setBase(x.root, 1, 'dev');
      const again = await deliverOpen(L, x, 'T2');
      assert.equal(again.st.blocked.cause, 'pr_base');
      assert.match(
        again.st.blocked.detail[0],
        /targets dev/,
        'another wrong base, the same cause: told with the base as read now'
      );
      assert.equal(x.d.task('T2').reason, 'delivery_blocked');
    } finally {
      x.cleanup();
    }
  }
  const x = await opened(L);
  try {
    L.mergePr(x.root, 1);
    await x.d.deliver();
    await laterTask(L, x);
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'pr_merged');
    await held(L, x, 'T3', 'T2');
    const r = await deliverOpen(L, x, 'T3');
    assert.equal(r.st.blocked?.cause, 'pr_merged', 'still merged with work to come');
    assert.equal(x.d.task('T3').reason, 'delivery_blocked');
  } finally {
    x.cleanup();
  }
});

// C3: no circle is left. For every delivery stop: a task is open and its send held by the stop; the owner removes the cause; `./director
// deliver` (writing nothing) clears the stop; the held send goes out. The table in docs/DESIGN-0.13.1.md (C.3) names each stop, what
// removes its cause and what reads it again. abandoned_work is not here: it cannot stand while a task of its plan is open (the table says why).
type Case = { cause: string; make: (L: any) => Promise<{ x: any; id: string }>; fix: (L: any, x: any) => void };
const prPlan = (L: any, x: any, ids: [string, string[]][]) =>
  x.d.approve(
    x.d.setPlan(
      L.spec(
        'to main',
        ids.map(([id, dep]) => L.task(id, dep)),
        { mode: 'pr', base: 'main' }
      )
    )
  );
const heldNow = async (L: any, x: any, id: string) => {
  await assert.rejects(L.sendWork(x, id, { [`${id}.txt`]: id }), /delivery is blocked/);
  assert.equal(x.d.task(id).reason, 'delivery_blocked');
};
const lockOf = (x: any) => join(x.project, '.git', 'refs', 'heads', `${x.d.deliveryPreflight().branch}.lock`);
const STOPS: Case[] = [
  {
    cause: 'preflight',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      L.put(x, { 'stray.txt': 'x' });
      await heldNow(L, x, 'T1');
      return { x, id: 'T1' };
    },
    fix: (L, x) => L.put(x, { 'stray.txt': null })
  },
  {
    cause: 'branch_failed',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      mkdirSync(dirname(lockOf(x)), { recursive: true });
      writeFileSync(lockOf(x), '');
      await heldNow(L, x, 'T1');
      return { x, id: 'T1' };
    },
    fix: (L, x) => rmSync(lockOf(x))
  },
  {
    cause: 'head_moved',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      await settle(L, x, 'T1');
      L.sh(x.project, 'switch', '-q', 'main');
      await heldNow(L, x, 'T2');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.sh(x.project, 'switch', '-q', x.d.deliveryRecord().branch)
  },
  {
    cause: 'commit_failed',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      L.hook(x, true);
      await settle(L, x, 'T1');
      await heldNow(L, x, 'T2');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.hook(x, null)
  },
  {
    cause: 'secret',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      await settle(L, x, 'T1', { 'T1.txt': 'T1', '.env': 'TOKEN=1\n' });
      await heldNow(L, x, 'T2');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.put(x, { '.env': null })
  },
  {
    cause: 'hook_changed_files',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      const h = join(x.project, '.git', 'hooks', 'post-commit');
      writeFileSync(h, '#!/bin/sh\necho changed > hooked.txt\n');
      chmodSync(h, 0o755);
      await settle(L, x, 'T1');
      await heldNow(L, x, 'T2');
      return { x, id: 'T2' };
    },
    fix: (L, x) => {
      rmSync(join(x.project, '.git', 'hooks', 'post-commit'));
      L.put(x, { 'hooked.txt': null });
    }
  },
  {
    cause: 'unattributed',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      await settle(L, x, 'T1');
      L.put(x, { 'stray.txt': 'x' });
      await heldNow(L, x, 'T2');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.put(x, { 'stray.txt': null })
  },
  {
    cause: 'error',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [
        ['T1', []],
        ['T2', ['T1']]
      ]);
      x.d.commitTask = () => {
        throw new Error('the disk is full');
      };
      await settle(L, x, 'T1');
      await heldNow(L, x, 'T2');
      return { x, id: 'T2' };
    },
    fix: (L, x) => {
      delete x.d.commitTask;
    }
  },
  {
    cause: 'push_failed',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      const h = join(x.bare, 'hooks', 'pre-receive');
      writeFileSync(h, '#!/bin/sh\necho refused by the remote >&2\nexit 1\n');
      chmodSync(h, 0o755);
      await settle(L, x, 'T1');
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: (L, x) => rmSync(join(x.bare, 'hooks', 'pre-receive'))
  },
  {
    cause: 'pr_failed',
    make: async L => {
      const x = L.labFixture();
      prPlan(L, x, [['T1', []]]);
      L.refuseCreates(x.root, 1);
      await settle(L, x, 'T1');
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: () => {}
  },
  {
    cause: 'gh_unavailable',
    make: async L => {
      const x = await opened(L);
      L.authFail(x.root, true);
      L.refuseViews(x.root, 1);
      await x.d.deliver();
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.authFail(x.root, false)
  },
  {
    cause: 'pr_base',
    make: async L => {
      const x = await opened(L);
      L.setBase(x.root, 1, 'staging');
      await x.d.deliver();
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.setBase(x.root, 1, 'main')
  },
  {
    cause: 'pr_closed',
    make: async L => {
      const x = await opened(L);
      L.closePr(x.root, 1);
      await x.d.deliver();
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.reopenPr(x.root, 1)
  },
  {
    cause: 'pr_merged',
    make: async L => {
      const x = await opened(L);
      L.mergePr(x.root, 1);
      await x.d.deliver();
      await laterTask(L, x);
      await held(L, x, 'T3', 'T2');
      return { x, id: 'T3' };
    },
    fix: (L, x) => {
      L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
    }
  },
  {
    cause: 'pr_branch',
    make: async L => {
      const x = await opened(L);
      L.foreignPush(x.root, x.d.deliveryRecord().branch);
      await x.d.deliver();
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.forceBranch(x.root, x.d.deliveryRecord().branch, x.d.deliveryRecord().tasks.T1.commit)
  },
  {
    cause: 'pr_unverified',
    make: async L => {
      const x = await opened(L);
      L.oldGh(x.root, true);
      await x.d.deliver();
      await held(L, x, 'T2', 'T1');
      return { x, id: 'T2' };
    },
    fix: (L, x) => L.oldGh(x.root, false)
  },
  {
    cause: 'push_destination',
    make: async L => {
      const x = await opened(L);
      L.otherRepo(x.root, 'other/demo');
      L.setPushUrls(x, ['git@github.com:other/demo.git']);
      await laterTask(L, x);
      await held(L, x, 'T3', 'T2');
      return { x, id: 'T3' };
    },
    fix: (L, x) => L.setPushUrls(x, [])
  }
];
for (const c of STOPS)
  test(`C3: ${c.cause} with a task open: the owner removes the cause, ./director deliver writes nothing and clears it, the held send goes out`, async () => {
    const L = await lab2(),
      { x, id } = await c.make(L);
    try {
      assert.equal(x.d.deliveryRecord().blocked?.cause, c.cause, `the stop is ${c.cause}`);
      assert.ok(!['verified_done', 'accepted'].includes(x.d.task(id).state), 'a task is open');
      c.fix(L, x);
      const r = await deliverOpen(L, x, id);
      assert.equal(
        r.st.blocked,
        null,
        `${c.cause}: cleared once its cause is gone (${JSON.stringify(r.st.blocked)?.slice(0, 300)})`
      );
      await goesOut(L, x, id);
    } finally {
      x.cleanup();
    }
  });

// C1: deliver with a task open reads all that a step at completion reads: the requests, the remote's branch (git ls-remote) when no request
// is open from it, and where a push goes when the branch is not read at the engine's head. It writes nothing.
test("C1: deliver with a task open reads the remote's branch and where a push goes, as a step at completion does, and writes nothing", async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    prPlan(L, x, [
      ['T1', []],
      ['T2', ['T1']]
    ]);
    await settle(L, x, 'T1');
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    const r = await deliverOpen(L, x, 'T2'),
      seen = r.t.all.map(a => a.join(' '));
    assert.ok(
      seen.some(s => s.startsWith('gh pr list --head')),
      'the open requests'
    );
    assert.ok(
      seen.some(s => s.startsWith('git ls-remote --heads origin')),
      `the remote's branch: ${seen.join(' | ')}`
    );
    assert.ok(
      seen.some(s => s.startsWith('git remote get-url --push --all origin')),
      'where a push goes (the branch is not on the remote yet)'
    );
    assert.equal(r.st.blocked, null);
    assert.equal(L.remoteSha(x.root, x.d.deliveryRecord().branch), null, 'nothing pushed');
    // Someone else's commit on the remote's branch, nothing on record: with a task open the reading now finds it (0.13.0 did not read it).
    L.sh(x.project, 'push', '-q', 'origin', `${x.d.deliveryRecord().start}:refs/heads/${x.d.deliveryRecord().branch}`);
    L.foreignPush(x.root, x.d.deliveryRecord().branch);
    // A reading that fails with a task open (the remote cannot be read) raises no stop: it proves nothing, and nothing is pushed then anyway.
    L.remoteDown(x.root, true);
    const down = await deliverOpen(L, x, 'T2');
    assert.equal(down.st.blocked, null, 'a failed reading raises no stop with a task open');
    L.remoteDown(x.root, false);
    const again = await deliverOpen(L, x, 'T2');
    assert.equal(again.st.blocked?.cause, 'pr_branch', "the remote's branch is someone else's: a stop, now");
  } finally {
    x.cleanup();
  }
});

// T4: a failed reading under a stop of the branch: deliver's status and the report showed a time of a next try, though nothing tries by itself
// while a stop stands. A next try is promised only where something will make it.
test("T4: under a standing stop, a failed reading promises no next try: not in deliver's status, not in the report", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.foreignPush(x.root, x.d.deliveryRecord().branch);
    await laterTask(L, x);
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'pr_branch');
    L.refuseViews(x.root, 5);
    const st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_branch');
    assert.ok(st.blocked.unreadAt);
    assert.equal(st.owed?.nextTry, undefined, `no next try in the status: ${JSON.stringify(st.owed)}`);
    assert.equal(st.prBodyBehind?.nextTry, undefined);
    assert.equal(x.d.bodyRetryPending(), false, 'and indeed nothing tries by itself');
    x.d.close();
    const r = cli(x.state, 'report');
    x.d = new Director(x.state);
    assert.doesNotMatch(r.stdout, /تُعاد المحاولة تلقائيًا/, 'the report promises nothing');
  } finally {
    x.cleanup();
  }
});

// T5: every call of gh names its host: `--repo github.com/OWNER/NAME`, and `gh auth status --hostname github.com`. The lab's gh refuses a
// repository named without its host. (Not verified against a real gh here.)
test("T5: every gh call names github.com: the requests by --repo github.com/OWNER/NAME, the sign-in by --hostname; the lab's gh refuses a repository without its host", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    await laterTask(L, x);
    L.closePr(x.root, 1);
    await x.d.deliver();
    const calls = L.ghCalls(x.root);
    assert.ok(calls.length >= 4);
    for (const c of calls) {
      if (c[0] === 'auth') {
        assert.deepEqual(c, ['auth', 'status', '--hostname', 'github.com'], JSON.stringify(c));
        continue;
      }
      assert.equal(c[c.indexOf('--repo') + 1], 'github.com/acme/demo', `named with its host: ${JSON.stringify(c)}`);
    }
    assert.ok(
      calls.some((c: string[]) => c[0] === 'auth'),
      'the sign-in was asked'
    );
    assert.ok(
      calls.some((c: string[]) => c[1] === 'view'),
      'a request was viewed by its address'
    );
    // The engine never asks gh about a repository it would have to choose itself: with none named, no call at all.
    const G: any = await import('../src/delivery.ts'),
      none: string[][] = [];
    G.setGitTrace((a: string[]) => {
      if (a[0] === 'gh') none.push(a);
    });
    try {
      assert.equal(G.listOpenPrs(x.project, 'b', null).ok, false);
      assert.equal(G.viewPr(x.project, PR(1), null).ok, false);
      assert.equal(
        G.createPr(x.project, { base: 'main', branch: 'b', title: 't', body: 'b', draft: false, repo: null }).ok,
        false
      );
      assert.equal(G.editPr(x.project, PR(1), 'b', null).ok, false);
    } finally {
      G.setGitTrace(null);
    }
    assert.deepEqual(none, [], 'gh is not called without a named repository');
    const bare = spawnSync(
      L.ghScript,
      ['pr', 'list', '--head', 'x', '--state', 'open', '--json', 'url', '--repo', 'acme/demo'],
      { encoding: 'utf8', env: { ...process.env, LAB_GH_DIR: join(x.root, 'gh') } }
    );
    assert.notEqual(bare.status, 0, 'the lab refuses a repository named without its host');
    assert.match(bare.stderr, /host/);
  } finally {
    x.cleanup();
  }
});

// ================================================================== E: texts (R4, R5), and every sentence of 0.12.5 (R6)
// E1, the review's R4: a task verified by its checks alone has no review. The map's guide no longer says every note was seen by a reviewer,
// and the run skill and the plan-complete account say to read the kind of verification from the record before describing a result.
test('E1: the map guide, the run skill and the plan-complete move say a task may be verified by its checks alone, and to read the kind from the record', async () => {
  const map = text('templates/manager/guides/map-and-skills.md'),
    run = text('skills/director-run/SKILL.md');
  assert.doesNotMatch(map, /after the reviewer has seen it;/);
  assert.match(
    map,
    /A note enters the map only when its task becomes `verified_done`: after a reviewer has seen it, or with no reviewer at all when the task was verified by its checks alone/
  );
  assert.match(map, /`\.\/director map` shows which notes a reviewer read/);
  assert.match(run, /checks only/);
  assert.match(run, /read (each task's|the) kind of verification from the record before you describe/);
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const k = `${f.d.get('plan').hash}:T1`;
    f.d.put('task', k, {
      ...f.d.task('T1'),
      state: 'verified_done',
      verification: { kind: 'checks-only', machineChecks: 1 }
    });
    assert.match(f.d.nextStep(undefined), /the plan is complete.*kind of verification/);
  } finally {
    f.cleanup();
  }
});

// E2, the review's R5: the map guide's moment includes a changed file a note relies on, in its index row and its first line; and the sentence
// above the index says what is true of the files below it.
test("E2: the map guide's row and first line name the moment a file a note relies on changed; the sentence above the index is true of every row", () => {
  const agents = text('templates/manager/AGENTS.md'),
    map = text('templates/manager/guides/map-and-skills.md');
  const row = agents.split('\n').find(l => l.startsWith('| `guides/map-and-skills.md` |'))!;
  assert.ok(row);
  assert.match(row, /`\.\/director report` says a file a map note relies on changed/);
  assert.match(map.split('\n')[0], /`\.\/director report` says a file a map note relies on changed/);
  const above = agents.split('\n## What you read, and when\n')[1].split('\n|')[0];
  assert.doesNotMatch(above, /a file's first line says the same moment/, 'not true of every row');
  assert.match(above, /The four guides and the run skill begin with a `Read when:` line/);
  assert.match(above, /the other rows are files of their own form/);
  assert.ok(Buffer.byteLength(agents) <= 14000, 'AGENTS.md within its bound');
});

/** The lead's cut of a text into sentences (tests/v0.13.0 E3's companion; ported from the script of the second verification of 0.13.0). */
function sentences(t: string): string[] {
  const out: string[] = [];
  for (let line of t.replace(/\*\*/g, '').split('\n')) {
    line = line.trim();
    if (!line || line.startsWith('|---')) continue;
    line = line.replace(/^(#+|-|\d+\.)\s+/, '');
    const cells = line.startsWith('|')
      ? line
          .replace(/^\|+|\|+$/g, '')
          .split('|')
          .map(c => c.trim())
      : [line];
    for (const c of cells)
      for (let s of c.split(/(?<=[.:;?!])\s+(?=[A-Z`"'(\[])/)) {
        s = s.replace(/\s+/g, ' ').replace(/^[ .:;]+|[ .:;]+$/g, '');
        if (s.length >= 25) out.push(s);
      }
  }
  return out;
}
const flat = (t: string) => t.replace(/\*\*/g, '').replace(/\s+/g, ' ');
/** sentences.md: | # | Sentence of 0.12.5 | Now | File | What changed | — "Now" holds one or more fragments in «», separated by " ‖ " (a \| in a cell is a |). */
function listed(): { old: string; now: string[]; file: string }[] {
  const t = text('docs/evidence/v0.13.1/sentences.md');
  return t
    .split('\n')
    .filter(l => /^\| \d+ \|/.test(l))
    .map(l => {
      const c = l
        .slice(1, -1)
        .split(/ (?<!\\)\| /)
        .map(x => x.trim().replace(/\\\|/g, '|'));
      assert.equal(c.length, 5, l);
      const unq = (s: string) => s.replace(/^«|»$/g, '');
      return { old: unq(c[1]), now: c[2].split(' ‖ ').map(unq), file: c[3].replace(/^`|`$/g, '') };
    });
}
// E3, the review's R6: removing a part of a sentence from a guide left all five tests of the move passing (rules.md has one quoted phrase per
// row). Every sentence of the 0.12.5 file is in the new instructions word for word, or listed with its present wording and the file that holds it.
test('E3: every sentence of the 0.12.5 AGENTS.md is in the new instructions word for word, or listed in sentences.md with its present wording, which is in the file named', () => {
  const files = [
    'templates/manager/AGENTS.md',
    'skills/director-run/SKILL.md',
    ...readdirSync(join(ROOT, 'templates/manager/guides'))
      .sort()
      .map(n => `templates/manager/guides/${n}`)
  ];
  const corpus = files.map(f => flat(text(f))).join(' '),
    old = sentences(text(OLD)),
    list = listed();
  assert.equal(old.length, 330, 'the 0.12.5 file in sentences');
  const missing = old.filter(s => !corpus.includes(s)),
    named = new Map(list.map(r => [r.old, r]));
  for (const s of missing) {
    const r = named.get(s);
    assert.ok(r, `not word for word and not listed: ${s}`);
    assert.ok(files.includes(r!.file), `${r!.file} is one of the instructions`);
    for (const n of r!.now)
      assert.ok(flat(text(r!.file)).includes(n), `listed as now in ${r!.file}, and not there: ${n}`);
  }
  for (const r of list)
    assert.ok(
      missing.includes(r.old),
      `listed but word for word in the instructions (or not a sentence of 0.12.5): ${r.old}`
    );
});

// E3, the reviewer's own mutant: the clause it removed is caught.
test('E3: the clause the review removed from a guide ("if the owner picks the same family, say what that costs and do as they say") is a sentence the test requires', () => {
  const s = sentences(text(OLD)).filter(x =>
    x.includes('if the owner picks the same family, say what that costs and do as they say')
  );
  assert.equal(s.length, 1);
  assert.ok(!listed().some(r => r.old === s[0]), 'required word for word, not listed');
});

// ================================================================== F: the install says what it stopped (T7)
test('F: the install stops idle relays and any watch, names per manager what it stopped and what brings it back, and starts nothing itself', () => {
  const name = readdirSync(join(ROOT, 'docs', 'install')).find(n => /^install-.*\.sh$/.test(n))!,
    sh = readFileSync(join(ROOT, 'docs', 'install', name), 'utf8');
  const at = (s: string, from = 0) => {
    const i = sh.indexOf(s, from);
    assert.ok(i > 0, `the script has: ${s}`);
    return i;
  };
  const stopAt = at('if ! stop_watch "$M" "$PID"'), // v0.13.3 (C.2, test-changes.md): stop_watch, the package's own cli by path
    done = at('say "DONE: Project Director');
  assert.match(sh.slice(stopAt - 600, stopAt), /ps -o args= -p/, 'which it is: the relay, or a watch someone started');
  const said = sh.slice(at('said_stopped() {'), at('\n}\n', at('said_stopped() {')));
  // v0.13.2 (C.5, test-changes.md): only what was tried is said: collect starts the relay (report and brief do not); a watch, as it ran.
  assert.match(
    said,
    /the manager's next \.\/director collect starts the relay again; report and brief do not start it/
  );
  assert.match(said, /whoever ran it starts it again, as it ran/);
  assert.match(said, /per manager|\$SM: /);
  assert.ok(at('said_stopped', done) > done, 'named after DONE');
  assert.ok(at('STOPPED_LINES="$STOPPED_LINES$M|$KIND|$PID|$OPTS') > stopAt, 'each one recorded as it is stopped');
  assert.match(
    sh.slice(at('stop() {'), at('\n', at('stop() {'))),
    /said_stopped/,
    'and named when the install stops after that'
  );
  assert.doesNotMatch(sh.slice(at('== 6.')), /director watch(?! --stop)/, 'it starts nothing itself');
});
