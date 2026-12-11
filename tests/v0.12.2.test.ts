// v0.12.2 (docs/PLAN-0.12.2.md, A to F; docs/DESIGN-0.12.2.md): the fixes from the independent review of 0.12.1. A the pull request is the
// one the owner approved (its base); B nothing old keeps running across an upgrade; C the project map speaks of the right files (a
// worktree, a rejected id, a file that grew); D the pull request's description follows its text; E the repair message names every failed
// check; F refresh keeps only what the manager changed. Each test failed on an untouched 0.12.1 for the reason the plan gives
// (docs/evidence/v0.12.2/01-red-*.log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  existsSync,
  readdirSync,
  cpSync,
  renameSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../src/director.ts';
import { lab } from './cli-lab.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const lab2 = () => import('./delivery-lab.ts');
/** One task through its execute and review sends, collected by the tick after each. */
async function settle(L: any, x: any, id: string, files: Record<string, string> = { [`${id}.txt`]: id }) {
  await L.sendWork(x, id, files);
  await x.d.tick(x.adapter, L.opts);
  await L.sendReview(x, id, true);
  await x.d.tick(x.adapter, L.opts);
}
const ghOf = (L: any, x: any, verb: string) =>
  L.ghCalls(x.root).filter((c: string[]) => c[0] === 'pr' && c[1] === verb);

// ------------------------------------------------------------------ A: the pull request must be the one the owner approved
// A: an open request from the plan's branch that targets another base is neither adopted nor created over; delivery is blocked, and the
// reason names both branches and the request; nothing is recorded as the plan's pull request.
test('A: an open pull request from the branch to another base is not adopted and no other is created; the block names both bases', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    const branch = x.d.deliveryRecord().branch;
    const n = L.plantPr(x.root, branch, 'staging');
    const url = `https://github.com/acme/demo/pull/${n}`;
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.task('T1').state, 'verified_done', 'the task is verified: delivery never changes that');
    const st = x.d.deliveryStatus();
    assert.equal(st.pr, null, "nothing is the plan's pull request");
    assert.equal(x.d.deliveryRecord().pr ?? null, null);
    assert.ok(st.blocked, 'delivery is blocked');
    const why = st.blocked.detail.join(' ');
    assert.ok(
      why.includes('main') && why.includes('staging') && why.includes(url),
      `names both bases and the request: ${why}`
    );
    assert.equal(ghOf(L, x, 'create').length, 0, 'no gh pr create');
    assert.equal(ghOf(L, x, 'edit').length, 0, 'the request was not touched');
    assert.equal(L.prs(x.root).length, 1, 'still only the one opened by hand');
    assert.equal(L.prs(x.root)[0].body, 'opened by hand\n');
    assert.ok(
      x.d.all('event').some((e: any) => e.type === 'delivery_blocked'),
      'recorded'
    );
    assert.ok(
      x.d.all('inbox').some((e: any) => e.reason === 'delivery_blocked'),
      'the owner is told'
    );
    // deliver looks again and finds the same: still blocked, nothing created.
    const again = await x.d.deliver();
    assert.ok(again.blocked);
    assert.equal(ghOf(L, x, 'create').length, 0);
  } finally {
    x.cleanup();
  }
});

// A: the owner changes that request's base to the plan's: the next deliver adopts it, records its base, and writes the plan's description.
test("A: a pull request to the plan's base is adopted as before, with its base on record; one retargeted by the owner is adopted at deliver", async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    // v0.12.4: a request exists only for a branch that is on the remote: the owner pushed it (at its start) and opened the request.
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    L.sh(x.project, 'push', '-q', 'origin', `${x.d.deliveryRecord().start}:refs/heads/${x.d.deliveryRecord().branch}`);
    const n = L.plantPr(x.root, x.d.deliveryRecord().branch, 'staging');
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    assert.ok(x.d.deliveryStatus().blocked);
    writeFileSync(join(x.root, 'gh', 'prs', String(n), 'base'), 'main');
    const st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.pr, `https://github.com/acme/demo/pull/${n}`, 'adopted');
    assert.equal(x.d.deliveryRecord().pr.base, 'main', 'the base is on record');
    assert.equal(ghOf(L, x, 'create').length, 0);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), "an adopted request is given the plan's description");
  } finally {
    x.cleanup();
  }
});

// A: a request the director opens has the plan's base on record.
// A (lead, second verification): the base is written in the step that adopts, whoever takes it: a relay's delivery step adopts a request
// to the plan's base and its base is on record at once, with no deliver needed to look it up afterwards.
test('A (lead): a request adopted by a delivery step, not by deliver, has its base on record at once', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    // v0.12.4: a request exists only for a branch that is on the remote: the owner pushed it (at its start) and opened the request.
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    L.sh(x.project, 'push', '-q', 'origin', `${x.d.deliveryRecord().start}:refs/heads/${x.d.deliveryRecord().branch}`);
    const n = L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    const pr = x.d.deliveryRecord().pr;
    assert.equal(pr.url, `https://github.com/acme/demo/pull/${n}`, 'adopted by the step');
    assert.equal(pr.adopted, true);
    assert.equal(pr.base, 'main', 'its base is on record without a deliver');
    assert.equal(ghOf(L, x, 'create').length, 0);
  } finally {
    x.cleanup();
  }
});

test('A: the pull request the director opens has its base on record', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    assert.equal(L.prs(x.root).length, 1);
    assert.equal(L.prs(x.root)[0].base, 'main');
    assert.equal(x.d.deliveryRecord().pr.base, 'main');
  } finally {
    x.cleanup();
  }
});

// A: a record from an earlier version (a URL and no base) is checked at the next explicit deliver: another base blocks, the right one is
// written; a delivery step of the relay with nothing to write does not look. v0.12.3 (A) supersedes the rest (docs/evidence/v0.12.3/
// test-changes.md): every deliver reads the request, so the base read is on record whichever it is, and a second deliver reads it again.
test("A: a recorded pull request with no base is looked up at the next deliver: another base blocks, the plan's base is written", async () => {
  const L = await lab2();
  for (const far of ['staging', 'main']) {
    const x = L.labFixture();
    try {
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      await settle(L, x, 'T1');
      const rec = x.d.deliveryRecord();
      const { base: _b, ...old } = rec.pr;
      x.d.put('delivery', rec.root, { ...rec, pr: old });
      writeFileSync(join(x.root, 'gh', 'prs', '1', 'base'), far);
      // v0.12.4 (A): a reading is now a `gh pr list` of the branch (the recorded request is in it, so it is not read by its address).
      const views = () => ghOf(L, x, 'list').length,
        before = views();
      await x.d.tick(x.adapter, L.opts);
      assert.equal(views(), before, 'a relay step does not look');
      assert.equal(x.d.deliveryStatus().blocked, null);
      const st = await x.d.deliver();
      assert.equal(views(), before + 1, 'deliver looks once');
      if (far === 'staging') {
        assert.ok(st.blocked, 'blocked');
        const why = st.blocked.detail.join(' ');
        assert.ok(why.includes('main') && why.includes('staging'), why);
        assert.equal(x.d.deliveryRecord().pr.base, 'staging', 'the base as read');
      } else {
        assert.equal(st.blocked, null);
        assert.equal(x.d.deliveryRecord().pr.base, 'main', 'written');
        await x.d.deliver();
        assert.equal(views(), before + 2, 'v0.12.3: read again at every deliver');
      }
    } finally {
      x.cleanup();
    }
  }
});

// A: a gh that does not give the base: the base is unknown. 0.12.2 adopted the request and wrote no base; v0.12.3 (A) supersedes this
// (docs/evidence/v0.12.3/test-changes.md): nothing is adopted or written, and delivery is blocked pr_unverified.
test('A: a gh that does not give baseRefName: not adopted (v0.12.3: pr_unverified), nothing written', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    const n = L.plantPr(x.root, x.d.deliveryRecord().branch, 'staging');
    L.oldGh(x.root, true);
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    const st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_unverified');
    assert.equal(st.pr, null, `#${n} is not adopted`);
    assert.equal(x.d.deliveryRecord().pr ?? null, null, 'nothing on record');
    assert.equal(L.prs(x.root)[0].body, 'opened by hand\n', 'nothing written');
  } finally {
    x.cleanup();
  }
});

// ------------------------------------------------------------------ B: nothing old keeps running across an upgrade
/** A copy of the package outside the tree (src, bin, templates, skills, package.json), so a test can change its version or add `.upgrading`. */
function packageCopy(): { pkg: string; bin: string; setVersion: (v: string | null) => void; cleanup: () => void } {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0122-pkg-'))),
    pkg = join(dir, 'project-director');
  for (const p of ['src', 'bin', 'templates', 'skills', 'package.json'])
    cpSync(join(ROOT, p), join(pkg, p), { recursive: true });
  const pj = join(pkg, 'package.json'),
    orig = readFileSync(pj, 'utf8');
  return {
    pkg,
    bin: join(pkg, 'bin', 'director'),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
    // null: half-written, as a package.json read while the install replaces it. A version is put in place whole (written beside, then
    // renamed), so a relay reading at that moment sees the old file or the new one and never a half: the test then knows which sentence to expect.
    setVersion: (v: string | null) => {
      if (v === null) {
        writeFileSync(pj, orig.slice(0, 20));
        return;
      }
      writeFileSync(pj + '.tmp', JSON.stringify({ ...JSON.parse(orig), version: v }, null, 2));
      renameSync(pj + '.tmp', pj);
    }
  };
}
/** Every row of a record, for "nothing was recorded". */
const rows = (state: string) => {
  const d = new Director(state, { readOnly: true });
  try {
    return (
      JSON.stringify(d.db.prepare('SELECT kind,id,value FROM records ORDER BY kind,id').all()) +
      JSON.stringify(d.db.prepare('SELECT * FROM lease').all())
    );
  } finally {
    d.close();
  }
};

// B1: an engine whose loaded version is not the package's on disk takes nothing for work: a dispatch and a relay tick are refused with the
// sentence that says so, and the record is exactly as before (the lease included).
test('B1: an engine whose loaded version differs from the package on disk refuses a dispatch and a tick and records nothing', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const state = f.d.file;
    f.d.close();
    const d = new Director(state),
      loaded = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version;
    f.d = d;
    for (const disk of ['9.9.9', null]) {
      (d as any).diskVersion = () => disk;
      const before = rows(state);
      await assert.rejects(d.dispatch('T1', null, f.adapter), (e: any) =>
        disk
          ? e.message.startsWith(`the package was upgraded from ${loaded} to 9.9.9 while this process ran`) &&
            /run the command again/.test(e.message)
          : /the package is being replaced/.test(e.message)
      );
      await assert.rejects(d.tick(f.adapter, { collect: true, notify: 'none' }), /while this process ran/);
      assert.equal(rows(state), before, 'nothing was recorded');
      assert.equal(f.adapter.sends.length, 0, 'nothing was sent');
    }
    (d as any).diskVersion = () => loaded;
    await d.dispatch('T1', null, f.adapter);
    assert.equal(f.adapter.sends.length, 1, 'the same version: it runs');
  } finally {
    f.cleanup();
  }
});

// B1 (lead, second verification): the version is compared at every try to take the record, not once when the command starts. A command
// that waits for a busy record while the package is replaced must be refused for the upgrade, and must not go on waiting and then act.
test('B1 (lead): a command waiting for a busy record is refused when the package changes while it waits, and records nothing', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const loaded = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')).version,
      state = f.d.file;
    f.d.db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, 'held-by-the-test');
    let looks = 0;
    (f.d as any).diskVersion = () => (++looks > 2 ? '9.9.9' : loaded);
    (f.d as any).leaseWaitMs = 20000;
    const before = rows(state),
      t0 = Date.now();
    await assert.rejects(
      f.d.dispatch('T1', null, f.adapter),
      /the package was upgraded from .* to 9\.9\.9 while this process ran/
    );
    assert.ok(looks >= 3, 'the version was read again while waiting');
    assert.ok(Date.now() - t0 < 10000, 'it did not wait out the busy record');
    assert.equal(rows(state), before, 'nothing was recorded, and the holder still holds');
    assert.equal(f.adapter.sends.length, 0, 'nothing was sent');
  } finally {
    f.cleanup();
  }
});

/** A manager made by the command line of a package copy, bound to the lab's project, with an approved plan of one task (unless `bare`). */
function copyManager(p: { bin: string }, bare = false) {
  const l = lab();
  assert.equal(l.run(p.bin, 'new', '--dir', l.mgr).status, 0);
  if (!bare) {
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    writeFileSync(
      join(l.mgr, 'plans', 'p.json'),
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
  }
  return { l, state: join(l.mgr, 'instance', 'state.sqlite') };
}

// B1 at the command line: a relay started from the package keeps running until the package on disk changes version; then it ends, says
// so, and records no relay error. (On 0.12.1 the relay went on with the old code.)
test('B1: a relay running the old code ends when the package on disk is upgraded, without writing', async () => {
  const p = packageCopy(),
    { l, state } = copyManager(p);
  try {
    assert.equal(
      l.director(
        'approve',
        '--hash',
        l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim(),
        '--owner-said',
        'موافق'
      ).status,
      0
    );
    const { spawn } = await import('node:child_process');
    const relay = spawn(join(l.mgr, 'director'), ['watch', '--relay', '--interval', '1'], {
      env: { ...process.env, T3_BIN: join(l.root, 't3'), FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '' },
      stdio: ['ignore', 'pipe', 'pipe']
    });
    let err = '';
    relay.stderr!.on('data', b => {
      err += b;
    });
    relay.stdout!.on('data', () => {});
    const ended = new Promise<number | null>(r => relay.on('exit', c => r(c)));
    try {
      await new Promise(r => setTimeout(r, 2500));
      assert.equal(relay.exitCode, null, 'the relay runs while the version is the same');
      p.setVersion('9.9.9');
      const code = await Promise.race([ended, new Promise<string>(r => setTimeout(() => r('still running'), 8000))]);
      assert.notEqual(code, 'still running', 'the relay ended');
      assert.match(err, /upgraded from .* to 9\.9\.9 while this process ran/);
      const d = new Director(state, { readOnly: true });
      try {
        assert.equal(
          d.all('event').filter((e: any) => e.type === 'relay_error').length,
          0,
          'no relay error was written'
        );
      } finally {
        d.close();
      }
    } finally {
      if (relay.exitCode === null) relay.kill('SIGKILL');
    }
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// B2: while `.upgrading` at the package root names a live process, approve, dispatch and watch are refused at their start with exit 3 and
// one sentence naming the target version, and nothing is recorded, in a manager with a record and in one without; a file naming a process
// that is gone, or one that cannot be read, changes nothing.
test('B2: .upgrading naming a live process refuses approve, dispatch and watch (exit 3, nothing recorded); a dead one or garbage is ignored', async () => {
  const p = packageCopy(),
    a = copyManager(p),
    b = copyManager(p, true),
    up = join(p.pkg, '.upgrading');
  try {
    const hash = a.l.director('plan', '--file', join(a.l.mgr, 'plans', 'p.json')).stdout.trim();
    assert.match(hash, /^[0-9a-f]{64}$/);
    writeFileSync(up, JSON.stringify({ pid: process.pid, at: new Date().toISOString(), target: '0.12.9' }) + '\n');
    const before = rows(a.state);
    for (const [m, args] of [
      [a, ['approve', '--hash', hash, '--owner-said', 'موافق']],
      [a, ['dispatch', '--task', 'T1']],
      [a, ['watch', '--ticks', '1']],
      [b, ['approve', '--hash', hash, '--owner-said', 'x']],
      [b, ['dispatch', '--task', 'T1']],
      [b, ['watch', '--ticks', '1']]
    ] as const) {
      const r = (m as any).l.director(...args);
      assert.equal(r.status, 3, `${args[0]}: ${r.stderr}`);
      assert.match(r.stderr, /upgrad/i);
      assert.match(r.stderr, /0\.12\.9/);
      assert.equal(r.stderr.split('\n').filter((x: string) => x.startsWith('director:')).length, 1, 'one sentence');
      assert.equal(r.stdout, '', 'nothing else');
    }
    assert.equal(rows(a.state), before, 'nothing was recorded');
    assert.ok(!existsSync(b.state), 'no record was created');
    // The process named is gone: the commands run.
    const gone = spawnSync(process.execPath, ['-e', 'console.log(process.pid)'], { encoding: 'utf8' }),
      dead = Number(gone.stdout.trim());
    writeFileSync(up, JSON.stringify({ pid: dead, at: new Date().toISOString(), target: '0.12.9' }) + '\n');
    let r = a.l.director('approve', '--hash', hash, '--owner-said', 'موافق');
    assert.equal(r.status, 0, r.stderr);
    r = a.l.director('dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    r = b.l.director('dispatch', '--task', 'T1');
    assert.equal(r.status, 1, r.stderr);
    assert.match(r.stderr, /no record yet/);
    writeFileSync(up, '{"pid": 1');
    r = a.l.director('status');
    assert.equal(r.status, 0, 'a file that cannot be read is ignored');
    // (lead, second verification) A mark left by an install that was killed or cut off, whose pid now belongs to another live process:
    // older than half an hour, it is left behind and refuses nothing; one minute old, it still refuses.
    writeFileSync(
      up,
      JSON.stringify({ pid: process.pid, at: new Date(Date.now() - 31 * 60 * 1000).toISOString(), target: '0.12.9' }) +
        '\n'
    );
    r = a.l.director('status');
    assert.equal(r.status, 0, `an old mark is ignored although its pid is alive: ${r.stderr}`);
    writeFileSync(
      up,
      JSON.stringify({ pid: process.pid, at: new Date(Date.now() - 60 * 1000).toISOString(), target: '0.12.9' }) + '\n'
    );
    r = a.l.director('status');
    assert.equal(r.status, 3, 'a recent mark of a live process refuses');
    rmSync(up);
    r = a.l.director('help');
    assert.equal(r.status, 0);
  } finally {
    a.l.cleanup();
    b.l.cleanup();
    p.cleanup();
  }
});

// B2: help is never refused: it opens nothing.
test('B2: help is answered while an upgrade is in progress', () => {
  const p = packageCopy();
  try {
    writeFileSync(join(p.pkg, '.upgrading'), JSON.stringify({ pid: process.pid, at: 'now', target: '0.12.9' }));
    const r = spawnSync(p.bin, ['help'], { encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /^Project Director v/);
  } finally {
    p.cleanup();
  }
});

// B2: the install script writes the file with its own pid before the hold and removes it after the compare, before the release and the
// refresh, and on every exit; the backup leaves it out; it is not part of the package.
test('B2: the install script: .upgrading written, hold, backup, patch, compare, .upgrading removed, release, refresh; removed on every exit', () => {
  const name = readdirSync(join(ROOT, 'docs', 'install')).find(n => /^install-.*\.sh$/.test(n))!,
    sh = readFileSync(join(ROOT, 'docs', 'install', name), 'utf8');
  const at = (s: string, from = 0) => {
    const i = sh.indexOf(s, from);
    assert.ok(i > 0, `the script has: ${s}`);
    return i;
  };
  const write = at('mark_upgrading', at('== 4.')),
    five = at('== 5.'),
    six = at('== 6.');
  const steps = [
    write,
    at('preinstall-check.mjs" --hold "$@"'),
    at('tar -czf "$BACKUP"'),
    at('(cd "$PKG" && patch -p1 -E < "$PATCH"'),
    at('diff -r "$PKG/src" "$S/src"'),
    at('unmark_upgrading', at('identical to the copy')),
    at('release_hold', six),
    at('"$PKG/src/cli.ts" refresh --state "$M/instance/state.sqlite"', six)
  ];
  assert.ok(
    steps.every((x, i) => i === 0 || x > steps[i - 1]),
    `in order: ${steps.join(', ')}`
  );
  assert.ok(write < five && at('unmark_upgrading', at('identical to the copy')) < six);
  const mark = sh.slice(at('mark_upgrading() {'), at('\n}\n', at('mark_upgrading() {')));
  assert.match(mark, /\$\$/, "the script's own pid");
  assert.match(mark, /"\$PKG\/\.upgrading"/);
  assert.match(mark, /"target"/);
  assert.match(sh, /^trap '[^']*unmark_upgrading[^']*' EXIT$/m, 'removed on every exit');
  assert.match(sh, /tar -czf "\$BACKUP" --exclude node_modules --exclude \.upgrading /, 'not in the backup');
  assert.match(readFileSync(join(ROOT, '.gitignore'), 'utf8'), /^\.upgrading$/m, 'not part of the package');
  assert.doesNotMatch(sh, /this Mac/, 'this machine');
  assert.match(sh, /this machine/);
  assert.equal(spawnSync('bash', ['-n', join(ROOT, 'docs', 'install', name)]).status, 0, 'bash -n');
});

// ------------------------------------------------------------------ C: the project map speaks of the right files
const idOf = (about: string, note: string) => sha(about + '\n' + note).slice(0, 12);
const contractOf = (prompt: string) => {
  const l = prompt.split('\n');
  return JSON.parse(l[l.indexOf('<task>') + 1]);
};
const mapPart = (prompt: string) => /\n<project_map>\n([\s\S]*?)\n<\/project_map>\n/.exec(prompt)?.[1] ?? '';
const putIn = (dir: string, p: string, c: string | Buffer) => {
  mkdirSync(dirname(join(dir, p)), { recursive: true });
  writeFileSync(join(dir, p), c);
};
/**
 * The helpers' fixture with a second, authorized workspace beside the project (a worktree): an executor `wworker` and a reviewer `wreview`
 * work there, while `worker` and `review` work in the project folder. The scripted platform reports each session's own folder.
 */
async function wtFixture(tasks = 2) {
  const H = await import('./helpers.ts'),
    f: any = H.fixture(),
    wt = join(realpathSync(f.root), 'wt');
  mkdirSync(wt);
  f.d.registerSession(
    { threadId: 'wworker', projectId: 'p', workspace: wt, role: 'executor', model: 'approved-model' },
    { authorizeWorkspace: true }
  );
  f.d.registerSession({
    threadId: 'wreview',
    projectId: 'p',
    workspace: wt,
    role: 'reviewer',
    model: 'approved-review'
  });
  const inspect = f.adapter.inspect.bind(f.adapter);
  f.adapter.inspect = async (id: string) => ({
    ...(await inspect(id)),
    ...(id === 'wworker' || id === 'wreview' ? { workspace: wt } : {}),
    ...(id === 'wreview' ? { model: 'approved-review' } : {})
  });
  f.d.approve(f.d.setPlan(H.plan(tasks)));
  const collect = () => f.d.tick(f.adapter, { collect: true, notify: 'none' });
  const work = async (id: string, thread: string, extra: any = {}) => {
    const a = await f.d.dispatch(id, thread, f.adapter);
    f.adapter.finish(f.d.get('attempt', a.id), {
      taskId: id,
      attemptId: a.id,
      status: 'reported_done',
      summary: 'did it',
      ...extra
    });
    await collect();
    return a;
  };
  const review = async (id: string, thread: string, pass: boolean, extra: any = {}) => {
    const a = await f.d.dispatchReview(id, thread, f.adapter),
      c = contractOf(a.prompt);
    f.adapter.finish(f.d.get('attempt', a.id), {
      taskId: id,
      attemptId: a.id,
      status: pass ? 'pass' : 'fail',
      sourceHash: c.sourceHash,
      criteria: Object.fromEntries(c.criteria.map((k: string) => [k, pass])),
      findings: pass
        ? []
        : [
            {
              severity: 'blocking',
              criterion: c.criteria[0],
              claim: 'wrong at the edge',
              evidence: 'src/a.js',
              challenge: 'ran it'
            }
          ],
      ...extra
    });
    await collect();
    return a;
  };
  return { f, wt, work, review, collect };
}
const N = {
  only: 'The worktree keeps its own build script in src/only.js; the project folder has none.',
  both: 'Requests are parsed in src/both.js before routing.'
};

// C1: a note learned in a worktree is checked and hashed there: a file that exists only in the worktree is kept, and a file that is in both
// folders is hashed as the worker saw it. `map` says where it was learned.
test('C1: a note learned in a worktree is kept and hashed in the worktree, and the entry says where it was learned', async () => {
  const { f, wt, work, review } = await wtFixture();
  try {
    putIn(wt, 'src/only.js', 'w\n');
    putIn(wt, 'src/both.js', 'worktree content\n');
    putIn(f.project, 'src/both.js', 'project content\n');
    await work('T1', 'wworker', {
      learned: [
        { about: 'src/only.js', note: N.only },
        { about: 'src/both.js', note: N.both }
      ]
    });
    assert.deepEqual(
      (f.d.task('T1').mapOffer ?? []).map((o: any) => o.about),
      ['src/only.js', 'src/both.js'],
      'both offers kept at collect'
    );
    const rv = await review('T1', 'wreview', true);
    assert.ok(mapPart(rv.prompt).includes('src/only.js'), "the reviewer is shown the worktree's offer");
    assert.equal(f.d.task('T1').state, 'verified_done');
    const only = f.d.get('map', idOf('src/only.js', N.only)),
      both = f.d.get('map', idOf('src/both.js', N.both));
    assert.ok(only, 'learned');
    assert.equal(only.sha256, sha('w\n'));
    assert.equal(only.learnedIn, wt);
    assert.equal(both.sha256, sha('worktree content\n'), 'hashed where the worker saw it');
    assert.equal(both.learnedIn, wt);
    assert.deepEqual(
      f.d.mapNow().map((e: any) => e.now),
      ['same', 'same']
    );
    f.d.close();
    const r = spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        '--no-warnings',
        join(ROOT, 'src', 'cli.ts'),
        'map',
        '--state',
        join(f.root, 'state.sqlite')
      ],
      { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
    );
    f.d = new Director(join(f.root, 'state.sqlite'));
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.split('\n').filter((l: string) => l.includes(`learned in ${wt}`)).length === 2, r.stdout);
  } finally {
    f.cleanup();
  }
});

// C1 (lead, second verification): where an entry was learned follows its latest look. A note first learned in the worktree and then
// confirmed by a task that worked in the project folder carries the project folder's hash, so it must no longer say it was learned in the
// worktree: judged there, against the other folder's content, it would be called changed while nothing changed.
test('C1 (lead): a note learned in a worktree and confirmed from the project folder is then judged in the project folder', async () => {
  const { f, wt, work, review } = await wtFixture();
  try {
    putIn(wt, 'src/both.js', 'worktree content\n');
    putIn(f.project, 'src/both.js', 'project content\n');
    await work('T1', 'wworker', { learned: [{ about: 'src/both.js', note: N.both }] });
    await review('T1', 'wreview', true);
    const id = idOf('src/both.js', N.both);
    assert.equal(f.d.get('map', id).learnedIn, wt);
    await work('T2', 'worker', { learned: [{ about: 'src/both.js', note: N.both }] });
    await review('T2', 'review', true);
    assert.equal(f.d.task('T2').state, 'verified_done');
    const e = f.d.get('map', id);
    assert.equal(e.count, 2, 'confirmed');
    assert.equal(e.sha256, sha('project content\n'), 'the look of the task that confirmed it');
    assert.equal(e.learnedIn, undefined, 'no longer said to be learned in the worktree');
    assert.deepEqual(
      f.d.mapNow().map((x: any) => x.now),
      ['same'],
      'and not called changed'
    );
  } finally {
    f.cleanup();
  }
});

// C1: a file that is in both folders is hashed as the worker saw it, in the worktree, not as the project folder has it.
test("C1: a note about a file in both folders, learned in the worktree, carries the worktree file's hash", async () => {
  const { f, wt, work, review } = await wtFixture();
  try {
    putIn(wt, 'src/both.js', 'worktree content\n');
    putIn(f.project, 'src/both.js', 'project content\n');
    await work('T1', 'wworker', { learned: [{ about: 'src/both.js', note: N.both }] });
    await review('T1', 'wreview', true);
    assert.equal(
      f.d.get('map', idOf('src/both.js', N.both)).sha256,
      sha('worktree content\n'),
      'the hash of the file the worker saw'
    );
  } finally {
    f.cleanup();
  }
});

// C1: a send compares each entry with the file in the folder of the session it goes to: absent there, not sent (and not marked gone while
// another authorized folder has it); different there, sent saying so; the same, sent plainly. Gone only when absent everywhere.
test("C1: each send judges the map in its own session's folder; an entry is marked gone only when no authorized folder has its path", async () => {
  const { f, wt, work, review } = await wtFixture(4);
  try {
    putIn(wt, 'src/only.js', 'w\n');
    putIn(wt, 'src/both.js', 'worktree content\n');
    putIn(f.project, 'src/both.js', 'project content\n');
    await work('T1', 'wworker', {
      learned: [
        { about: 'src/only.js', note: N.only },
        { about: 'src/both.js', note: N.both }
      ]
    });
    await review('T1', 'wreview', true);
    const [io, ib] = [idOf('src/only.js', N.only), idOf('src/both.js', N.both)];
    assert.ok(f.d.get('map', io), 'the note about a file only the worktree has was learned');
    // To the project folder: only.js is not there, both.js differs from what was learned.
    let a = await f.d.dispatch('T2', 'worker', f.adapter),
      part = mapPart(a.prompt);
    assert.ok(!part.includes(io), 'not sent where its path is absent');
    assert.equal(f.d.get('map', io).gone, undefined, 'not marked gone: the worktree has it');
    assert.match(
      part.split('\n').find((l: string) => l.includes(ib)) ?? '',
      /its file changed since this note was learned/
    );
    f.adapter.finish(f.d.get('attempt', a.id), {
      taskId: 'T2',
      attemptId: a.id,
      status: 'reported_done',
      summary: 'did it'
    });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await review('T2', 'review', true);
    // To the worktree: both are sent, neither changed.
    a = await f.d.dispatch('T3', 'wworker', f.adapter);
    part = mapPart(a.prompt);
    for (const id of [io, ib]) {
      const l = part.split('\n').find((x: string) => x.includes(id));
      assert.ok(l, `${id} sent`);
      assert.doesNotMatch(l!, /changed/);
    }
    f.adapter.finish(f.d.get('attempt', a.id), {
      taskId: 'T3',
      attemptId: a.id,
      status: 'reported_done',
      summary: 'did it'
    });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    // Absent everywhere: marked gone at the next send.
    await review('T3', 'wreview', true);
    rmSync(join(wt, 'src', 'only.js'));
    await f.d.dispatch('T4', 'worker', f.adapter);
    assert.ok(f.d.get('map', io).gone, 'gone once no folder has it');
    assert.equal(f.d.get('map', ib).gone, undefined);
  } finally {
    f.cleanup();
  }
});

// C1 (a mutant survived without it): a gone mark is cleared when any authorized folder has the path again, even when the send goes to a
// folder that does not have it; the mark is what the bound removes first.
test('C1: a gone mark is cleared at a send when another authorized folder has the path again', async () => {
  const { f, wt } = await wtFixture(1);
  try {
    const about = 'src/back.js',
      note = 'The retry loop lives in src/back.js.',
      id = idOf(about, note),
      at = new Date().toISOString();
    f.d.put('map', id, {
      id,
      about,
      note,
      kind: 'file',
      sha256: sha('x'),
      size: 1,
      mtimeMs: 0,
      task: 'S',
      plan: 'seed',
      attempt: 'seed',
      learnedAt: at,
      confirmedAt: at,
      verified: 'reviewed',
      count: 1,
      gone: at
    });
    putIn(wt, about, 'x');
    const a = await f.d.dispatch('T1', 'worker', f.adapter);
    assert.ok(!mapPart(a.prompt).includes(id), 'not sent: the project folder has no such file');
    assert.equal(f.d.get('map', id).gone, undefined, 'the mark is cleared: the worktree has it');
  } finally {
    f.cleanup();
  }
});

// C2: a reviewer names an id that is both offered again by its worker and already stored: the offer and the entry both go, each with its
// event, and the verdict is what it was.
test('C2: a rejected id that is both offered and stored removes the offer and the entry, with both events; the verdict is unchanged', async () => {
  for (const pass of [true, false]) {
    const { f, work, review } = await wtFixture(2);
    try {
      putIn(f.project, 'src/a.js', 'a\n');
      const X = { about: 'src/a.js', note: 'Configuration is read once in src/a.js at start.' },
        id = idOf(X.about, X.note);
      await work('T1', 'worker', { learned: [X] });
      await review('T1', 'review', true);
      assert.ok(f.d.get('map', id), 'stored');
      await work('T2', 'worker', { learned: [X] });
      assert.equal(f.d.task('T2').mapOffer?.[0]?.id, id, 'offered again');
      await review('T2', 'review', pass, { mapWrong: [{ id, why: 'src/a.js reads it at every request' }] });
      assert.equal(f.d.task('T2').state, pass ? 'verified_done' : 'needs_fix', 'the verdict stands');
      assert.equal(f.d.get('map', id), null, 'the stored entry is gone');
      assert.equal(f.d.task('T2').mapOffer, undefined, 'the offer is gone');
      const ev = f.d.all('event');
      assert.equal(ev.filter((e: any) => e.type === 'map_offer_rejected' && e.id === id).length, 1);
      assert.equal(
        ev.filter((e: any) => e.type === 'map_entry_removed' && e.id === id && e.by === 'reviewer').length,
        1
      );
    } finally {
      f.cleanup();
    }
  }
});

// C3: a file whose size changed is `changed` before anything else, also when it is now over the hashing limit; a file whose content cannot
// be compared (learned over the limit, same size) is `unknown`, counted apart and sent with words that say so.
test('C3: a file that grew past the hashing limit is changed; one that cannot be compared is unknown, shown and counted as such', async () => {
  const { f, work, review } = await wtFixture(3);
  try {
    const big = Buffer.alloc(1024 * 1024 + 10, 97);
    putIn(f.project, 'data/small.txt', 'small\n');
    putIn(f.project, 'data/big.bin', big);
    const S = { about: 'data/small.txt', note: 'The fixture data lives in data/small.txt.' },
      B = { about: 'data/big.bin', note: 'data/big.bin is the recorded sample.' };
    await work('T1', 'worker', { learned: [S, B] });
    await review('T1', 'review', true);
    const [is, ib] = [idOf(S.about, S.note), idOf(B.about, B.note)];
    assert.equal(f.d.get('map', ib).sha256, null, 'over the limit: no hash');
    assert.equal(f.d.get('map', is).sha256, sha('small\n'));
    const now = () => Object.fromEntries(f.d.mapNow().map((e: any) => [e.id, e.now]));
    assert.equal(now()[is], 'same');
    putIn(f.project, 'data/small.txt', Buffer.alloc(1024 * 1024 + 5, 98));
    assert.equal(now()[is], 'changed', 'grew past the limit: changed');
    putIn(f.project, 'data/small.txt', 'small\n');
    assert.deepEqual(now(), { [is]: 'same', [ib]: 'unknown' }, 'learned without a hash: cannot be compared');
    putIn(f.project, 'data/small.txt', Buffer.alloc(1024 * 1024 + 5, 98));
    putIn(f.project, 'data/big.bin', Buffer.concat([big, Buffer.from('more')]));
    assert.equal(now()[ib], 'changed', 'size differs: changed');
    putIn(f.project, 'data/big.bin', Buffer.alloc(big.length, 99));
    assert.equal(now()[ib], 'unknown', 'same size, other content, no hash: unknown');
    assert.deepEqual(f.d.mapCounts(), { entries: 2, gone: 0, changed: 1, unknown: 1 });
    const a = await f.d.dispatch('T2', 'worker', f.adapter),
      part = mapPart(a.prompt);
    assert.match(part.split('\n').find((l: string) => l.includes(ib)) ?? '', /could not compare/);
    assert.match(part.split('\n').find((l: string) => l.includes(is)) ?? '', /changed since this note was learned/);
    f.d.close();
    const cli = (...x: string[]) =>
      spawnSync(
        process.execPath,
        [
          '--experimental-strip-types',
          '--no-warnings',
          join(ROOT, 'src', 'cli.ts'),
          ...x,
          '--state',
          join(f.root, 'state.sqlite')
        ],
        { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
      );
    const m = cli('map');
    assert.match(m.stdout.split('\n').find((l: string) => l.includes(ib)) ?? '', /unknown now/);
    const rep =
      cli('report')
        .stdout.split('\n')
        .find((l: string) => /خريطة المشروع/.test(l)) ?? '';
    assert.match(rep, /تغيّر ملف 1/);
    assert.match(rep, /تعذّرت مقارنة ملف 1/);
    f.d = new Director(join(f.root, 'state.sqlite'));
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ D: the pull request's description follows its text, not the commit
const reportLine = (state: string) => {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'report', '--state', state],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );
  return r.stdout.split('\n').find((l: string) => l.includes('وصف طلب الدمج')) ?? '';
};

// D1: a task added to a complete plan whose work changes no file (its checks only) adds no commit; the description must still name it.
test("D1: a task that adds no commit still enters the pull request's description", async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('one, then a check-only task', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    const head = x.git('rev-parse', 'HEAD');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    await settle(L, x, 'T2', {});
    assert.equal(x.git('rev-parse', 'HEAD'), head, 'no commit was added');
    assert.equal(x.d.deliveryRecord().tasks.T2.empty, true);
    assert.match(L.prs(x.root)[0].body, /### T2: work T2\n- Commit: no changes/, 'the description names the task');
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
    assert.equal(x.d.deliveryStatus().prBodyBehind, undefined);
  } finally {
    x.cleanup();
  }
});

// D2: a record written by 0.11.2 after a refused update: `bodyFor` is the head although the far side still has the old text. Built by hand
// in that shape (0.11.2 src/director.ts publish: on a refused edit it wrote pr = {url, bodyFor: head} and an event, nothing else).
test('D2: a record in the 0.11.2 shape, whose refused update was stored as done, is behind and is corrected by its next delivery step', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 1);
    await settle(L, x, 'T2');
    const rec = x.d.deliveryRecord();
    x.d.put('delivery', rec.root, { ...rec, pr: { url: rec.pr.url, bodyFor: rec.head } });
    assert.doesNotMatch(L.prs(x.root)[0].body, /### T2/, 'the far side has the old text');
    assert.equal(x.d.deliveryStatus().prBodyBehind?.head, rec.head, 'shown as behind');
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'corrected by the next delivery step');
    assert.equal(x.d.deliveryStatus().prBodyBehind, undefined);
  } finally {
    x.cleanup();
  }
});

// D: the description is a function of the record: the same record gives the same text and the same hash, after a reopen too; the hash on
// record is that of the text written.
test('D: the description is deterministic, and the hash on record is the hash of the text last written', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('two tasks', [L.task('T1'), L.task('T2', ['T1'])], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    await settle(L, x, 'T2');
    const a = x.d.prBody(),
      b = x.d.prBody();
    assert.equal(a, b);
    L.reopen((x.d.close() as any) ?? x);
    const c = x.d.prBody();
    assert.equal(c, a, 'the same after a reopen');
    assert.equal(x.d.deliveryRecord().pr.bodyHash, sha(a));
    assert.equal(L.prs(x.root)[0].body, a);
  } finally {
    x.cleanup();
  }
});

// D3: the promise is kept and bounded. A refused update is tried again by delivery steps no sooner than ten minutes after the last try,
// keyed by the text, until six tries for that text were refused; then no step tries by itself, deliver still does, and the report says so.
test('D3: delivery steps try a refused description again at most six times for the same text; then only deliver, and the report says so', async () => {
  const L = await lab2(),
    x = L.labFixture(),
    D = await import('../src/director.ts');
  try {
    let t = Date.parse('2026-12-08T10:00:00Z');
    x.d.now = () => t;
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 99);
    await settle(L, x, 'T2');
    const edits = () => ghOf(L, x, 'edit').length,
      first = edits();
    // No relay runs here: the report promises no next try by itself.
    x.d.close();
    assert.match(
      reportLine(x.state),
      /\(فشل gh pr edit\)؛ لا متابعة تلقائية تعمل الآن لتعيد المحاولة ← \.\/director deliver/
    );
    assert.doesNotMatch(reportLine(x.state), /تُعاد المحاولة تلقائيًا/);
    L.reopen(x);
    x.d.now = () => t;
    for (let n = 2; n <= 6; n++) {
      t += BODY_RETRY(D) - 1;
      await x.d.tick(x.adapter, L.opts);
      assert.equal(edits(), first + n - 2, `not before the interval (${n})`);
      t += 1;
      await x.d.tick(x.adapter, L.opts);
      assert.equal(edits(), first + n - 1, `try ${n}`);
    }
    for (let i = 0; i < 3; i++) {
      t += 10 * BODY_RETRY(D);
      await x.d.tick(x.adapter, L.opts);
    }
    assert.equal(edits(), first + 5, 'no seventh try by a delivery step');
    assert.equal(x.d.deliveryStatus().prBodyBehind.tries, 6);
    assert.equal((D as any).BODY_TRIES_MAX, 6);
    assert.equal(x.d.bodyRetryPending(), false, 'nothing will try by itself');
    x.d.close();
    assert.match(reportLine(x.state), /لن تُعاد المحاولة تلقائيًا/);
    assert.match(reportLine(x.state), /\.\/director deliver/);
    L.reopen(x);
    x.d.now = () => t;
    await x.d.deliver();
    assert.equal(edits(), first + 6, 'deliver still tries');
    L.refuseEdits(x.root, 0);
    await x.d.deliver();
    assert.equal(x.d.deliveryStatus().prBodyBehind, undefined);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
    assert.equal(
      x.d.all('event').filter((e: any) => e.type === 'delivery_pr_body_not_updated').length,
      1,
      'told once for this text'
    );
  } finally {
    x.cleanup();
  }
});
const BODY_RETRY = (D: any) => D.BODY_RETRY_MS as number;

// D3 (lead, second verification): the six tries belong to one text. Tries refused for an earlier text are not carried to a new one: a
// description that changed (a task was added) starts at one, or it would get fewer tries than the bound says.
test('D3 (lead): refused tries are counted for the text refused; a new text starts at one', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 99);
    await settle(L, x, 'T2');
    const rec = x.d.deliveryRecord();
    assert.equal(rec.pr.bodyTries, 1);
    assert.equal(rec.pr.bodyFailedHash, sha(x.d.prBody()));
    // As if five tries had been refused for another text (the one before this task was added).
    x.d.put('delivery', rec.root, { ...rec, pr: { ...rec.pr, bodyFailedHash: '0'.repeat(64), bodyTries: 5 } });
    await x.d.deliver();
    const now = x.d.deliveryRecord().pr;
    assert.equal(now.bodyFailedHash, sha(x.d.prBody()), 'the text refused now');
    assert.equal(now.bodyTries, 1, 'its first try');
    assert.equal(x.d.bodyRetryPending(), true, 'it will be tried again');
    assert.equal(
      x.d.all('event').filter((e: any) => e.type === 'delivery_pr_body_not_updated').length,
      2,
      'told once for each text'
    );
  } finally {
    x.cleanup();
  }
});

// D3: a relay does not end while a description is behind after a refused update with fewer than six tries refused for its text (it would
// try again); it ends at once when six were refused, and the report then promises nothing.
test('D3: the relay stays while a refused description will be tried again, and ends when six tries were refused', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 99);
    await settle(L, x, 'T2');
    assert.ok(
      x.d.currentTasks().every((t: any) => t.state === 'verified_done'),
      'the plan is complete'
    );
    x.d.close();
    const { spawn } = await import('node:child_process');
    const relay = () => {
      const p = spawn(
        process.execPath,
        [
          '--experimental-strip-types',
          '--no-warnings',
          join(ROOT, 'src', 'cli.ts'),
          'watch',
          '--relay',
          '--interval',
          '1',
          '--state',
          x.state
        ],
        { env: { ...process.env, DIRECTOR_NO_RELAY: '1' }, stdio: ['ignore', 'pipe', 'pipe'] }
      );
      let out = '';
      p.stdout!.on('data', b => {
        out += b;
      });
      p.stderr!.on('data', b => {
        out += b;
      });
      return { p, out: () => out, ended: new Promise<number | null>(r => p.on('exit', c => r(c))) };
    };
    const r1 = relay();
    try {
      await new Promise(r => setTimeout(r, 3500));
      assert.equal(r1.p.exitCode, null, `the relay stays: ${r1.out()}`);
      assert.match(r1.out(), /تُعاد المحاولة تلقائيًا/, 'its report says when');
    } finally {
      r1.p.kill('SIGTERM');
      await r1.ended;
    }
    const d = new Director(x.state),
      rec = d.deliveryRecord();
    d.put('delivery', rec.root, { ...rec, pr: { ...rec.pr, bodyTries: 6 } });
    d.close();
    const r2 = relay();
    const code = await Promise.race([r2.ended, new Promise<string>(r => setTimeout(() => r('still running'), 8000))]);
    if (code === 'still running') r2.p.kill('SIGKILL');
    assert.notEqual(code, 'still running', 'six refused: the relay ends');
    assert.match(r2.out(), /لن تُعاد المحاولة تلقائيًا/);
    L.reopen(x);
  } finally {
    x.cleanup();
  }
});

// ------------------------------------------------------------------ E: the repair message names every failed check
/** The parts of a repair message: the list (id -> its entry), the ids left out for room, the sections shown (id -> text). */
function readRepair(s: string) {
  const lines = s.split('\n'),
    list = new Map<string, string>(),
    left = new Set<string>(),
    shown = new Map<string, string>();
  const m = /^Independent checks failed \((\d+)\): (.*)$/.exec(lines[0]);
  assert.ok(m, 'the first line lists the checks');
  for (const e of m[2].split('; ')) {
    const id = /^\[([^\]]+)\] /.exec(e)?.[1];
    assert.ok(id, `an entry of the list: ${e}`);
    list.set(id, e);
  }
  const l =
    /^Output left out for room \((\d+)\): (.*)\. The director's record holds it; to see it, run the check's argv from the task contract\.$/m.exec(
      s
    );
  if (l) for (const id of l[2].split(', ')) left.add(id);
  for (const sec of s.split('\n---\n')) {
    const h = /^\[([^\]]+)\] exit=/m.exec(sec);
    if (h && sec.slice(h.index).includes('\n')) shown.set(h[1], sec.slice(h.index));
  }
  return { count: Number(m[1]), list, left, shown, leftLine: l ? l[0] : null };
}
const failing = (n: number, over: (i: number) => any = () => ({})) =>
  Array.from({ length: n }, (_, i) => ({
    id: `npm-run-test-integration-part-${String(i + 1).padStart(3, '0')}`,
    argv: ['npm', 'test'],
    exitCode: 1,
    timedOut: false,
    stdout: `case ${i + 1} `.padEnd(700, '.') + `\nREASON-${i + 1}`,
    stderr: '',
    ...over(i)
  }));

// E: with 75 failed checks every one is named with its exit status; each has its output or is named in a line that says its output was
// left out; the sections stay within the limit. (0.12.1 cut the list to a third of the limit and the message to the limit: 50 named.)
test('E: 75 failed checks: every check is named with its exit status, and each has its output or is named as left out for room', async () => {
  const D = await import('../src/director.ts'),
    results = failing(75, i => (i % 10 === 3 ? { exitCode: null, timedOut: true } : {})),
    s = D.failedChecksReport(results, 6000),
    r = readRepair(s);
  assert.equal(r.count, 75);
  assert.equal(r.list.size, 75, `the list names all 75 (named: ${r.list.size})`);
  for (const c of results) {
    assert.equal(r.list.get(c.id), `[${c.id}] exit=${c.exitCode}${c.timedOut ? ' TIMEOUT' : ''}`);
    assert.ok(r.shown.has(c.id) !== r.left.has(c.id), `${c.id}: output shown or named as left out, not both`);
  }
  assert.ok(r.left.size > 0 && r.shown.size > 0);
  for (const [id, sec] of r.shown)
    assert.match(sec, new RegExp(`REASON-${Number(id.slice(-3))}$`), `${id}: the end of its output`);
  const sections = s.length - s.split('\n')[0].length - (r.leftLine ? r.leftLine.length + 1 : 0) - 1;
  assert.ok(sections <= 6000, `sections ${sections}`);
});

// E property: 1 to 200 failed checks of random id lengths, outputs and exits: every id with its exit; every id has its output or is named
// left out, never both; a section whose output is not whole says so; the sections stay within the limit; no left-out line when none was.
test('E property: 1 to 200 failed checks: each named with its exit; each has output or is named left out; partial output says so; bounded', async () => {
  const D = await import('../src/director.ts'),
    fc = (await import('fast-check')).default;
  await fc.assert(
    fc.property(
      fc.integer({ min: 1, max: 200 }),
      fc.integer({ min: 1, max: 40 }),
      fc.array(fc.integer({ min: 0, max: 5000 }), { minLength: 1, maxLength: 7 }),
      fc.boolean(),
      (n, idLen, sizes, both) => {
        const results = Array.from({ length: n }, (_, i) => ({
          id: `${'k'.repeat(idLen)}${i}`,
          exitCode: i % 7 === 0 ? null : 1 + (i % 3),
          timedOut: i % 7 === 0,
          ...(i % 11 === 5 ? { spawnError: 'ENOENT' } : {}),
          stdout: 'o'.repeat(sizes[i % sizes.length]) + (sizes[i % sizes.length] ? `\nEND${i}` : ''),
          stderr: both && i % 2 ? 'e'.repeat(sizes[(i + 1) % sizes.length]) : ''
        }));
        const s = D.failedChecksReport(results, 6000),
          r = readRepair(s);
        assert.equal(r.count, n);
        assert.equal(r.list.size, n);
        for (const c of results) {
          assert.ok(r.list.get(c.id)!.startsWith(`[${c.id}] exit=${c.exitCode}`));
          assert.ok(r.shown.has(c.id) !== r.left.has(c.id), `${c.id}: shown xor left`);
        }
        for (const [id, sec] of r.shown) {
          const c = results.find(x => x.id === id)!,
            whole = D.checkOutput(c, Infinity),
            body = sec.slice(sec.indexOf('\n') + 1);
          if (whole && body !== whole)
            assert.match(
              sec.split('\n')[0],
              /\(output: its last \d+ of \d+ characters\)$/,
              `${id}: partial output says so`
            );
        }
        assert.equal(!!r.leftLine, r.left.size > 0);
        const sections = s.length - s.split('\n')[0].length - (r.leftLine ? r.leftLine.length + 1 : 0) - 1;
        assert.ok(sections <= 6000, `sections ${sections}`);
      }
    ),
    { seed: 1222, numRuns: 150, endOnFailure: true, includeErrorInReport: true }
  );
});

// E (the places that cut text): a review's blocking finding is never dropped for room behind non-blocking ones, and the repair says how many
// findings were left out. (0.12.1 kept the first 50 in the reviewer's order: a fail whose one blocking finding was the 55th was not a verdict.)
test('E: a fail whose only blocking finding comes after 50 others is a fail; the repair names it and says how many were left out', async () => {
  const { f, work } = await wtFixture(1);
  try {
    await work('T1', 'worker');
    const a = await f.d.dispatchReview('T1', 'review', f.adapter),
      c = contractOf(a.prompt);
    const findings = [
      ...Array.from({ length: 54 }, (_, i) => ({
        severity: 'non_blocking',
        criterion: null,
        claim: `style ${i}`,
        evidence: 'a.js',
        challenge: ''
      })),
      { severity: 'blocking', criterion: 'AC1', claim: 'THE-REAL-DEFECT', evidence: 'a.js:9', challenge: 'ran it' }
    ];
    f.adapter.finish(f.d.get('attempt', a.id), {
      taskId: 'T1',
      attemptId: a.id,
      status: 'fail',
      sourceHash: c.sourceHash,
      criteria: { AC1: false },
      findings
    });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    const t = f.d.task('T1');
    assert.equal(t.state, 'needs_fix', `a verdict: ${t.state} ${t.reason}`);
    assert.match(t.findings, /THE-REAL-DEFECT/);
    assert.match(t.findings, /5 more findings of this review were left out/);
  } finally {
    f.cleanup();
  }
});

// E: lists the owner must act on are not cut silently: more than 20 secret-looking files are counted; more than ten advisories are counted in
// the pull request's description; more than 20 answers to findings are counted for the reviewer.
test('E: a delivery block names 20 paths and how many more; the description counts the advisories past ten; the reviewer is told of responses past 20', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('secrets', [L.task('T1')], { mode: 'branch' })));
    const files: Record<string, string> = { 'ok.txt': 'ok' };
    for (let i = 0; i < 25; i++) files[`k${String(i).padStart(2, '0')}.pem`] = 'x';
    await settle(L, x, 'T1', files);
    const why = x.d.deliveryStatus().blocked.detail[0];
    assert.match(why, /, and 5 more\. Move them/, why);
  } finally {
    x.cleanup();
  }
  const y = L.labFixture();
  try {
    y.d.approve(y.d.setPlan(L.spec('advice', [L.task('T1')], { mode: 'branch' })));
    await settle(L, y, 'T1');
    const t = y.d.task('T1');
    y.d.saveTask({
      ...t,
      advisories: Array.from({ length: 13 }, (_, i) => ({ severity: 'non_blocking', claim: `advice ${i}` }))
    });
    assert.match(y.d.prBody(), /- 3 more reviewer advisories \(non-blocking\) are in the director's record/);
  } finally {
    y.cleanup();
  }
  const { f, work } = await wtFixture(1);
  try {
    await work('T1', 'worker', {
      responses: Array.from({ length: 23 }, (_, i) => ({ finding: `f${i}`, verdict: 'fixed', evidence: 'done' }))
    });
    const a = await f.d.dispatchReview('T1', 'review', f.adapter),
      r = contractOf(a.prompt).executorResponse;
    assert.equal(r.length, 21);
    assert.match(r[20].finding, /^3 more responses$/);
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ F: smaller things
const BIN = join(ROOT, 'bin', 'director'),
  FURNISHED = '.director-furnished.json';
const readJson = (p: string) => JSON.parse(readFileSync(p, 'utf8'));

// F (.before-refresh): new and refresh record the hash of every file they write. A file that still has the hash of what was shipped holds
// nothing of the manager's and is replaced with no copy; a file the manager changed is kept beside the new one, never over an earlier kept
// copy (the next free numbered name), and not again when a kept copy already has exactly that content.
test('F: refresh replaces a file still as shipped without a copy, keeps a changed one under the next free name, and never overwrites a kept copy', () => {
  const l = lab(),
    p = packageCopy();
  try {
    assert.equal(l.run(p.bin, 'new', '--dir', l.mgr).status, 0);
    // A later version of the package: its templates and skills say more.
    const upgrade = (n: number) => {
      for (const f of [
        'templates/manager/AGENTS.md',
        'templates/manager/tool-docs.md',
        'templates/manager/prompts/goal.md',
        'skills/director-run/SKILL.md'
      ])
        writeFileSync(join(p.pkg, f), readFileSync(join(p.pkg, f), 'utf8') + `\nAdded by upgrade ${n}.\n`);
    };
    writeFileSync(join(l.mgr, 'tool-docs.md'), "the manager's own list\n");
    upgrade(1);
    let r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    for (const f of ['AGENTS.md', 'CLAUDE.md', 'prompts/goal.md', '.claude/skills/director-run/SKILL.md'])
      assert.ok(!existsSync(join(l.mgr, f + '.before-refresh')), `${f}: as shipped, so no copy`);
    assert.match(readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'), /Added by upgrade 1\./, 'replaced');
    assert.equal(
      readFileSync(join(l.mgr, 'tool-docs.md.before-refresh'), 'utf8'),
      "the manager's own list\n",
      "the manager's change is kept"
    );
    // A second change and a second upgrade: the first kept copy stays as it was; the new one takes the next free name.
    writeFileSync(join(l.mgr, 'tool-docs.md'), 'a second change\n');
    upgrade(2);
    r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      readFileSync(join(l.mgr, 'tool-docs.md.before-refresh'), 'utf8'),
      "the manager's own list\n",
      'never overwritten'
    );
    assert.equal(readFileSync(join(l.mgr, 'tool-docs.md.before-refresh.2'), 'utf8'), 'a second change\n');
    for (const f of ['AGENTS.md', 'prompts/goal.md'])
      assert.ok(!existsSync(join(l.mgr, f + '.before-refresh')), `${f}: still as shipped, still no copy`);
    // The same change again: a kept copy already has exactly that content, so no third copy. Unchanged and refreshed again: nothing kept.
    writeFileSync(join(l.mgr, 'tool-docs.md'), 'a second change\n');
    r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.ok(!existsSync(join(l.mgr, 'tool-docs.md.before-refresh.3')), 'no copy of a content already kept');
    r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      readdirSync(l.mgr)
        .filter(n => n.includes('.before-refresh'))
        .sort(),
      ['tool-docs.md.before-refresh', 'tool-docs.md.before-refresh.2']
    );
    const rec = readJson(join(l.mgr, FURNISHED));
    for (const f of [
      'AGENTS.md',
      'CLAUDE.md',
      'README.md',
      'tool-docs.md',
      'prompts/goal.md',
      'prompts/skill.md',
      '.claude/skills/director-run/SKILL.md'
    ])
      assert.equal(rec[f], sha(readFileSync(join(l.mgr, f), 'utf8')), `${f}: its shipped hash is on record`);
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// F (lead, second verification): the constraints follow the same record. A constraints file this command wrote is as shipped even when its
// text is no longer in the engine's list of shipped texts (two upgrades on), so it is replaced; one the owner edited is never replaced and
// the new text is put beside it.
test("F (lead): a constraints file on record as shipped is replaced by a later version's text; one the owner edited is kept, with the new text beside it", () => {
  const l = lab(),
    p = packageCopy();
  try {
    assert.equal(l.run(p.bin, 'new', '--dir', l.mgr).status, 0);
    const tpl = join(p.pkg, 'templates', 'manager', 'CONSTRAINTS.md'),
      mine = join(l.mgr, 'CONSTRAINTS.md');
    const upgrade = (n: number) => writeFileSync(tpl, readFileSync(tpl, 'utf8') + `\nA point added by upgrade ${n}.\n`);
    upgrade(1);
    let r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.match(readFileSync(mine, 'utf8'), /upgrade 1\./);
    upgrade(2);
    r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      readFileSync(mine, 'utf8'),
      /upgrade 2\./,
      'on record as shipped by the first upgrade: replaced by the second'
    );
    assert.ok(!existsSync(mine + '.new'), 'nothing to compare');
    writeFileSync(mine, "the owner's own rules\n");
    upgrade(3);
    r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(mine, 'utf8'), "the owner's own rules\n", "the owner's file is never replaced");
    assert.match(readFileSync(mine + '.new', 'utf8'), /upgrade 3\./, 'the new text is beside it');
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// F: a manager folder from an older version has no record of what was shipped, or one that cannot be read: every file that differs from the
// new text is treated as changed by the manager and kept, and the record is written for the next time.
test('F: with no record of what was shipped, or an unreadable one, every file that differs is kept; the record is then written', () => {
  for (const bad of [null, '{not json']) {
    const l = lab();
    try {
      assert.equal(l.run(BIN, 'new', '--dir', l.mgr).status, 0);
      if (bad === null) rmSync(join(l.mgr, FURNISHED), { force: true });
      else writeFileSync(join(l.mgr, FURNISHED), bad);
      writeFileSync(join(l.mgr, 'AGENTS.md'), 'from an older version, or edited: nobody can tell\n');
      const r = l.director('refresh');
      assert.equal(r.status, 0, r.stderr);
      assert.equal(
        readFileSync(join(l.mgr, 'AGENTS.md.before-refresh'), 'utf8'),
        'from an older version, or edited: nobody can tell\n'
      );
      assert.ok(!existsSync(join(l.mgr, 'README.md.before-refresh')), 'a file equal to the new text needs no copy');
      assert.equal(readJson(join(l.mgr, FURNISHED))['AGENTS.md'], sha(readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8')));
    } finally {
      l.cleanup();
    }
  }
});

// F: the warning about a skill changed after approval says what an amendment does (adds new tasks, which carry the new text) and that a task
// already approved keeps the text approved with it; in status and in the report.
test('F: the skill warning says an amendment adds new tasks with the new text and an approved task keeps its approved text', () => {
  const l = lab();
  try {
    assert.equal(l.run(BIN, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
      0
    );
    const skill = (extra = '') =>
      `# fix-tests\nUse when: a test fails.\nSteps: read it first.${extra}\nWatch: flaky ones.\nDone when: it passes.\n`;
    writeFileSync(join(l.mgr, 'prompts', 'skills', 'fix-tests.md'), skill());
    writeFileSync(
      join(l.mgr, 'plans', 'p.json'),
      JSON.stringify({
        title: 's',
        readiness: { summary: 'nothing needed', items: [] },
        tasks: [
          {
            id: 'T1',
            goal: 'g',
            criteria: ['AC1'],
            checks: [{ id: 'AC1', argv: [process.execPath, '-e', '0'] }],
            skills: ['fix-tests']
          }
        ]
      })
    );
    assert.equal(
      l.director(
        'approve',
        '--hash',
        l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim(),
        '--owner-said',
        'ok'
      ).status,
      0
    );
    writeFileSync(join(l.mgr, 'prompts', 'skills', 'fix-tests.md'), skill(' Then the rest.'));
    const remedy = JSON.parse(l.director('status', '--json').stdout).skills[0].remedy;
    assert.match(remedy, /keeps the text approved with it/);
    assert.match(remedy, /amend adds new tasks, which carry the file's text as it is then/);
    const line =
      l
        .director('report')
        .stdout.split('\n')
        .find((x: string) => x.includes('fix-tests')) ?? '';
    assert.match(line, /المهمة المعتمدة تبقى على النص الذي اعتُمد معها/);
    assert.match(line, /مهام جديدة/);
  } finally {
    l.cleanup();
  }
});

// F: the guide's examples quote the folder after --dir and after cd, so a folder with a space works when copied.
test("F: the guide's examples put the folder after --dir and after cd in double quotes", () => {
  for (const f of [
    'README.md',
    'docs/GUIDE.md',
    'docs/ar/README.md',
    'templates/manager/README.md',
    'docs/ar/templates/manager/README.md'
  ]) {
    const lines = readFileSync(join(ROOT, f), 'utf8')
      .split('\n')
      .filter(l => /(^|\s)cd [~/<]|--dir [^"\s]/.test(l) || /(^|\s)(cd|--dir) "/.test(l));
    for (const l of lines) {
      assert.doesNotMatch(l, /(^|\s)cd [~/<]/, `${f}: ${l}`);
      assert.doesNotMatch(l, /--dir [~/<]/, `${f}: ${l}`);
    }
    assert.ok(lines.length > 0, `${f} has an example`);
  }
});
