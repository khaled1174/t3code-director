// v0.13.3 (docs/PLAN-0.13.3.md, A to D; docs/DESIGN-0.13.3.md): the owner is told once when a decision is his, and not when it is no longer.
// A: a delivery stop is told once per occurrence (a stop that returns after being cleared is told again, even with the same facts); only the
// facts of the decision identify its notice (a diagnostic line of a failed process does not); a notice whose need is over when it is handed
// over is not sent; notices written by 0.13.1 and 0.13.2 are adopted, not judged ended. B: no time of a next try is shown after it has passed
// with nothing tried; the run line and the task's line agree on whether `accept` is offered. C: refresh --check and refresh agree on folders
// to be made; the install stops a watch through the package's own cli and says "stopped" only when it is gone; README's wording of the
// replace guarantee; a portability reading of the install script. Every notice test asserts first on what the owner's notify program
// received (tests/notice-lab.ts), then on the record. Each finding was reproduced red on an untouched 0.13.2 (docs/evidence/v0.13.3/).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync, spawn } from 'node:child_process';
import {
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  readdirSync,
  chmodSync,
  statSync,
  existsSync,
  cpSync,
  mkdtempSync,
  realpathSync,
  symlinkSync,
  chownSync
} from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { tmpdir } from 'node:os';
import { fileURLToPath } from 'node:url';
import { lab, bin, FAKE_T3 } from './cli-lab.ts';
import { fixture, plan } from './helpers.ts';
import { Director } from '../src/director.ts';
import { relay, cmd, notifyOn, heard, heardStops, heardShort, teller } from './notice-lab.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const text = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const CLI = join(ROOT, 'src', 'cli.ts');
const INSTALL = () => {
  const n = readdirSync(join(ROOT, 'docs', 'install')).find(n => /^install-.*\.sh$/.test(n))!;
  return {
    name: n,
    path: join(ROOT, 'docs', 'install', n),
    sh: readFileSync(join(ROOT, 'docs', 'install', n), 'utf8')
  };
};
const pause = (ms: number) => new Promise(r => setTimeout(r, ms));

// ------------------------------------------------------------------ the delivery lab, as tests/v0.13.2.test.ts drives it
const lab2 = () => import('./delivery-lab.ts');
async function settle(L: any, x: any, id: string, files: Record<string, string> = { [`${id}.txt`]: id }) {
  await L.sendWork(x, id, files);
  await x.d.tick(x.adapter, L.opts);
  await L.sendReview(x, id, true);
  await x.d.tick(x.adapter, L.opts);
}
const PR = (n: number) => `https://github.com/acme/demo/pull/${n}`;
/** A pull-request plan of one task, verified, pushed, and its request #1 opened by the director (to main); the owner's notify on first. */
async function opened(L: any, x = L.labFixture()) {
  notifyOn(x);
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
  await settle(L, x, 'T1');
  const rec = x.d.deliveryRecord();
  assert.equal(rec.pr.url, PR(1));
  return x;
}
const amend = (L: any, x: any, tasks: [string, string[]][]) =>
  x.d.approve(x.d.prepareAmendment({ tasks: tasks.map(([id, dep]) => L.task(id, dep)) }));
const stopsInInbox = (x: any) => x.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked');

// ------------------------------------------------------------------ the run account, as tests/v0.13.2.test.ts drives it
const finishRun = (f: any, over: any = {}) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', ...over });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
const contractOf = (f: any) => {
  const l = String(f.adapter.sends.at(-1).prompt).split('\n');
  return JSON.parse(l[l.indexOf('<task>') + 1]);
};
const review = (f: any, status: 'pass' | 'fail' | 'inconclusive') => {
  const a = f.d.all('attempt').at(-1),
    c = contractOf(f);
  f.adapter.finish(
    a,
    status === 'pass'
      ? {
          taskId: a.taskId,
          attemptId: a.id,
          status,
          sourceHash: c.sourceHash,
          criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
          findings: []
        }
      : status === 'fail'
        ? {
            taskId: a.taskId,
            attemptId: a.id,
            status,
            sourceHash: c.sourceHash,
            criteria: { AC1: false },
            findings: [
              { severity: 'blocking', criterion: 'AC1', claim: 'wrong', evidence: 'a.js:1', challenge: 'ran it' }
            ]
          }
        : {
            taskId: a.taskId,
            attemptId: a.id,
            status,
            sourceHash: c.sourceHash,
            criteria: { AC1: false },
            findings: 'could not verify'
          }
  );
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};

// ================================================================== A: telling the owner, once per occurrence, and only while it stands
// A (2), the review: a request retargeted staging -> main -> staging: the second stop at staging produced no notice (0.13.1 too).
test('A1: a stop that returns after being cleared, with the same facts, is a new occurrence: the owner receives it again', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    assert.equal((await x.d.deliver()).blocked?.cause, 'pr_base');
    relay(x);
    assert.equal(heardStops(x).length, 1, 'the first stop, received once');
    relay(x);
    assert.equal(heardStops(x).length, 1, 'standing across cycles: not again');
    L.setBase(x.root, 1, 'main');
    assert.equal((await x.d.deliver()).blocked, null, 'cleared');
    relay(x);
    assert.equal(heardStops(x).length, 1);
    L.setBase(x.root, 1, 'staging');
    assert.equal((await x.d.deliver()).blocked?.cause, 'pr_base');
    relay(x);
    const h = heardStops(x);
    assert.equal(
      h.length,
      2,
      `raised again after being cleared, the same facts: received again (${JSON.stringify(h.map(m => m.text))})`
    );
    assert.equal(h[0].text, h[1].text, 'the same facts, the same text');
    relay(x);
    assert.equal(heardStops(x).length, 2, 'and not a third time while it stands');
  } finally {
    x.cleanup();
  }
});
// A (3), the review: two wrong bases recorded before notifications could go out, then the request put right and merged and deliver
// confirmed it: the next cycle sent the owner two messages beginning "delivery stopped".
test('A3: two stops recorded before any hand-over, then the cause removed and delivery confirmed: the next cycle sends no "delivery stopped"', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    await x.d.deliver();
    L.setBase(x.root, 1, 'release-candidate');
    await x.d.deliver();
    assert.equal(x.d.deliveryRecord().blocked?.cause, 'pr_base');
    assert.equal(stopsInInbox(x).length, 2, 'two notices waiting (the facts changed)');
    L.setBase(x.root, 1, 'main');
    L.mergePr(x.root, 1);
    const st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.prDelivered, true);
    relay(x);
    relay(x);
    assert.deepEqual(
      heardStops(x).map(m => m.text),
      [],
      'nothing received: the occurrence was over at hand-over'
    );
    for (const e of stopsInInbox(x))
      assert.equal(x.d.get('inbox', e.id).ownerNotified, 'ended', `${e.id}: marked, not sent`);
    assert.ok(
      x.d.all('event').some((e: any) => e.type === 'owner_notice_withdrawn' && e.reason === 'delivery_blocked'),
      'an event says why'
    );
  } finally {
    x.cleanup();
  }
});
// A (4), the review: D7/D9 failed 3 times in 35: `spawnSync git EPIPE` in one reading and not in the other entered the notice's key. The
// variance injected deterministically: the same failed commit read twice, through the real G.tail, once with Node's diagnostic line.
test('A2: the same stop read twice, once with a diagnostic line of the failed process: one notice, one message', async () => {
  const L = await lab2(),
    G: any = await import('../src/delivery.ts'),
    x = L.labFixture();
  try {
    notifyOn(x);
    x.d.approve(x.d.setPlan(L.spec('branch', [L.task('T1')], { mode: 'branch' })));
    await settle(L, x, 'T1');
    const lines = Array.from({ length: 25 }, (_, i) => `lint line ${i + 1}`).join('\n'),
      sentence =
        'git commit for T1 failed (a hook refused it, or signing failed); nothing was committed and the work is still in the project';
    const read = (diag: boolean) => [
      sentence,
      ...G.tail({ ok: false, code: 1, out: '', err: lines + (diag ? '\nspawnSync git EPIPE' : '') }, 20)
    ];
    x.d.tx(() => (x.d as any).deliveryBlock('commit_failed', read(false), 'T1'));
    relay(x);
    x.d.tx(() => (x.d as any).deliveryBlock('commit_failed', read(true), 'T1'));
    relay(x);
    x.d.tx(() => (x.d as any).deliveryBlock('commit_failed', read(false), 'T1'));
    relay(x);
    assert.equal(heardStops(x).length, 1, `one decision, one message (${heardStops(x).length})`);
    assert.equal(stopsInInbox(x).length, 1, 'one notice on record');
    assert.ok(
      x.d
        .all('event')
        .some(
          (e: any) =>
            e.type === 'delivery_blocked' &&
            (e.diagnostics ?? e.detail).some((l: string) => /spawnSync git EPIPE/.test(l))
        ),
      'the diagnostic line is kept in the events'
    );
  } finally {
    x.cleanup();
  }
});

// ================================================================== B: what the report promises and offers
// B (1), the review's A5 case: the first reading fails before the request exists; a next try is recorded; gh then answers as signed out (or
// the owner's authorization is revoked); the clock is moved past the time shown; two cycles of the real `watch`. The clock of every process is
// moved by a preloaded module. For every state reached: no time is shown that has passed with nothing tried, and nothing is said to be pending.
const A5_STATES: { name: string; lead: 'manager' | 'engine'; after: (x: any) => void }[] = [
  { name: 'gh signed out, the manager leading', lead: 'manager', after: () => {} },
  { name: 'gh signed out, the engine leading', lead: 'engine', after: () => {} },
  { name: "the owner's authorization revoked", lead: 'manager', after: (x: any) => x.d.revoke() }
];
for (const s of A5_STATES)
  test(`B1: a next try recorded before the request exists, then ${s.name}, the clock past the time shown, two real watch cycles: no time is shown that has passed with nothing tried`, async () => {
    const L = await lab2(),
      x = L.labFixture();
    try {
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      L.refuseViews(x.root, 1000, 'exit1');
      await settle(L, x, 'T1');
      const first = x.d.deliveryStatus(),
        next = first.owed?.nextTry;
      assert.equal(first.pr, null, 'no request yet');
      assert.ok(next, `a next try is recorded: ${JSON.stringify(first.owed)}`);
      s.after(x);
      const out = join(x.root, 'gh-out'),
        calls = join(x.root, 'gh-out.log');
      writeFileSync(
        out,
        `#!/bin/sh\necho "$*" >> "${calls}"\necho "To get started with GitHub CLI, please run:  gh auth login" >&2\nexit 4\n`,
        { mode: 0o755 }
      );
      const shift = Date.parse(next) - Date.now() + 60_000,
        clock = join(x.root, 'clock.mjs');
      writeFileSync(clock, `const o=${shift},n=Date.now;Date.now=()=>n()+o;`);
      const env = { DIRECTOR_GH: out, NODE_OPTIONS: `--import ${clock}` };
      const r = relay(x, { ticks: 2, lead: s.lead, env });
      assert.equal(r.status, 0, r.stderr);
      const now = Date.now() + shift;
      x.d.now = () => Date.now() + shift;
      const st = x.d.deliveryStatus(),
        shown = st.owed?.nextTry ?? st.prBodyBehind?.nextTry,
        tried = existsSync(calls) ? readFileSync(calls, 'utf8').split('\n').filter(Boolean) : [];
      assert.ok(
        !shown || Date.parse(shown) > now,
        `past ${next} (now ${new Date(now).toISOString()}): ${shown} still shown; gh was called ${tried.length} times; blocked ${JSON.stringify(st.blocked)?.slice(0, 200)}`
      );
      if (!tried.length) assert.equal(x.d.bodyRetryPending(), false, 'nothing tried: nothing is said to be pending');
      const said = JSON.parse(cmd(x, 'deliver', '--status').stdout);
      const again = said.owed?.nextTry;
      assert.ok(!again || Date.parse(again) > Date.now(), 'deliver --status, read now: no time in the past');
    } finally {
      x.cleanup();
    }
  });
// B (2), the review: T1 at its repair limit with a finding the owner can accept, two runs left, more needed by the others: the run line said
// accept does not apply to this state, T1's own line offered accept, and accept worked; the shortage of the others stayed.
test('B2: a task at its repair limit with an acceptable finding while the others are short: the run line and the task line agree on accept, and the run line says what stays short after it', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...plan(1), maxRuns: 4, maxRepairs: 0 }));
    await f.d.dispatch('T1', null, f.adapter);
    await finishRun(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    await review(f, 'fail');
    assert.equal(f.d.task('T1').reason, 'repair_limit');
    f.d.approve(
      f.d.prepareAmendment({
        tasks: plan(3)
          .tasks.slice(1)
          .map((t: any) => ({ ...t, dependsOn: ['T1'] }))
      })
    );
    // Runs spent elsewhere in the plan (as tests/v0.13.2.test.ts B3 records them): two left, four needed by T2 and T3.
    for (let i = 0; i < 4; i++)
      f.d.put('attempt', `spent-${i}`, {
        id: `spent-${i}`,
        planHash: f.d.get('plan').hash,
        taskId: 'T1',
        kind: 'execute',
        threadId: 'worker',
        state: 'terminal',
        outcome: 'failed'
      });
    const r = f.d.runs()!;
    assert.equal(r.short, true, JSON.stringify(r));
    assert.equal(r.left, 2);
    assert.equal(f.d.unacceptable(f.d.task('T1'), { source: false }), null, 'the owner can accept T1');
    const rep = cmd(f, 'report').stdout,
      lines = rep.split('\n'),
      runLine = lines.filter(l => /التشغيلات|الباقي/.test(l)).join('\n'),
      t1 = rep.slice(rep.indexOf('T1: awaiting_owner'), rep.indexOf('T2:'));
    assert.match(t1, /accept --task T1/, 'the task line offers accept');
    assert.doesNotMatch(runLine, /لا يوجد accept/, `the run line does not deny it:\n${runLine}`);
    assert.match(runLine, /accept --task T1/, `the run line offers it:\n${runLine}`);
    assert.match(runLine, /بعد قبول T1 يبقى/, `and says what stays short after it:\n${runLine}`);
    const said = f.d.runsSaid();
    assert.doesNotMatch(said, /`accept` does not apply/, said);
    assert.match(said, /accept --task T1/);
    assert.match(said, /after accepting T1, the other tasks still need at least 4 runs and 2 are left/, said);
    assert.equal(f.d.accept('T1', 'take it'), 'findings');
    assert.equal(f.d.runs()!.short, true, 'the others stay short, as said');
  } finally {
    f.cleanup();
  }
});

// ================================================================== C: install and refresh do what their check says
// The permission tests run as an unprivileged user: root passes every permission check. As root the command is run through setpriv as
// uid 1000; without setpriv (or as root on a machine without that user) the test is skipped and says why.
const ROOTLY = typeof process.getuid === 'function' && process.getuid() === 0;
const SETPRIV = ROOTLY
  ? spawnSync('setpriv', ['--version'], { encoding: 'utf8' }).status === 0 &&
    spawnSync('id', ['-u', '1000'], { encoding: 'utf8' }).status === 0
  : false;
const UNPRIV =
  !ROOTLY || SETPRIV
    ? {}
    : {
        skip: 'the suite runs as root and cannot drop to an unprivileged user here (no setpriv or no uid 1000): root passes every permission check, so this test would prove nothing'
      };
const asUser = (args: string[], env: Record<string, string> = {}) =>
  spawnSync(
    ROOTLY ? 'setpriv' : args[0],
    ROOTLY ? ['--reuid', '1000', '--regid', '1000', '--clear-groups', ...args] : args.slice(1),
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1', ...env } }
  );
const give = (dir: string) => {
  if (ROOTLY) spawnSync('chown', ['-R', '1000:1000', dir]);
};
const refreshAs = (state: string, ...extra: string[]) =>
  asUser([process.execPath, '--experimental-strip-types', '--no-warnings', CLI, 'refresh', ...extra, '--state', state]);
// C (2), the review: prompts/skills absent and its parent prompts read-only, as an ordinary user: refresh --check --json succeeded and
// foresaw making the folder; refresh failed with EACCES.
test(
  'C1: a folder refresh must make, whose nearest existing parent cannot be written: the check names it with what to do, and refresh writes nothing (as an unprivileged user)',
  UNPRIV,
  () => {
    const l = lab();
    try {
      assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
      rmSync(join(l.mgr, 'prompts', 'skills'), { recursive: true });
      give(l.root);
      chmodSync(join(l.mgr, 'prompts'), 0o555);
      const state = join(l.mgr, 'instance', 'state.sqlite'),
        c = refreshAs(state, '--check', '--json');
      assert.equal(c.status, 1, `the check sees the conflict: ${c.stdout}${c.stderr}`);
      const j = JSON.parse(c.stdout);
      assert.ok(
        j.conflicts.some((x: string) => /^prompts\/: .*chmod u\+w prompts/.test(x)),
        JSON.stringify(j)
      );
      const before = readdirSync(l.mgr).sort().join(','),
        r = refreshAs(state);
      assert.notEqual(r.status, 0);
      assert.doesNotMatch(r.stderr, /EACCES/, 'named before anything is written, not met');
      assert.match(r.stderr, /prompts\/: /);
      assert.equal(readdirSync(l.mgr).sort().join(','), before);
      assert.equal(existsSync(join(l.mgr, 'prompts', 'skills')), false);
    } finally {
      try {
        chmodSync(join(l.mgr, 'prompts'), 0o755);
      } catch {}
      l.cleanup();
    }
  }
);
test(
  'C1: a folder two levels deep to be made under a parent that cannot be written: named by the check, refresh writes nothing (as an unprivileged user)',
  UNPRIV,
  () => {
    const l = lab();
    try {
      assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
      rmSync(join(l.mgr, '.claude', 'skills'), { recursive: true });
      give(l.root);
      chmodSync(join(l.mgr, '.claude'), 0o555);
      const state = join(l.mgr, 'instance', 'state.sqlite'),
        c = refreshAs(state, '--check', '--json');
      assert.equal(c.status, 1, `${c.stdout}${c.stderr}`);
      assert.ok(
        JSON.parse(c.stdout).conflicts.some((x: string) => /^\.claude\/: .*chmod u\+w \.claude/.test(x)),
        c.stdout
      );
      const r = refreshAs(state);
      assert.notEqual(r.status, 0);
      assert.doesNotMatch(r.stderr, /EACCES/);
      assert.equal(existsSync(join(l.mgr, '.claude', 'skills')), false);
      chmodSync(join(l.mgr, '.claude'), 0o755);
      const ok = refreshAs(state);
      assert.equal(ok.status, 0, ok.stderr);
      assert.equal(
        existsSync(join(l.mgr, '.claude', 'skills', 'director-run', 'SKILL.md')),
        true,
        'once it can be written, refresh makes them'
      );
    } finally {
      try {
        chmodSync(join(l.mgr, '.claude'), 0o755);
      } catch {}
      l.cleanup();
    }
  }
);

// ------------------------------------------------------------------ C.2: the whole install, on a package copy, with a stand-in npm
/**
 * A package to install over (this tree's src, bin, templates, skills and prompts, at version 0.0.0-test), the install script with its
 * preinstall check and the patch that takes the version to the script's TARGET, a stand-in `npm` whose test passes, and one adopted manager.
 */
function installLab() {
  const { sh, name } = INSTALL(),
    target = /^TARGET="([^"]+)"$/m.exec(sh)![1],
    root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-install-'))),
    pkg = join(root, 'pkg', 'project-director'),
    here = join(root, 'here');
  mkdirSync(pkg, { recursive: true });
  mkdirSync(here);
  for (const p of ['src', 'bin', 'templates', 'skills', 'prompts'])
    cpSync(join(ROOT, p), join(pkg, p), { recursive: true });
  const pj = JSON.parse(text('package.json'));
  writeFileSync(join(pkg, 'package.json'), JSON.stringify({ ...pj, version: '0.0.0-test' }, null, 2) + '\n');
  symlinkSync(join(ROOT, 'node_modules'), join(pkg, 'node_modules'));
  const next = join(root, 'next.json');
  writeFileSync(next, JSON.stringify({ ...pj, version: target }, null, 2) + '\n');
  const diff = spawnSync(
    'diff',
    ['-u', '--label', 'a/package.json', '--label', 'b/package.json', join(pkg, 'package.json'), next],
    { encoding: 'utf8' }
  ).stdout;
  writeFileSync(join(here, `project-director-v0.0.0-test-to-v${target}.patch`), diff);
  cpSync(join(ROOT, 'docs', 'install', name), join(here, name));
  cpSync(join(ROOT, 'docs', 'install', 'preinstall-check.mjs'), join(here, 'preinstall-check.mjs'));
  const shims = join(root, 'shims');
  mkdirSync(shims);
  writeFileSync(join(shims, 'npm'), '#!/bin/sh\necho "# tests 1"\necho "# pass 1"\necho "# fail 0"\nexit 0\n', {
    mode: 0o755
  });
  // A manager of that package, adopted through the scripted T3.
  const project = join(root, 'my-app'),
    mgr = join(root, 'manager-my-app'),
    t3 = join(root, 't3'),
    world = join(root, 'world.json');
  mkdirSync(project);
  writeFileSync(join(project, 'app.txt'), 'x');
  writeFileSync(t3, FAKE_T3, { mode: 0o755 });
  const th = (id: string, projectId: string, path: string, model: string) => ({
    threadId: id,
    projectId,
    title: id,
    link: `t3-thread://v2/env-1/${id}`,
    status: 'completed',
    latestRunId: null,
    activeRunId: null,
    model,
    worktreePath: null,
    archived: false,
    pendingRequestCount: 0,
    blockedOnThreadWait: false,
    pendingBackgroundTasks: [],
    _path: path
  });
  writeFileSync(
    world,
    JSON.stringify({
      messages: {},
      threads: {
        M: th('M', 'p-manager', mgr, 'claude-opus-5-5'),
        W: th('W', 'p-app', project, 'claude-opus-5-5'),
        R: th('R', 'p-app', project, 'gpt-6.2-sol')
      }
    })
  );
  const env = { ...process.env, T3_BIN: t3, FAKE_T3_WORLD: world, DIRECTOR_NO_RELAY: '1' };
  assert.equal(spawnSync(join(pkg, 'bin', 'director'), ['new', '--dir', mgr], { encoding: 'utf8', env }).status, 0);
  const a = spawnSync(
    join(mgr, 'director'),
    ['adopt', '--project', project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M'],
    { encoding: 'utf8', env }
  );
  assert.equal(a.status, 0, a.stderr);
  const install = () =>
    spawnSync('bash', [join(here, name), pkg, mgr], {
      encoding: 'utf8',
      timeout: 300000,
      env: { ...process.env, PATH: `${shims}:${process.env.PATH}`, PD_LEASE_WAIT_MS: '1000' }
    });
  const version = () => JSON.parse(readFileSync(join(pkg, 'package.json'), 'utf8')).version;
  return {
    root,
    pkg,
    mgr,
    env,
    target,
    install,
    version,
    cleanup: () => rmSync(root, { recursive: true, force: true })
  };
}
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
  } catch {
    return false;
  }
  return !/^Z/.test(spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' }).stdout.trim());
};
const relayPidOf = (mgr: string) => {
  try {
    return JSON.parse(readFileSync(join(mgr, 'instance', 'relay.json'), 'utf8')).pid as number;
  } catch {
    return null;
  }
};
// C (1), the review: a manager whose ./director lost its execute bit, with a watch running: the install ran ./director watch --stop, which
// the system refused, announced the watch stopped, then found the process alive and stopped before the package was touched.
test("C2: a launcher without its execute bit and a watch running: the install stops the watch through the package's cli, says so once it is gone, completes, and the launcher is restored", async () => {
  const x = installLab();
  try {
    const w = spawn(join(x.mgr, 'director'), ['watch', '--interval', '1'], {
      env: x.env,
      stdio: 'ignore',
      detached: true
    });
    w.unref();
    let pid: number | null = null;
    for (let i = 0; i < 100 && !(pid && alive(pid)); i++) {
      await pause(100);
      pid = relayPidOf(x.mgr);
    }
    assert.ok(pid && alive(pid), 'a watch runs');
    chmodSync(join(x.mgr, 'director'), 0o644);
    const r = x.install(),
      out = r.stdout + r.stderr;
    assert.equal(r.status, 0, out.slice(-3000));
    assert.match(out, /^DONE: /m);
    assert.match(out, new RegExp(`a watch \\(pid ${pid}\\) is stopped now`), out.slice(-3000));
    assert.equal(alive(pid!), false, 'the watch is gone');
    assert.equal(x.version(), x.target);
    assert.equal(statSync(join(x.mgr, 'director')).mode & 0o777, 0o755, 'the launcher is restored');
  } finally {
    const p = relayPidOf(x.mgr);
    if (p && alive(p)) process.kill(p, 'SIGKILL');
    x.cleanup();
  }
});
test('C2: a watch that does not die: the install says what it tried and what it found, names the pid, and stops before the package is touched', async () => {
  const x = installLab();
  try {
    const stand = join(x.root, 'standin.cjs');
    writeFileSync(stand, `process.on('SIGTERM',()=>{});setInterval(()=>{},1000);`);
    const s = spawn(
      process.execPath,
      [stand, 'watch', '--interval', '1', '--state', join(x.mgr, 'instance', 'state.sqlite')],
      { stdio: 'ignore', detached: true }
    );
    s.unref();
    await pause(300);
    writeFileSync(
      join(x.mgr, 'instance', 'relay.json'),
      JSON.stringify({ pid: s.pid, startedAt: new Date().toISOString() })
    );
    const r = x.install(),
      out = r.stdout + r.stderr;
    assert.equal(r.status, 1, out.slice(-3000));
    assert.doesNotMatch(out, /is stopped now/, 'never says stopped');
    assert.match(out, new RegExp(`pid ${s.pid}`));
    assert.match(out, /is still running/, out.slice(-3000));
    assert.match(out, /^STOPPED: /m);
    assert.equal(x.version(), '0.0.0-test', 'the package was not touched');
    assert.equal(alive(s.pid!), true, 'it was not killed outright');
    process.kill(s.pid!, 'SIGKILL');
  } finally {
    x.cleanup();
  }
});
// C (3): README says more about the replace guarantee than the design note does.
test('C3: README says of a refresh exactly what the design note says: before the renames nothing changes; among them some files may be replaced, the index last, and refresh again completes it', () => {
  const readme = text('docs/GUIDE.md').replace(/\s+/g, ' ');
  assert.doesNotMatch(readme, /so a refresh that fails on the way changes nothing/, 'not the wider claim');
  assert.match(
    readme,
    /a failure before the renames begin changes no file; a failure among the renames can leave some files replaced and others not, the index last, and running `\.\/director refresh` again completes it/
  );
});

// ================================================================== A.4, A.6: records written by 0.13.1 and 0.13.2, adopted
// Made by running those versions (tests/fixtures/v0.13.3/make-records.ts, its output beside it). Each is moved to a folder of this test's
// own (the path it was made in, and the node that ran its notify program, replaced in the record and in the lab's files), opened by this
// version under each lead, and run through real watch cycles. Expected: one message in total for a need that stands (none more when the
// earlier version already sent it), none for one that is over at hand-over, and after it ends and arises again, one more.
const FIX = join(ROOT, 'tests', 'fixtures', 'v0.13.3'),
  MANIFEST: any[] = JSON.parse(text('tests/fixtures/v0.13.3/manifest.json'));
async function openFixture(name: string) {
  const m = MANIFEST.find(x => x.case === name)!,
    root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-fixture-open-')));
  // The lead: kept as base64 text (`<case>.tgz.b64`), because an upgrade is a text patch (`diff -ruN`, `patch -p1`) and a binary file does not travel in one.
  const tgz = join(root, 'fixture.tgz');
  writeFileSync(tgz, Buffer.from(readFileSync(join(FIX, `${name}.tgz.b64`), 'utf8'), 'base64'));
  assert.equal(spawnSync('tar', ['-xzf', tgz, '-C', root]).status, 0, `tar -xzf ${name}`);
  rmSync(tgz);
  const { DatabaseSync } = await import('node:sqlite'),
    state = join(root, m.state),
    db = new DatabaseSync(state);
  db.prepare('UPDATE records SET value=replace(replace(value,?,?),?,?)').run(
    m.root,
    root,
    JSON.stringify(m.node).slice(1, -1),
    JSON.stringify(process.execPath).slice(1, -1)
  );
  db.close();
  for (const f of ['world.json', 'tell.cjs'])
    if (existsSync(join(root, f)))
      writeFileSync(join(root, f), readFileSync(join(root, f), 'utf8').split(m.root).join(root));
  const before = existsSync(join(root, 'heard.jsonl'))
    ? readFileSync(join(root, 'heard.jsonl'), 'utf8').split('\n').filter(Boolean).length
    : 0;
  rmSync(join(root, 'heard.jsonl'), { force: true });
  if (name.startsWith('stop-')) {
    await lab2();
    process.env.LAB_GH_DIR = join(root, 'gh');
  }
  const f: any = {
    d: new Director(state),
    root,
    state,
    before,
    cleanup() {
      try {
        this.d.close();
      } catch {}
      rmSync(root, { recursive: true, force: true });
    }
  };
  return f;
}
/** The shortage ends: the owner accepts T1 with the reviewer's finding on record; the runs left cover T2. */
const endShort = (f: any) => {
  assert.equal(f.d.accept('T1', 'take it as it is'), 'findings');
  assert.equal(f.d.runs()!.short, false);
};
/**
 * It arises again: the manager sends T2 through its command line (the scripted T3 runs it at once), collects it, asks the review, which
 * fails, and collects that: four runs used, one left, two needed. Under the engine's lead the relay does the same by itself.
 */
function shortAgain(f: any, lead: 'manager' | 'engine') {
  if (lead === 'engine') {
    const r = relay(f, { lead, ticks: 6, env: { FAKE_T3_REVIEW_FAIL: 'the second result is wrong' } });
    assert.equal(f.d.task('T2').state, 'needs_fix', r.stdout.slice(-800));
    assert.equal(f.d.runsHeld(), true, `short again: ${JSON.stringify(f.d.runs())}`);
    return;
  }
  const dir = join(f.root, 'directions');
  mkdirSync(dir, { recursive: true });
  writeFileSync(
    join(dir, 'first.txt'),
    'Since the last task: T1 accepted.\nFocus: the task as approved\nWatch: the approved criteria.\nDone when: the approved checks pass.'
  );
  writeFileSync(
    join(dir, 'review.txt'),
    'Judge: every criterion\nChallenge: what the tests could be missing.\nEvidence: The director attaches the results of the approved checks on this source hash below.'
  );
  const run = (env: Record<string, string>, ...a: string[]) => {
    f.d.close();
    try {
      const r = spawnSync(
        process.execPath,
        ['--experimental-strip-types', '--no-warnings', CLI, ...a, '--state', f.state],
        {
          encoding: 'utf8',
          env: {
            ...process.env,
            T3_BIN: join(f.root, 't3'),
            FAKE_T3_WORLD: join(f.root, 'world.json'),
            DIRECTOR_NO_RELAY: '1',
            ...env
          }
        }
      );
      assert.equal(r.status, 0, `${a.join(' ')}: ${r.stdout}${r.stderr}`);
    } finally {
      f.d = new Director(f.state);
    }
  };
  run({}, 'dispatch', '--task', 'T2', '--direction-file', join(dir, 'first.txt'));
  run({}, 'collect', '--task', 'T2');
  run(
    { FAKE_T3_REVIEW_FAIL: 'the second result is wrong' },
    'verify',
    '--task',
    'T2',
    '--direction-file',
    join(dir, 'review.txt')
  );
  run({}, 'collect', '--task', 'T2');
  assert.equal(f.d.task('T2').state, 'needs_fix');
  assert.equal(f.d.runsHeld(), true, `short again: ${JSON.stringify(f.d.runs())}`);
}
const FIXTURE_CASES = MANIFEST.map(m => m.case as string);
for (const name of FIXTURE_CASES)
  for (const lead of ['manager', 'engine'] as const) {
    const sent = name.endsWith('-sent'),
      short = name.startsWith('short-'),
      env = {};
    test(`A6: ${name}, opened under the ${lead}'s lead: the need stands (${sent ? 'no message more' : 'one message'}), ends (none), arises again (one more)`, async () => {
      const f = await openFixture(name),
        got = () => (short ? heardShort(f) : heardStops(f)).length;
      try {
        assert.equal(f.before, sent ? (short ? 1 : 2) : 0, "the earlier version's own notify pass, as made");
        for (let i = 0; i < 2; i++) relay(f, { lead, env });
        assert.equal(
          got(),
          sent ? 0 : 1,
          `the need stands: ${sent ? 'already sent by the earlier version' : 'sent once'} (${JSON.stringify(heard(f).map(m => m.text.slice(0, 60)))})`
        );
        if (short) endShort(f);
        else {
          const L = await lab2();
          L.setBase(f.root, 1, 'main');
          assert.equal((await f.d.deliver()).blocked, null);
        }
        relay(f, {
          lead,
          ticks: 1,
          env: short && lead === 'engine' ? { FAKE_T3_REVIEW_FAIL: 'the second result is wrong' } : env
        });
        assert.equal(got(), sent ? 0 : 1, 'it ended: nothing more');
        if (short) shortAgain(f, lead);
        else {
          const L = await lab2();
          L.setBase(f.root, 1, 'staging');
          assert.equal((await f.d.deliver()).blocked?.cause, 'pr_base');
        }
        for (let i = 0; i < 2; i++) relay(f, { lead, env });
        assert.equal(
          got(),
          (sent ? 0 : 1) + 1,
          `it arose again: one more (${JSON.stringify(heard(f).map(m => m.text.slice(0, 60)))})`
        );
      } finally {
        f.cleanup();
      }
    });
    if (!sent)
      test(`A6: ${name}, opened under the ${lead}'s lead, its need over before any hand-over: no message`, async () => {
        const f = await openFixture(name),
          got = () => (short ? heardShort(f) : heardStops(f)).length;
        try {
          if (short) endShort(f);
          else {
            const L = await lab2();
            L.setBase(f.root, 1, 'main');
            assert.equal((await f.d.deliver()).blocked, null);
          }
          for (let i = 0; i < 2; i++) relay(f, { lead, env });
          assert.equal(
            got(),
            0,
            `over at hand-over: not sent (${JSON.stringify(heard(f).map(m => m.text.slice(0, 60)))})`
          );
        } finally {
          f.cleanup();
        }
      });
  }

// ================================================================== A.5: the notice table (docs/DESIGN-0.13.3.md), one test per cell
// The relay's cycle as `watch` runs it: tick under the lead, then the notify pass (src/tell.ts tellOwner), which hands each notice to the
// owner's notify program; the program appends every message it is given to a log, which is the oracle.
const tell = () => import('../src/tell.ts');
async function cycle(x: any, lead: 'manager' | 'engine') {
  try {
    await x.d.tick(
      x.adapter,
      lead === 'engine'
        ? { advance: true, notify: 'exceptions' }
        : { collect: true, notify: 'decisions', whenIdle: true }
    );
  } catch {}
  (await tell()).tellOwner(x.d);
}
const cycles = async (x: any, lead: 'manager' | 'engine', n = 2) => {
  for (let i = 0; i < n; i++) await cycle(x, lead);
};
type Need = 'S' | 'D-pr' | 'D-local';
type World = {
  x: any;
  make: () => Promise<void>;
  end: () => Promise<void>;
  again: () => Promise<void>;
  change: () => Promise<void>;
  count: () => number;
};
/** S: two tasks, five runs; T1 executed and its review failed: four runs needed, three left. */
async function shortWorld(): Promise<World> {
  const x: any = fixture();
  x.d.approve(x.d.setPlan({ ...plan(2), maxRuns: 5, tasks: plan(2).tasks.map((t: any) => ({ ...t, dependsOn: [] })) }));
  const t2fails = async () => {
    if (x.d.task('T2').state === 'ready') await x.d.dispatch('T2', null, x.adapter);
    const ex = x.d
      .all('attempt')
      .filter((a: any) => a.taskId === 'T2' && a.kind === 'execute')
      .at(-1);
    x.adapter.finish(ex, { taskId: 'T2', attemptId: ex.id, status: 'reported_done' });
    await x.d.tick(x.adapter, { collect: true, notify: 'none' });
    if (!x.d.all('attempt').some((a: any) => a.taskId === 'T2' && a.kind === 'review'))
      await x.d.dispatchReview('T2', 'review', x.adapter);
    await review(x, 'fail');
    assert.equal(x.d.task('T2').state, 'needs_fix');
    assert.equal(x.d.runsHeld(), true, JSON.stringify(x.d.runs()));
  };
  return {
    x,
    count: () => heardShort(x).length,
    make: async () => {
      await x.d.dispatch('T1', null, x.adapter);
      await finishRun(x);
      await x.d.dispatchReview('T1', 'review', x.adapter);
      await review(x, 'fail');
      assert.equal(x.d.runsHeld(), true, JSON.stringify(x.d.runs()));
    },
    end: async () => {
      assert.equal(x.d.accept('T1', 'take it as it is'), 'findings');
      assert.equal(x.d.runs()!.short, false);
    },
    again: t2fails,
    change: async () => {
      x.d.put('attempt', 'spent-elsewhere', {
        id: 'spent-elsewhere',
        planHash: x.d.get('plan').hash,
        taskId: 'T1',
        kind: 'execute',
        threadId: 'worker',
        state: 'terminal',
        outcome: 'failed'
      });
      assert.equal(x.d.runsHeld(), true);
    }
  };
}
/** D-pr: the plan's request #1 opened by the director to main; the stop is pr_base (retargeted to staging), read by deliver. */
async function prWorld(): Promise<World> {
  const L = await lab2(),
    x = L.labFixture();
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
  await settle(L, x, 'T1');
  const to = async (base: string, cause: string | null) => {
    L.setBase(x.root, 1, base);
    assert.equal((await x.d.deliver()).blocked?.cause ?? null, cause);
  };
  return {
    x,
    count: () => heardStops(x).length,
    make: () => to('staging', 'pr_base'),
    end: () => to('main', null),
    again: () => to('staging', 'pr_base'),
    change: () => to('release-candidate', 'pr_base')
  };
}
/** D-local: branch delivery, T1 committed; the stop is unattributed (a file no task owns), read by deliver. */
async function localWorld(): Promise<World> {
  const L = await lab2(),
    x = L.labFixture();
  x.d.approve(x.d.setPlan(L.spec('branch', [L.task('T1')], { mode: 'branch' })));
  await settle(L, x, 'T1');
  const put = async (files: Record<string, string | null>, cause: string | null) => {
    L.put(x, files);
    assert.equal((await x.d.deliver()).blocked?.cause ?? null, cause);
  };
  return {
    x,
    count: () => heardStops(x).length,
    make: () => put({ 'stray.txt': 'x' }, 'unattributed'),
    end: () => put({ 'stray.txt': null }, null),
    again: () => put({ 'stray.txt': 'x' }, 'unattributed'),
    change: () => put({ 'other.txt': 'y' }, 'unattributed')
  };
}
const WORLDS: Record<Need, () => Promise<World>> = { S: shortWorld, 'D-pr': prWorld, 'D-local': localWorld };
const EVENTS = [
  'arises',
  'stands',
  'ends before hand-over',
  'ends after hand-over',
  'arises again, same facts',
  'facts change while it stands'
] as const;
const EXPECT: Record<Need, number[]> = {
  S: [1, 1, 0, 1, 2, 1],
  'D-pr': [1, 1, 0, 1, 2, 2],
  'D-local': [1, 1, 0, 1, 2, 2]
};
const COLUMNS = [
  ['manager', 'start'],
  ['manager', 'late'],
  ['engine', 'start'],
  ['engine', 'late']
] as const;
export const NOTICE_TABLE: { id: string; need: Need; event: string; lead: string; on: string; expected: number }[] = [];
(['S', 'D-pr', 'D-local'] as Need[]).forEach((need, ni) =>
  EVENTS.forEach((event, ei) =>
    COLUMNS.forEach(([lead, on], ci) => {
      const id = `N${String(1 + ni * 24 + ei * 4 + ci).padStart(2, '0')}`,
        expected = EXPECT[need][ei];
      NOTICE_TABLE.push({ id, need, event, lead, on, expected });
      test(`${id} notice table: ${need} × ${event} × the ${lead}'s lead × notifying on ${on === 'start' ? 'from the start' : 'late'}: ${expected} message${expected === 1 ? '' : 's'}`, async () => {
        const w = await WORLDS[need](),
          x = w.x;
        try {
          if (on === 'start') notifyOn(x);
          const late = async () => {
            if (on === 'late') {
              await cycle(x, lead);
              assert.equal(heard(x).length, 0, 'notifying is off: nothing yet');
              await pause(5);
              notifyOn(x);
            }
          };
          if (event === 'ends before hand-over') {
            await w.make();
            await w.end();
            await late();
            await cycles(x, lead);
          } else {
            await w.make();
            await late();
            await cycles(x, lead);
            if (event === 'stands') await cycles(x, lead, 3);
            if (event === 'ends after hand-over' || event === 'arises again, same facts') {
              await w.end();
              await cycles(x, lead);
            }
            if (event === 'arises again, same facts') {
              await w.again();
              await cycles(x, lead);
            }
            if (event === 'facts change while it stands') {
              await w.change();
              await cycles(x, lead);
            }
          }
          assert.equal(w.count(), expected, `received: ${JSON.stringify(heard(x).map(m => m.text.slice(0, 70)))}`);
        } finally {
          x.cleanup();
        }
      });
    })
  )
);

// ================================================================== A.8: the sibling table (docs/DESIGN-0.13.3.md), one receiver test per row
// What happens today to each other kind of notice: whether a need that comes back under the same key is told (the lost rows, fixed), and
// whether a notice is handed over after its need ended (the stale rows, recorded as they are and left).
const sib = async (fn: (x: any) => Promise<void>) => {
  const x: any = fixture();
  try {
    notifyOn(x);
    await fn(x);
  } finally {
    x.cleanup();
  }
};
const told = (x: any, re: RegExp) => heard(x).filter(m => re.test(m.text)).length;
const owner = (x: any) => (async () => (await tell()).tellOwner(x.d))();
test("S01 sibling (lost, fixed): a task's stop the owner cleared that comes back before the task's next run (check_interrupted after retry) is told again", async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    x.adapter.finish(x.d.all('attempt').at(-1), {
      taskId: 'T1',
      attemptId: x.d.all('attempt').at(-1).id,
      status: 'reported_done'
    });
    await x.d.tick(x.adapter, { notify: 'none' });
    const interrupt = async (n: number) => {
      x.d.put('check-job', `job-${n}`, { id: `job-${n}`, taskId: 'T1', state: 'started', pid: null });
      await x.d.tick(x.adapter, { notify: 'none' });
      assert.equal(x.d.task('T1').reason, 'check_interrupted');
      await owner(x);
    };
    await interrupt(1);
    await owner(x);
    assert.equal(told(x, /check_interrupted/), 1, 'told once while it stands');
    x.d.retry('T1');
    assert.equal(x.d.task('T1').state, 'reported_done');
    await interrupt(2);
    assert.equal(
      told(x, /check_interrupted/),
      2,
      `it came back: told again (${JSON.stringify(heard(x).map(m => m.text))})`
    );
  }));
test('S01 sibling (lost, fixed): source drift at the review, accepted, and drift again before the review: told again', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    await finishRun(x);
    assert.ok(x.d.task('T1').checkEvidence);
    writeFileSync(join(x.project, 'cache.txt'), 'one');
    await assert.rejects(x.d.dispatchReview('T1', 'review', x.adapter), /source/);
    assert.equal(x.d.task('T1').reason, 'source_drift');
    await owner(x);
    await owner(x);
    assert.equal(told(x, /source_drift/), 1);
    x.d.accept('T1', 'the cache file is fine');
    await x.d.tick(x.adapter, { collect: true, notify: 'none' });
    assert.ok(x.d.task('T1').checkEvidence, JSON.stringify(x.d.task('T1')).slice(0, 300));
    writeFileSync(join(x.project, 'cache.txt'), 'two');
    await assert.rejects(x.d.dispatchReview('T1', 'review', x.adapter), /source/);
    assert.equal(x.d.task('T1').reason, 'source_drift');
    await owner(x);
    assert.equal(told(x, /source_drift/), 2, `drift again: told again (${JSON.stringify(heard(x).map(m => m.text))})`);
  }));
test('S02 sibling (stale, left): a send that T3 refused is told per attempt; a notice made before the owner retried is still handed over after', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    const { NotSent } = (await import('../src/director.ts')) as any;
    x.adapter.send = async () => {
      throw new NotSent('connection reset');
    };
    await x.d.dispatch('T1', null, x.adapter).catch(() => {});
    x.d.retry('T1');
    await owner(x);
    assert.equal(told(x, /transport_unavailable/), 1, 'handed over after the retry (stale, as today)');
    await x.d.dispatch('T1', null, x.adapter).catch(() => {});
    await owner(x);
    assert.equal(told(x, /transport_unavailable/), 2, 'a new attempt, a new notice');
  }));
test('S03 sibling (stale, left): a check environment that failed is told per run of the checks', async () =>
  sib(async x => {
    const p: any = plan(1);
    p.tasks[0].checks = [{ id: 'AC1', argv: ['/no/such/checker'] }];
    x.d.approve(x.d.setPlan(p));
    await x.d.dispatch('T1', null, x.adapter);
    await finishRun(x);
    assert.equal(x.d.task('T1').reason, 'check_environment');
    await owner(x);
    assert.equal(told(x, /check_environment/), 1);
    x.d.retry('T1');
    await x.d.tick(x.adapter, { collect: true, notify: 'none' });
    await owner(x);
    assert.equal(told(x, /check_environment/), 2, 'a new run of the checks, told again');
  }));
test("S04 sibling (neither): routine notices of evidence are never the owner's", async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    await finishRun(x);
    assert.ok(x.d.all('inbox').some((e: any) => e.id.startsWith('evidence:')));
    await owner(x);
    assert.equal(heard(x).length, 0);
  }));
test('S05 sibling (stale, left): a run whose delivery is unknown is told once per attempt, and still after the owner resolved it before the notify pass', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    let clock = Date.now();
    x.d.now = () => clock;
    x.adapter.uncertain = true;
    await x.d.dispatch('T1', null, x.adapter).catch(() => {});
    x.adapter.uncertain = false;
    x.adapter.reconcile = async () => null;
    clock += x.d.stallMs + 1;
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.ok(x.d.all('inbox').some((e: any) => e.id.startsWith('stalled:')));
    await owner(x);
    await owner(x);
    assert.equal(told(x, /delivery_unknown/), 1);
  }));
test('S06 sibling (no loss): a question asked again in the same run is a new count of waits, told again', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    const a = x.d.all('attempt').at(-1);
    x.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required'
    } as any);
    await x.d.tick(x.adapter, { notify: 'none' });
    await owner(x);
    x.adapter.observations.set(a.runId, { runId: a.runId, status: 'running', hasLiveChildren: false } as any);
    await x.d.tick(x.adapter, { notify: 'none' });
    x.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required'
    } as any);
    await x.d.tick(x.adapter, { notify: 'none' });
    await owner(x);
    assert.equal(heard(x).filter(m => /يسأل/.test(m.text)).length, 2, JSON.stringify(heard(x)));
  }));
async function teamRun(x: any) {
  x.d.approve(x.d.setPlan(plan(1)));
  x.d.setTeam({ subagents: { text: 'one helper' } }, 'وكيل واحد');
  await x.d.dispatch('T1', null, x.adapter);
  let clock = Date.now();
  x.d.now = () => clock;
  return {
    a: x.d.all('attempt').at(-1),
    later: () => {
      clock += x.d.stallMs + 1;
    }
  };
}
test('S07 sibling (lost, fixed): a coordinator whose turn ended with no report, woken, and ended again with no report: told again', async () =>
  sib(async x => {
    const { a, later } = await teamRun(x),
      set = (o: any) =>
        x.adapter.observations.set(a.runId, { runId: a.runId, hasLiveChildren: false, history: 'complete', ...o });
    set({ status: 'completed' });
    await x.d.tick(x.adapter, { notify: 'none' });
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.equal(x.d.task('T1').reason, 'ended_without_result');
    await owner(x);
    await owner(x);
    assert.equal(told(x, /ended_without_result/), 1);
    set({ status: 'running' });
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.equal(x.d.task('T1').state, 'running', 'woken: the stop is cleared');
    set({ status: 'completed' });
    await x.d.tick(x.adapter, { notify: 'none' });
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.equal(x.d.task('T1').reason, 'ended_without_result');
    await owner(x);
    assert.equal(
      told(x, /ended_without_result/),
      2,
      `ended again: told again (${JSON.stringify(heard(x).map(m => m.text))})`
    );
  }));
test('S08 sibling (lost, fixed): sub-agents that cannot be read, the run shown running again, then unreadable again: told again', async () =>
  sib(async x => {
    const { a, later } = await teamRun(x),
      result = { taskId: 'T1', attemptId: a.id, status: 'reported_done', subagents: ['kid-1'] };
    x.d.put('attempt', a.id, { ...x.d.get('attempt', a.id), kids: ['kid-1'] });
    const set = (o: any) => x.adapter.observations.set(a.runId, { runId: a.runId, hasLiveChildren: false, ...o });
    set({ status: 'completed', result, subagentsUnknown: ['sub-agent session kid-1 could not be read'] });
    await x.d.tick(x.adapter, { notify: 'none' });
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.equal(x.d.task('T1').reason, 'subagents_unknown');
    await owner(x);
    await owner(x);
    assert.equal(told(x, /subagents_unknown/), 1);
    set({ status: 'running' });
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.equal(x.d.task('T1').state, 'running', 'shown running: the stop is cleared');
    set({ status: 'completed', result, subagentsUnknown: ['sub-agent session kid-1 could not be read'] });
    await x.d.tick(x.adapter, { notify: 'none' });
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    assert.equal(x.d.task('T1').reason, 'subagents_unknown');
    await owner(x);
    assert.equal(
      told(x, /subagents_unknown/),
      2,
      `unreadable again: told again (${JSON.stringify(heard(x).map(m => m.text))})`
    );
  }));
test('S09 sibling (neither): the plan complete is told once, and not while tasks are open again', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    await finishRun(x);
    await x.d.dispatchReview('T1', 'review', x.adapter);
    await review(x, 'pass');
    await owner(x);
    await owner(x);
    assert.equal(told(x, /^اكتملت الخطة/), 1);
  }));
test('S11 sibling (stale, left): no eligible session is told per wait', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    let clock = Date.now();
    x.d.now = () => clock;
    x.d.retireSession('worker');
    await x.d.tick(x.adapter, { advance: true, notify: 'none' });
    clock += x.d.stallMs + 1;
    await x.d.tick(x.adapter, { advance: true, notify: 'none' });
    await owner(x);
    await owner(x);
    assert.equal(told(x, /no_eligible_session/), 1);
  }));
test('S12 sibling (lost, fixed): the manager idle at the same states again after a delivery hold was given back, with no run between: told again', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    notifyOn(x);
    let clock = Date.now();
    x.d.now = () => clock;
    x.d.approve(x.d.setPlan(L.spec('branch', [L.task('T1'), L.task('T2', ['T1'])], { mode: 'branch' })));
    await settle(L, x, 'T1');
    const idle = async () => {
      await x.d.tick(x.adapter, { collect: true, notify: 'none' });
      clock += x.d.idleMs + 1;
      await x.d.tick(x.adapter, { collect: true, notify: 'none' });
      await owner(x);
    };
    await idle();
    assert.equal(told(x, /ولا شيء يعمل/), 1, 'the first idle wait');
    L.put(x, { 'stray.txt': 'x' });
    await assert.rejects(L.sendWork(x, 'T2', { 'T2.txt': 'T2' }), /delivery is blocked/);
    assert.equal(x.d.task('T2').reason, 'delivery_blocked');
    await x.d.tick(x.adapter, { collect: true, notify: 'none' });
    L.put(x, { 'stray.txt': null });
    assert.equal((await x.d.deliver()).blocked, null);
    assert.equal(x.d.task('T2').state, 'ready');
    await idle();
    assert.equal(
      told(x, /ولا شيء يعمل/),
      2,
      `idle again at the same states: told again (${JSON.stringify(heard(x).map(m => m.text))})`
    );
  } finally {
    x.cleanup();
  }
});
test("S13 sibling (stale, left): a run's result that needs the owner is told once per attempt, and still after the owner acted before the notify pass", async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    const a = x.d.all('attempt').at(-1);
    x.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'blocked_external', reason: 'quota' });
    await x.d.tick(x.adapter, { notify: 'none' });
    x.d.eventOnce(`hand-made:${a.id}`, { taskId: 'T1', type: 'awaiting_owner', reason: 'git_changed' });
    x.d.retry('T1');
    await owner(x);
    await owner(x);
    assert.equal(
      told(x, /git_changed/),
      1,
      'an awaiting_owner notice made before the owner acted is still handed over (stale, as today)'
    );
  }));

// ================================================================== B.2: the run line and the task's line, for every row of the run table
// The rows of 0.13.2's run table (tests/v0.13.2.test.ts RUN_ROWS, copied here as they are) that can arise, in both modes of verification:
// T1 in that state, with a reviewer's failed finding on checked work on record (so whether `accept` is offered depends on its state alone),
// and T2 ready, the runs left short of what they need. Neither line may offer what the other denies: when the run line says that `accept`
// with the reviewer's finding does not apply, no task's line offers it; when it offers it for a task, that task's line does not deny it.
const RUN_ROWS_0132: {
  state: string;
  reason?: string;
  resume?: string;
  flying?: 'execute' | 'review';
  held?: string;
  evidence?: boolean;
  review: number;
  checks: number | string;
}[] = [
  { state: 'ready', review: 2, checks: 1 },
  { state: 'needs_fix', review: 2, checks: 1 },
  { state: 'delivery_unknown', flying: 'execute', review: 1, checks: 0 },
  {
    state: 'delivery_unknown',
    flying: 'review',
    review: 0,
    checks: 'a task verified by its checks alone is never sent to a reviewer'
  },
  { state: 'running', flying: 'execute', review: 1, checks: 0 },
  { state: 'verifying', flying: 'review', review: 0, checks: 'never sent to a reviewer' },
  { state: 'blocked_external', reason: 'input_required', flying: 'execute', review: 1, checks: 0 },
  {
    state: 'blocked_external',
    reason: 'input_required',
    flying: 'review',
    review: 0,
    checks: 'never sent to a reviewer'
  },
  { state: 'reported_done', review: 1, checks: 0 },
  { state: 'reported_done', evidence: true, review: 1, checks: 'its checks passed make it verified at once' },
  { state: 'blocked_external', reason: 'invalid_or_failed_result', resume: 'execute', review: 2, checks: 1 },
  { state: 'blocked_external', reason: 'transport_unavailable', resume: 'execute', review: 2, checks: 1 },
  { state: 'blocked_external', reason: 'quota', resume: 'execute', review: 2, checks: 1 },
  { state: 'blocked_external', reason: 'team_unavailable', review: 2, checks: 1 },
  {
    state: 'blocked_external',
    reason: 'transport_unavailable',
    resume: 'review',
    review: 1,
    checks: 'never sent to a reviewer'
  },
  {
    state: 'blocked_external',
    reason: 'invalid_or_failed_result',
    resume: 'review',
    review: 1,
    checks: 'never sent to a reviewer'
  },
  { state: 'blocked_external', reason: 'check_environment', resume: 'checks', review: 1, checks: 0 },
  { state: 'blocked_external', reason: 'check_interrupted', resume: 'checks', review: 1, checks: 0 },
  { state: 'awaiting_owner', reason: 'source_drift', resume: 'checks', review: 1, checks: 0 },
  { state: 'awaiting_owner', reason: 'protected_changed', resume: 'checks', review: 1, checks: 0 },
  { state: 'awaiting_owner', reason: 'git_changed', resume: 'checks', review: 1, checks: 0 },
  {
    state: 'awaiting_owner',
    reason: 'review_inconclusive',
    resume: 'review',
    review: 1,
    checks: 'never sent to a reviewer'
  },
  { state: 'awaiting_owner', reason: 'repair_limit', review: 0, checks: 0 },
  { state: 'awaiting_owner', reason: 'run_limit', resume: 'execute', review: 0, checks: 0 },
  { state: 'awaiting_owner', reason: 'delivery_blocked', held: 'ready', review: 2, checks: 1 },
  { state: 'awaiting_owner', reason: 'delivery_blocked', held: 'needs_fix', review: 2, checks: 1 },
  { state: 'awaiting_owner', reason: 'delivery_blocked', held: 'reported_done', review: 1, checks: 0 },
  { state: 'verified_done', review: 0, checks: 0 },
  { state: 'accepted', review: 0, checks: "accept takes a reviewer's finding, which such a task never has" },
  { state: 'abandoned', review: 0, checks: 0 }
];
for (const [i, r] of RUN_ROWS_0132.entries())
  for (const mode of ['review', 'checks'] as const) {
    const na = r[mode],
      name = `${r.state}${r.reason ? `/${r.reason}` : ''}${r.held ? ` (held: ${r.held})` : ''}${r.resume ? `, resumes at ${r.resume}` : ''}${r.flying ? `, its ${r.flying} in flight` : ''}${r.evidence ? ', checks passed' : ''}`;
    test(
      `B2r B${String(i + 1).padStart(2, '0')}${mode === 'review' ? 'r' : 'c'}: ${name}, verified by ${mode === 'review' ? 'checks and a review' : 'its checks alone'}: the run line and the task lines agree on accept`,
      typeof na === 'string' ? { skip: `does not arise: ${na}` } : {},
      () => {
        const f: any = fixture();
        try {
          const p: any = { ...plan(2), maxRuns: 1 };
          p.tasks = p.tasks.map((t: any) => ({
            ...t,
            dependsOn: [],
            ...(t.id === 'T1' && mode === 'checks' ? { review: 'checks' } : {})
          }));
          f.d.approve(f.d.setPlan(p));
          const t = f.d.task('T1'),
            h = f.d.get('plan').hash;
          f.d.put('evidence', 'e1', {
            id: 'e1',
            taskId: 'T1',
            attemptId: 'x',
            passed: true,
            sourceHash: 's',
            results: []
          });
          if (r.flying)
            f.d.put('attempt', 'flying', {
              id: 'flying',
              planHash: h,
              taskId: 'T1',
              kind: r.flying,
              threadId: r.flying === 'execute' ? 'worker' : 'review',
              state: 'running',
              runId: 'run-x',
              marker: 'm',
              createdAt: new Date().toISOString()
            });
          f.d.saveTask({
            ...t,
            state: r.state,
            reason: r.reason ?? null,
            ...(r.resume ? { resumePhase: r.resume } : {}),
            quiescent: !r.flying,
            ...(r.evidence ? { checkEvidence: 'e1' } : {}),
            lastFail: { by: 'review', reviewAttemptId: 'rv', evidenceId: 'e1', sourceHash: 's', sound: true },
            ...(r.held
              ? { deliveryHeld: { state: r.held, reason: null, detail: null, detailMore: 0, quiescent: true } }
              : {})
          });
          assert.equal(f.d.runs()!.short, true, JSON.stringify(f.d.runs()));
          const out = cmd(f, 'report').stdout,
            lines = out.split('\n'),
            first = lines.findIndex(l => /^التشغيلات:/.test(l)),
            t1 = lines.findIndex(l => /^T1: /.test(l));
          const runBlock = lines.slice(first, t1).join('\n'),
            block = (id: string) => {
              const a = lines.findIndex(l => l.startsWith(`${id}: `)),
                b = lines.findIndex((l, k) => k > a && !/^\s/.test(l));
              return lines.slice(a, b).join('\n');
            };
          const offersFinding = (id: string) =>
            new RegExp(`accept --task ${id} --reason`).test(block(id)) && /ملاحظة المراجع مسجّلة/.test(block(id));
          const runOffer = /accept --task (T\d)/.exec(runBlock)?.[1] ?? null,
            runDenies = /لا يوجد accept/.test(runBlock);
          assert.ok(first >= 0 && runBlock, out);
          if (runDenies)
            for (const id of ['T1', 'T2'])
              assert.equal(offersFinding(id), false, `the run line denies accept and ${id}'s line offers it:\n${out}`);
          if (runOffer)
            assert.ok(
              offersFinding(runOffer) || f.d.task(runOffer).state === 'needs_fix',
              `the run line offers accept for ${runOffer} and its own line does not:\n${out}`
            );
          for (const id of ['T1', 'T2'])
            if (offersFinding(id))
              assert.equal(runOffer, id, `${id}'s line offers accept and the run line does not:\n${out}`);
          const said = f.d.runsSaid(),
            saidOffer = /accept --task (T\d)/.exec(said)?.[1] ?? null;
          assert.equal(
            saidOffer,
            runOffer,
            `the decision (runsSaid) and the report's run line offer the same:\n${said}`
          );
          assert.equal(
            runOffer,
            f.d.currentTasks().find((x: any) => f.d.acceptOffer?.(x) ?? f.d.unacceptable(x, { source: false }) === null)
              ?.id ?? null,
            'the one answer'
          );
        } finally {
          f.cleanup();
        }
      }
    );
  }

// ================================================================== C.4: the install script reads as portable
// Each construct below differs between GNU and BSD tools, or needs a bash newer than 3.2 (macOS's). A line that uses one fails the test,
// named. Comments are not read. preinstall-check.mjs runs no shell command; it is read for child processes all the same.
const NOT_PORTABLE: [string, RegExp][] = [
  ['sed -i without a suffix', /\bsed\s+(-[a-zA-Z]*i\b|-i\s|--in-place)/],
  ['stat -c', /\bstat\s+-c\b/],
  ['readlink -f', /\breadlink\s+-f\b/],
  ['date -d', /\bdate\s+(-d|--date)\b/],
  ['grep -P', /\bgrep\s+(-[a-zA-Z]*P|--perl)/],
  ['xargs -r', /\bxargs\s+(-[a-zA-Z]*r\b|--no-run-if-empty)/],
  ['mapfile/readarray', /\b(mapfile|readarray)\b/],
  ['declare -A', /\bdeclare\s+-[a-zA-Z]*A/],
  ['${var,,} or ${var^^}', /\$\{[A-Za-z_][A-Za-z0-9_]*(,,|\^\^|,|\^)\}/],
  ['&>>', /&>>/],
  ['timeout', /(^|[\s;&|(])timeout\s/],
  ['realpath', /(^|[\s;&|($])realpath\b/],
  ['cp --long-option', /\bcp\s+--/],
  ['ps with options outside -o, -p, -A', /\bps\s+(?!(-[opA]\b|-o\s|-p\s|-A\b))\S/]
];
test('C4: the install script and preinstall-check.mjs use no GNU-only or bash>3.2 construct', () => {
  const { sh, name } = INSTALL(),
    pre = text('docs/install/preinstall-check.mjs'),
    found: string[] = [];
  sh.split('\n').forEach((l, i) => {
    const code = l.replace(/(^|\s)#.*$/, '');
    if (!code.trim()) return;
    for (const [what, re] of NOT_PORTABLE) if (re.test(code)) found.push(`${name}:${i + 1}: ${what}`);
  });
  pre.split('\n').forEach((l, i) => {
    if (/node:child_process|require\(['"](node:)?child_process|\bexecSync\(|\bspawnSync\(|\bexecFileSync\(/.test(l))
      found.push(`preinstall-check.mjs:${i + 1}: runs a process`);
  });
  assert.deepEqual(found, []);
  // The check finds what it is for: every construct in a line of its own is named.
  const bad = [
    'sed -i s/a/b/ f',
    'stat -c %a f',
    'readlink -f x',
    'date -d yesterday',
    'grep -P x',
    'xargs -r rm',
    'mapfile -t a',
    'declare -A m',
    'echo ${v,,}',
    'x &>> log',
    'timeout 5 node x',
    'X=$(realpath y)',
    'cp --preserve=mode a b',
    'ps aux'
  ];
  for (const b of bad)
    assert.ok(
      NOT_PORTABLE.some(([, re]) => re.test(b)),
      `not caught: ${b}`
    );
  for (const g of [
    "sed 's/^/    /' f",
    'ps -o args= -p 1',
    'date +%Y',
    'grep -qxF x f',
    'tar -cf - --exclude node_modules -C a b'
  ])
    assert.ok(!NOT_PORTABLE.some(([, re]) => re.test(g)), `flagged: ${g}`);
});

// ================================================================== the sentences this version changes (docs/evidence/v0.13.3/sentences.md)
test('D: every sentence this version adds or changes in what people read is listed in sentences.md, and its present wording is in the file named (and the replaced wording is not)', () => {
  const rows = text('docs/evidence/v0.13.3/sentences.md')
    .split('\n')
    .filter(l => /^\| \d+ \|/.test(l))
    .map(l => l.split(' | ').map(c => c.replace(/^\| |\|$/g, '').trim()));
  assert.ok(rows.length >= 8, `${rows.length} rows`);
  const frags = (c: string) => [...c.matchAll(/«([^»]+)»/g)].map(m => m[1]);
  // v0.13.4 (release, docs/DESIGN-0.13.4.md): the install script a row names is read under its present name (install-0.13.3.sh was
  // renamed install-0.13.4.sh, with only the version changed), as the tests of 0.13.1 and 0.13.2 find it.
  const install = 'docs/install/' + readdirSync(join(ROOT, 'docs', 'install')).find(n => /^install-.*\.sh$/.test(n));
  for (const [n, was, now, file] of rows) {
    const body = text(file.replace(/`/g, '').replace(/^docs\/install\/install-[\d.]+\.sh$/, install)).replace(
      /\s+/g,
      ' '
    );
    for (const f of frags(now)) assert.ok(body.includes(f.replace(/\s+/g, ' ')), `row ${n}: «${f}» in ${file}`);
    if (/\(replaced\)/.test(was))
      for (const f of frags(was))
        assert.ok(!body.includes(f.replace(/\s+/g, ' ')), `row ${n}: the replaced «${f}» is gone from ${file}`);
  }
});
// D: the README's part for a first real run.
test('D: README has a part for a first real run: branch mode, what to look at once, the report is the truth, a failed test at install, the limits', () => {
  const r = text('docs/GUIDE.md'),
    part = r.slice(r.indexOf('## Your first real run'), r.indexOf('## The manager loop'));
  assert.ok(part.length > 200, 'the part exists, before the manager loop');
  for (const re of [
    /`branch` delivery mode/,
    /version line/,
    /`guides\/`/,
    /relay is running/,
    /`\.\/director report` is the truth; a notification is only a nudge/,
    /Run the same line again/,
    /The limits that stay/
  ])
    assert.match(part, re);
});

// A.3: what the manager is told follows the same check: a delivery stop over before the relay's notice to the manager is not sent to it.
test('A3: a delivery stop that ended before the relay told the manager: the manager is not sent it, and the record says why', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    for (let i = 0; i < 2; i++) await x.d.tick(x.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    const toManager = () =>
        x.adapter.sends.filter((s: any) => s.threadId === 'manager' && /delivery_blocked/.test(s.prompt)).length,
      n = toManager();
    L.setBase(x.root, 1, 'staging');
    assert.equal((await x.d.deliver()).blocked?.cause, 'pr_base');
    L.setBase(x.root, 1, 'main');
    assert.equal((await x.d.deliver()).blocked, null);
    for (let i = 0; i < 2; i++) await x.d.tick(x.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    assert.equal(toManager(), n, 'not sent to the manager');
    const e = stopsInInbox(x)[0];
    assert.equal(x.d.get('inbox', e.id).notification, 'ended');
    assert.ok(x.d.all('event').some((v: any) => v.type === 'notification_ended' && v.eventId === e.id));
    // And one that stands is sent to it.
    L.setBase(x.root, 1, 'staging');
    await x.d.deliver();
    for (let i = 0; i < 2; i++) await x.d.tick(x.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    assert.equal(toManager(), n + 1, 'a stop that stands is sent to the manager');
  } finally {
    x.cleanup();
  }
});

// A.4: a missing episode record is never read as "ended". With the plan paused no episode is made (as 0.13.2), so a notice of 0.13.1 that
// waits is handed over with no episode on record: the shortage stands, and it is sent; once resumed it is attached to the episode, not sent again.
test('A4: a notice of 0.13.1 waiting, the plan paused (no episode on record): the shortage stands, so it is sent once; resumed, not again', async () => {
  const f = await openFixture('short-0.13.1-waiting');
  try {
    f.d.pause();
    assert.equal(f.d.get('runs-short', f.d.chain().at(-1)), null, 'no episode on record');
    for (let i = 0; i < 2; i++) relay(f);
    assert.equal(
      heardShort(f).length,
      1,
      `sent while it stands (${JSON.stringify(heard(f).map(m => m.text.slice(0, 60)))})`
    );
    f.d.resume();
    for (let i = 0; i < 2; i++) relay(f);
    assert.equal(heardShort(f).length, 1, 'resumed: attached to the episode, not sent again');
    const ep = f.d.get('runs-short', f.d.chain().at(-1));
    assert.equal(ep?.n, 1);
    assert.equal(f.d.all('inbox').filter((e: any) => e.reason === 'runs_short').length, 1, 'one notice, adopted');
  } finally {
    f.cleanup();
  }
});
// A.3 for a shortage: the check at hand-over is the one that decides when no relay step ran since the shortage ended (the notify pass of a
// cycle whose step failed: watch hands over all the same).
test('A3: a shortage notice waiting when the owner accepts the task and no relay step runs before the notify pass: not sent, and recorded', async () => {
  const w = await shortWorld(),
    x = w.x;
  try {
    notifyOn(x);
    await w.make();
    await x.d.tick(x.adapter, { collect: true, notify: 'none' });
    assert.equal(x.d.owedToOwner().filter((e: any) => e.reason === 'runs_short').length, 1, 'a notice waits');
    await w.end();
    (await tell()).tellOwner(x.d);
    assert.equal(heardShort(x).length, 0, `not received: ${JSON.stringify(heard(x).map(m => m.text.slice(0, 60)))}`);
    const e = x.d.all('inbox').find((v: any) => v.reason === 'runs_short');
    assert.equal(e.ownerNotified, 'ended');
    assert.ok(x.d.all('event').some((v: any) => v.type === 'owner_notice_withdrawn' && v.reason === 'runs_short'));
  } finally {
    x.cleanup();
  }
});

// ================================================================== second verification by the lead
// S01 as built told the owner again at every return of ANY task stop. A stop the engine clears by itself at its next good reading (a run that
// could not be read) returns whenever a reading fails: a connection that fails every other reading would have told him every other cycle.
test('S01 (lead): a run that cannot be read, is read again, and cannot be read again tells the owner once, as in 0.13.2 (a stop the engine clears by itself)', async () =>
  sib(async x => {
    x.d.approve(x.d.setPlan(plan(1)));
    await x.d.dispatch('T1', null, x.adapter);
    const real = x.adapter.observe.bind(x.adapter);
    let fail = false;
    x.adapter.observe = async (...v: any[]) => {
      if (fail) throw new Error('network');
      return (real as any)(...v);
    };
    for (let i = 0; i < 4; i++) {
      fail = true;
      await x.d.tick(x.adapter, { notify: 'none' });
      assert.deepEqual([x.d.task('T1').state, x.d.task('T1').reason], ['blocked_external', 'run_unavailable']);
      await owner(x);
      fail = false;
      await x.d.tick(x.adapter, { notify: 'none' });
      assert.deepEqual([x.d.task('T1').state, x.d.task('T1').reason], ['running', null]);
      await owner(x);
    }
    assert.equal(
      told(x, /run_unavailable/),
      1,
      `one message for the run, however often the reading failed (${JSON.stringify(heard(x).map(m => m.text))})`
    );
    assert.equal(
      x.d.all('inbox').filter((e: any) => e.reason === 'run_unavailable').length,
      1,
      'and one notice for the manager'
    );
  }));
// S07 as built: the wait of a turn that ended with no report was never reset, so after the first stall every later gap between a coordinator's
// turns was "ended without result" at once, and each one would now have been told. Each end gets the stall threshold of its own.
test('S07 (lead): after a first stall, a coordinator that goes on and whose turns end again for a moment is not told of; an end that lasts the threshold is', async () =>
  sib(async x => {
    const { a, later } = await teamRun(x),
      set = (o: any) =>
        x.adapter.observations.set(a.runId, { runId: a.runId, hasLiveChildren: false, history: 'complete', ...o });
    set({ status: 'completed' });
    await x.d.tick(x.adapter, { notify: 'none' });
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    await owner(x);
    assert.equal(told(x, /ended_without_result/), 1, 'the first end that lasted: told');
    for (let i = 0; i < 3; i++) {
      await x.d.tick(x.adapter, { notify: 'none' });
      await owner(x);
    }
    assert.equal(told(x, /ended_without_result/), 1, 'while it stands, cycle after cycle: not again');
    assert.equal(x.d.all('inbox').filter((e: any) => e.reason === 'ended_without_result').length, 1);
    for (let i = 0; i < 3; i++) {
      // woken, at work, and the turn ends again for less than the threshold, three times
      set({ status: 'running' });
      await x.d.tick(x.adapter, { notify: 'none' });
      assert.equal(x.d.task('T1').state, 'running');
      set({ status: 'completed' });
      await x.d.tick(x.adapter, { notify: 'none' });
      await owner(x);
      assert.equal(x.d.task('T1').state, 'running', 'a moment between two turns is not a stop');
    }
    assert.equal(
      told(x, /ended_without_result/),
      1,
      `no message for the moments between turns (${JSON.stringify(heard(x).map(m => m.text))})`
    );
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    await owner(x);
    assert.equal(x.d.task('T1').reason, 'ended_without_result');
    assert.equal(told(x, /ended_without_result/), 2, 'an end that lasted the threshold again: told again');
    for (let i = 0; i < 3; i++) {
      await x.d.tick(x.adapter, { notify: 'none' });
      await owner(x);
    }
    assert.equal(told(x, /ended_without_result/), 2, 'and while that one stands: not again');
  }));

// The lead's mutants R20, R2, R10 survived the suite: three statements of the plan that no test held.
test('A3 (lead): a stop raised, cleared and raised again before any hand-over is one message, not two (the first occurrence is over when handed over)', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    assert.equal((await x.d.deliver()).blocked?.cause, 'pr_base');
    L.setBase(x.root, 1, 'main');
    assert.equal((await x.d.deliver()).blocked, null);
    L.setBase(x.root, 1, 'staging');
    assert.equal((await x.d.deliver()).blocked?.cause, 'pr_base');
    assert.equal(stopsInInbox(x).length, 2, 'two notices waiting, one per occurrence');
    relay(x);
    relay(x);
    assert.equal(
      heardStops(x).length,
      1,
      `the occurrence that stands, once (${JSON.stringify(heardStops(x).map(m => m.text))})`
    );
    const marks = stopsInInbox(x)
      .map((e: any) => x.d.get('inbox', e.id))
      .sort((a: any, b: any) => a.occurrence - b.occurrence)
      .map((e: any) => e.ownerNotified);
    assert.deepEqual(marks, ['ended', 'sent'], 'the first occurrence marked over, the second sent');
  } finally {
    x.cleanup();
  }
});
test('A4 (lead): a stop notice of 0.13.2 still waiting, and the stop now stands with other facts: the owner receives the facts that stand, once, and not the old ones', async () => {
  const f = await openFixture('stop-0.13.2-waiting');
  try {
    const L = await lab2();
    L.setBase(f.root, 1, 'release-candidate');
    assert.equal((await f.d.deliver()).blocked?.cause, 'pr_base');
    for (let i = 0; i < 2; i++) relay(f, { lead: 'manager', env: {} });
    const h = heardStops(f).map(m => m.text);
    assert.equal(h.length, 1, `one message (${JSON.stringify(h)})`);
    assert.match(h[0], /release-candidate/);
  } finally {
    f.cleanup();
  }
});
test('A2 (lead): a diagnostic joined to a fact in one line is taken out of the facts with its separator, and the fact stays', async () => {
  const { factsOf } = (await import('../src/director.ts')) as any;
  assert.deepEqual(factsOf(['gh auth status failed: not logged in / spawnSync gh EPIPE', 'gh auth login']), [
    'gh auth status failed: not logged in',
    'gh auth login'
  ]);
  assert.deepEqual(factsOf(['spawnSync git EPIPE', 'the hook refused the commit']), ['the hook refused the commit']);
  assert.deepEqual(
    factsOf(['HTTP 503 / Connection refused']),
    ['HTTP 503 / Connection refused'],
    'what a process said is a fact'
  );
});
test('S07 (lead): a moment with no report before the sub-agents were at work does not count against the moment after them: the wait starts over', async () =>
  sib(async x => {
    const { a, later } = await teamRun(x),
      set = (o: any) => x.adapter.observations.set(a.runId, { runId: a.runId, history: 'complete', ...o });
    set({ status: 'completed', hasLiveChildren: false });
    await x.d.tick(x.adapter, { notify: 'none' }); // the turn ended, nobody at work yet: the wait begins
    set({ status: 'completed', hasLiveChildren: true });
    await x.d.tick(x.adapter, { notify: 'none' });
    later(); // sub-agents at work, for longer than the threshold
    await x.d.tick(x.adapter, { notify: 'none' });
    set({ status: 'completed', hasLiveChildren: false });
    await x.d.tick(x.adapter, { notify: 'none' });
    await owner(x); // they are done, the coordinator not woken yet
    assert.equal(x.d.task('T1').state, 'running', 'a moment, not a stop');
    assert.equal(told(x, /ended_without_result/), 0);
    later();
    await x.d.tick(x.adapter, { notify: 'none' });
    await owner(x);
    assert.equal(x.d.task('T1').reason, 'ended_without_result');
    assert.equal(told(x, /ended_without_result/), 1, 'an end that lasted the threshold: told');
  }));
test('B2 (lead): what stays short after an accept is counted without the accepted task: no "does not end the shortage" when it ends it, and the right number when it does not', async () => {
  for (const n of [2, 3]) {
    const f = fixture();
    try {
      f.d.approve(
        f.d.setPlan({
          ...plan(n),
          maxRuns: 2 * n,
          maxRepairs: 1,
          tasks: plan(n).tasks.map((t: any) => ({ ...t, dependsOn: [] }))
        })
      );
      await f.d.dispatch('T1', null, f.adapter);
      await finishRun(f);
      await f.d.dispatchReview('T1', 'review', f.adapter);
      await review(f, 'fail');
      // n = 3: two more runs spent elsewhere in the plan (recorded as tests/v0.13.2.test.ts B3 records them), so two are left in both cases
      if (n === 3)
        for (let i = 0; i < 2; i++)
          f.d.put('attempt', `spent-${i}`, {
            id: `spent-${i}`,
            planHash: f.d.get('plan').hash,
            taskId: 'T1',
            kind: 'execute',
            threadId: 'worker',
            state: 'terminal',
            outcome: 'failed'
          });
      assert.equal(f.d.task('T1').state, 'needs_fix');
      const r = f.d.runs()!;
      assert.deepEqual([r.left, r.needed, r.short], [2, 2 * n, true], JSON.stringify(r));
      const said = f.d.runsSaid();
      assert.match(said, /accept --task T1/);
      const c = f.d.acceptChoice()!;
      assert.deepEqual(c, { id: 'T1', rest: 2 * (n - 1) });
      if (n === 2) {
        assert.doesNotMatch(said, /does not end the shortage/, said);
        assert.equal(f.d.accept('T1', 'take it'), 'findings');
        assert.equal(f.d.runs()!.short, false, 'and accepting it does end it');
      } else {
        assert.match(
          said,
          /does not end the shortage: after accepting T1, the other tasks still need at least 4 runs and 2 are left/
        );
        f.d.accept('T1', 'take it');
        const after = f.d.runs()!;
        assert.deepEqual([after.left, after.needed, after.short], [2, 4, true], 'as it said');
      }
    } finally {
      f.cleanup();
    }
  }
});
test('release (lead): no file of the package is binary, so the text patch that upgrades an installed package carries every file', () => {
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap(e =>
      e.name === 'node_modules' || e.name === '.git'
        ? []
        : e.isDirectory()
          ? walk(join(d, e.name))
          : e.isFile()
            ? [join(d, e.name)]
            : []
    );
  const binary = walk(ROOT)
    .filter(p => readFileSync(p).includes(0))
    .map(p => p.slice(ROOT.length + 1));
  assert.deepEqual(
    binary,
    [],
    'a file with a NUL byte: `diff -ruN` only says "Binary files differ" for it, and `patch` cannot make it'
  );
});
// Seen on a copy of the owner's own record of 0.10.2 (a plan complete, its request open, described for its last commit, and no hash of the
// text: versions before 0.12.2 kept none, and could store a refused update as done). The engine rewrites such a description at its next
// delivery step (0.12.2's design, kept); the report said "describes commit X, not the last commit X".
test('delivery (lead): a request described for this very commit by a version that kept no hash of the text: the report says that, not "describes X, not the last commit X"; the next step writes it once', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    const rec = x.d.deliveryRecord(),
      { bodyHash, ...old } = rec.pr;
    assert.ok(bodyHash, 'this version records the hash');
    assert.equal(old.bodyFor, rec.head);
    x.d.put('delivery', rec.root, { ...rec, pr: old }); // as 0.10.2 to 0.12.1 wrote it
    const st = x.d.deliveryStatus();
    assert.deepEqual([st.prBodyBehind?.describes, st.prBodyBehind?.head], [rec.head, rec.head]);
    const line =
      cmd(x, 'report')
        .stdout.split('\n')
        .find((l: string) => /وصف طلب الدمج/.test(l)) ?? '';
    assert.match(line, /كُتب لهذا التثبيت \([0-9a-f]{12}\) بإصدار سابق لم يحفظ نصّه/, line);
    assert.doesNotMatch(line, /لا آخر تثبيت/, 'not "describes X, not the last commit X"');
    const before = L.ghCalls(x.root).length;
    for (let i = 0; i < 2; i++) await x.d.tick(x.adapter, L.opts);
    const writes = L.ghCalls(x.root)
      .slice(before)
      .filter((a: string[]) => a.includes('edit') || a.includes('create'));
    assert.equal(
      writes.length,
      1,
      `the description written once, by the step that read the request first: ${JSON.stringify(writes.map((a: string[]) => a.slice(0, 3)))}`
    );
    assert.ok(writes[0].includes('edit'));
    assert.equal(x.d.deliveryStatus().prBodyBehind, undefined, 'and nothing is behind after it');
    assert.ok(x.d.deliveryRecord().pr.bodyHash);
    assert.doesNotMatch(cmd(x, 'report').stdout, /وصف طلب الدمج (يصف|كُتب)/);
  } finally {
    x.cleanup();
  }
});
const prs = (L: any, x: any) => L.prs(x.root);
