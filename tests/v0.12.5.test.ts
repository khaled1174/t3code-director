// v0.12.5 (docs/PLAN-0.12.5.md, A to C; docs/DESIGN-0.12.5.md): the engine decides and speaks from what it read, not from what it
// remembers. A1 the head read decides, and a head before the last push is a stop; A2 `pushed` is what was read; A3 the push goes to the one
// GitHub repository the requests were read in; A4 a proven stop is not replaced by an unproven one, and a good reading clears it with a task
// open. B1 to B5: the description's closing sentence, a count beside its list, resolve's pointer, the commands quoted, a record created
// exclusively. Every delivery test asserts the outside world before and after: the command log (no git push, gh pr create or gh pr edit where
// nothing may be written), the remote branch's SHA in the lab's bare repository, and each request's number, head, base, state and body. Each
// test failed on an untouched 0.12.4 for the reason the plan gives (docs/evidence/v0.12.5/01-red-*.log), except those named as guards.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../src/director.ts';
import { CliAdapter } from '../src/t3.ts';
import { fixture, plan, promptContract } from './helpers.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const lab2 = () => import('./delivery-lab.ts');
const CLI = join(ROOT, 'src', 'cli.ts');
const cli = (state: string, ...x: string[]) =>
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', CLI, ...x, '--state', state], {
    encoding: 'utf8',
    env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
  });
async function settle(L: any, x: any, id: string, files: Record<string, string> = { [`${id}.txt`]: id }) {
  await L.sendWork(x, id, files);
  await x.d.tick(x.adapter, L.opts);
  await L.sendReview(x, id, true);
  await x.d.tick(x.adapter, L.opts);
}
const PR = (n: number) => `https://github.com/acme/demo/pull/${n}`;
/** Another host's SSH spelling (a reserved example domain). */
const HOST2 = 'git@elsewhere.example:';
/** A pull-request plan of one task, verified, pushed, and its request #1 opened by the director (to main). */
async function opened(L: any, x = L.labFixture()) {
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
  await settle(L, x, 'T1');
  const rec = x.d.deliveryRecord();
  assert.equal(rec.pr.url, PR(1));
  assert.equal(L.remoteSha(x.root, rec.branch), rec.head);
  return x;
}
async function laterTask(L: any, x: any, id = 'T2') {
  x.d.approve(x.d.prepareAmendment({ tasks: [L.task(id, ['T1'])] }));
  await settle(L, x, id);
  assert.equal(x.d.task(id).state, 'verified_done');
}
/** The outside world: the remote branch's SHA, main, and every request's number, head, base, state and body. */
const world = (L: any, x: any) =>
  JSON.stringify({
    branch: L.remoteSha(x.root, x.d.deliveryRecord().branch),
    main: L.remoteSha(x.root, 'main'),
    prs: L.prs(x.root).map((p: any) => [p.number, p.head, p.base, p.state, sha(p.body)])
  });
const reportOf = (x: any) => {
  x.d.close();
  const r = cli(x.state, 'report');
  x.d = new Director(x.state);
  return r.stdout;
};
const lineOf = (x: any) =>
  reportOf(x)
    .split('\n')
    .filter((l: string) => l.startsWith('التسليم') || l.startsWith('   ← '))
    .join('\n');
const notices = (x: any) => x.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length;
/** The decisive evidence where nothing may be written: every write command the engine ran during `fn`, from its own trace of every command. */
async function writesDuring(fn: () => Promise<unknown>): Promise<string[]> {
  const G: any = await import('../src/delivery.ts'),
    seen: string[] = [];
  G.setGitTrace((a: string[]) => {
    if ((a[0] === 'git' && a.includes('push')) || (a[0] === 'gh' && a[1] === 'pr' && ['create', 'edit'].includes(a[2])))
      seen.push(a.slice(0, 3).join(' '));
  });
  try {
    await fn();
  } finally {
    G.setGitTrace(null);
  }
  return seen;
}

// ================================================================== A1, A2: the head that was read decides; `pushed` is what was read
// A (a), the review's R1: T1 and T2 pushed, the branch forced back to T1's commit. deliver reads: the request's head is T1, before T2, the
// commit the engine last pushed: pr_branch naming both, `pushed` false, nothing written. The branch put back with the printed line (the
// owner's act): delivered, nothing stopped.
test('A (a): a branch moved back to T1 after T2 was pushed is a stop (pr_branch, both commits named), not "pushed": nothing written; put back, delivered', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    await laterTask(L, x);
    const rec = x.d.deliveryRecord(),
      T1 = rec.tasks.T1.commit,
      T2 = rec.head;
    assert.equal(L.remoteSha(x.root, rec.branch), T2);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'the description names T2');
    L.forceBranch(x.root, rec.branch, T1);
    let st: any;
    const before = world(L, x);
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      [],
      'no write command'
    );
    assert.equal(st.blocked?.cause, 'pr_branch', 'the moved-back branch is a stop');
    const said = st.blocked.detail[0];
    assert.ok(said.includes(T1.slice(0, 12)) && said.includes(T2.slice(0, 12)), `both commits named: ${said}`);
    assert.match(said, /moved back/);
    const back = st.blocked.detail.find((l: string) => l.startsWith('put the branch back: '));
    assert.equal(
      back,
      `put the branch back: git -C ${x.project} push --force-with-lease=refs/heads/${rec.branch}:${T1} origin ${T2}:refs/heads/${rec.branch}`,
      'the way out, whole and pasteable'
    );
    assert.equal(st.pushed, false, 'pushed is what was read');
    assert.equal(st.remoteHead, T1);
    assert.equal(world(L, x), before, 'the remote and the request are as they were');
    // The way out: the owner runs the printed line as it stands (their own act), and deliver reads again and finds it delivered as approved.
    const run = spawnSync('sh', ['-c', back.slice('put the branch back: '.length)], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(L.remoteSha(x.root, rec.branch), T2);
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      [],
      'nothing to write: the description already names T2'
    );
    assert.equal(st.blocked, null);
    assert.equal(st.pushed, true);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
  } finally {
    x.cleanup();
  }
});

// A2: between readings the report does not assert the present. The branch moved back after the last reading: a relay step owes nothing by
// that reading and asks gh nothing (the cost rule stays), and the report says "pushed" as last read, with the time. The next reading
// (deliver) says what it read.
test('A2: with no reading in the step, "pushed" is said as last read at its time; after a reading, it is what was read', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    await laterTask(L, x);
    const rec = x.d.deliveryRecord();
    L.forceBranch(x.root, rec.branch, rec.tasks.T1.commit);
    const n = L.ghCalls(x.root).length;
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.ghCalls(x.root).length, n, 'a relay step owing nothing asks gh nothing');
    let st = x.d.deliveryStatus();
    assert.equal(st.pushed, true);
    assert.ok(st.pushedReadAt, 'with the time of that reading');
    assert.match(
      lineOf(x),
      /دُفع: نعم \(عند آخر قراءة \d{4}-\d\d-\d\d \d\d:\d\d UTC\)/,
      'the report says pushed as last read, not as now'
    );
    st = await x.d.deliver();
    assert.equal(st.pushed, false);
    assert.equal(st.remoteHead, rec.tasks.T1.commit);
    assert.ok(st.pushedReadAt >= rec.push.at);
    assert.equal(
      st.owed?.push,
      true,
      'what is owed comes from the head read too (the record alone says T2 was pushed)'
    );
    assert.match(lineOf(x), /دُفع: لا \(عند آخر قراءة/);
  } finally {
    x.cleanup();
  }
});

// A (a), sideways: the branch forced to a commit beside the engine's: pr_branch, nothing written (0.12.4 stopped too, and still said "pushed").
test("A (a): a branch moved sideways to a commit the engine's branch does not contain: pr_branch, nothing written", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    await laterTask(L, x);
    const rec = x.d.deliveryRecord(),
      side = L.sideCommit(x.root, rec.tasks.T1.commit);
    L.forceBranch(x.root, rec.branch, side);
    const before = world(L, x);
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      []
    );
    assert.equal(st.blocked?.cause, 'pr_branch');
    assert.equal(st.pushed, false);
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// A (a), where no request is listed: after a merge, the later work T2 was pushed (pr_merged); the owner then moves the branch back to the
// merged commit. The remote's branch, read before any push no open request proves, is before the last push: pr_branch, nothing pushed again.
test('A (a): with no open request, a remote branch moved back before the last push is a stop too: nothing pushed over it', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.mergePr(x.root, 1);
    assert.equal((await x.d.deliver()).prDelivered, true);
    const T1 = x.d.deliveryRecord().head;
    await laterTask(L, x);
    const rec = x.d.deliveryRecord(),
      T2 = rec.head;
    assert.equal(rec.blocked?.cause, 'pr_merged');
    assert.equal(L.remoteSha(x.root, rec.branch), T2, 'T2 pushed after the merge');
    L.forceBranch(x.root, rec.branch, T1);
    const before = world(L, x);
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      [],
      'nothing pushed again'
    );
    assert.equal(st.blocked?.cause, 'pr_branch');
    assert.match(st.blocked.detail[0], /moved back/);
    assert.ok(st.blocked.detail[0].includes(T2.slice(0, 12)));
    assert.equal(st.pushed, false);
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// A (a), the lead's point: a stop between a push and its record. The remote holds the engine's head while the record says the push before
// it. The head read is the engine's own and not before the last push on record: proven, not a stop; nothing is pushed again (the reading
// shows it there) and the push is recorded from the reading.
test('A (a): a push whose record a stop lost is proven by the reading: not a stop, not pushed again, recorded from the reading', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    await laterTask(L, x);
    const rec = x.d.deliveryRecord(),
      T1 = rec.tasks.T1.commit,
      T2 = rec.head;
    // As if the engine stopped after `git push` of T2 and before the transaction that records it (the crash sweep stops there too).
    x.d.tx(() =>
      x.d.put('delivery', rec.root, {
        ...rec,
        push: { head: T1, at: rec.push.at },
        seen: { head: T1, at: rec.push.at }
      })
    );
    assert.equal(x.d.deliveryStatus().pushed, false, 'the record alone says T2 was not pushed');
    const before = world(L, x);
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      [],
      'not pushed again: the reading shows T2 there'
    );
    assert.equal(st.blocked, null, 'proven, not a stop');
    assert.equal(st.pushed, true);
    assert.equal(x.d.deliveryRecord().push.head, T2);
    assert.equal(x.d.deliveryRecord().push.by, 'reading');
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// A (b) (guard: as in 0.12.4): a request the engine adopted, having pushed nothing itself: any commit its branch contains proves it. Here gh
// was missing, the owner pushed the branch at the plan's start and opened a request by hand; gh back, deliver adopts it, pushes the work and
// writes its description.
test("A (b) (guard): a request adopted with nothing pushed by the engine, its head a commit the engine's branch contains: adopted and written", async () => {
  const L = await lab2(),
    x = L.labFixture(),
    was = process.env.DIRECTOR_GH;
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    process.env.DIRECTOR_GH = join(x.root, 'no-such-gh');
    await settle(L, x, 'T1');
    process.env.DIRECTOR_GH = was;
    const rec = x.d.deliveryRecord();
    assert.equal(rec.blocked?.cause, 'gh_unavailable');
    assert.ok(!rec.push, 'the engine pushed nothing');
    L.sh(x.project, 'push', '-q', 'origin', `${rec.start}:refs/heads/${rec.branch}`);
    L.plantPr(x.root, rec.branch, 'main');
    const st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.pr, PR(1));
    assert.equal(x.d.deliveryRecord().pr.adopted, true);
    assert.equal(L.remoteSha(x.root, rec.branch), rec.head, 'the work pushed');
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'and the description written');
    assert.equal(st.pushed, true);
  } finally {
    process.env.DIRECTOR_GH = was;
    x.cleanup();
  }
});

// ================================================================== A3: the destination of the push is proven
// A (c), the review's R2: a push goes where Git resolves the remote's push URL. To another repository (pushurl), to two places (two pushurl),
// or to another host (url.*.pushInsteadOf): push_destination, nothing written anywhere. Each other place is a real repository the lab's ssh
// reaches, so a push there would land: it does not. Then the configuration put right: deliver pushes and opens.
test('A (c): a push URL to another repository, two push URLs, a pushInsteadOf to another host: push_destination, zero writes; put right, delivered', async () => {
  const L = await lab2();
  for (const how of ['other repository', 'two destinations', 'another host'] as const) {
    const x = L.labFixture();
    try {
      const other =
        how === 'another host'
          ? L.otherRepo(x.root, 'acme/demo', 'elsewhere.example')
          : L.otherRepo(x.root, 'other/demo');
      if (how === 'other repository') L.setPushUrls(x, ['git@github.com:other/demo.git']);
      else if (how === 'two destinations') L.setPushUrls(x, [L.LAB_REMOTE, 'git@github.com:other/demo.git']);
      else L.sh(x.project, 'config', `url.${HOST2}.pushInsteadOf`, 'git@github.com:');
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      const writes = await writesDuring(() => settle(L, x, 'T1')),
        rec = x.d.deliveryRecord(),
        st = x.d.deliveryStatus();
      assert.deepEqual(writes, [], `${how}: no write command`);
      assert.equal(st.blocked?.cause, 'push_destination', how);
      assert.equal(L.remoteSha(x.root, rec.branch), null, `${how}: nothing on the repository read`);
      assert.equal(L.ok(other, 'for-each-ref', 'refs/heads'), '', `${how}: nothing on the other one`);
      assert.equal(L.prs(x.root).length, 0, `${how}: no request`);
      assert.equal(st.pushed, false);
      assert.ok(
        !L.sshCalls(x.root).some((c: string[]) => c[0] === 'git-receive-pack'),
        `${how}: no connection to receive a push`
      );
      assert.equal(notices(x), 1, 'told once');
      await x.d.deliver();
      assert.equal(notices(x), 1, 'and not again for the same stop');
      // The way out: the remote pushes to the one repository the requests are read in.
      if (how === 'another host') L.sh(x.project, 'config', '--unset', `url.${HOST2}.pushInsteadOf`);
      else L.setPushUrls(x, []);
      const now = await x.d.deliver();
      assert.equal(now.blocked, null);
      assert.equal(now.pr, PR(1));
      assert.equal(L.remoteSha(x.root, rec.branch), rec.head);
    } finally {
      x.cleanup();
    }
  }
});

// A (c): where a push goes cannot be read (the remote was removed while a request is open on the branch): push_destination, and no push is
// even tried (0.12.4 tried one, which failed: push_failed).
test('A (c): when where a push goes cannot be read, no push is tried: push_destination', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    await x.d.tick(x.adapter, L.opts);
    L.sh(x.project, 'remote', 'remove', 'origin');
    const before = world(L, x);
    assert.deepEqual(
      await writesDuring(async () => {
        await L.sendReview(x, 'T2', true);
        await x.d.tick(x.adapter, L.opts);
      }),
      [],
      'no push tried'
    );
    const st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'push_destination');
    assert.match(st.blocked.detail[0], /could not read where a push goes/);
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// A (c): a remote that is not a GitHub repository (here the bare repository's own path): the requests cannot be read in a named
// repository, so nothing is written, not even a description that needs no push (0.12.4 pushed and opened through gh's own guess).
test('A (c): a remote that names no GitHub repository: push_destination before any write, a description included', async () => {
  const L = await lab2();
  {
    const x = L.labFixture();
    try {
      L.sh(x.project, 'remote', 'set-url', 'origin', x.bare);
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      assert.deepEqual(await writesDuring(() => settle(L, x, 'T1')), []);
      assert.equal(x.d.deliveryStatus().blocked?.cause, 'push_destination');
      assert.equal(L.prs(x.root).length, 0);
    } finally {
      x.cleanup();
    }
  }
  const x = await opened(L);
  try {
    // A task that changes nothing: no commit, nothing to push, but the description names it: a description is owed.
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.sh(x.project, 'remote', 'set-url', 'origin', x.bare);
    const before = world(L, x);
    assert.deepEqual(
      await writesDuring(async () => {
        await L.sendWork(x, 'T2', {});
        await x.d.tick(x.adapter, L.opts);
        await L.sendReview(x, 'T2', true);
        await x.d.tick(x.adapter, L.opts);
      }),
      [],
      'no edit either'
    );
    assert.equal(x.d.task('T2').state, 'verified_done');
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'push_destination');
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// A (c) (guard: 0.12.4 pushed here too): the same repository under other spellings is the same repository. A push URL in the ssh:// form
// with other case; and a remote named in https whose fetch and push go over ssh (url.*.insteadOf): allowed, pushed and opened, and every
// reading and write names that repository (--repo acme/demo; the lab's gh refuses any other).
test('A (c) (guard): the same repository in another spelling (ssh:// with other case; https read, ssh pushed) is allowed, and gh is told which', async () => {
  const L = await lab2();
  for (const how of ['ssh:// and case', 'https read, ssh pushed'] as const) {
    const x = L.labFixture();
    try {
      if (how === 'ssh:// and case') L.setPushUrls(x, ['ssh://git@github.com/Acme/Demo.git']);
      else {
        L.sh(x.project, 'remote', 'set-url', 'origin', 'https://github.com/acme/demo.git');
        L.sh(x.project, 'config', `url.${'git@github.com:'}.insteadOf`, 'https://github.com/');
      }
      await opened(L, x);
      const rec = x.d.deliveryRecord();
      assert.equal(x.d.deliveryStatus().blocked, null, how);
      assert.equal(L.remoteSha(x.root, rec.branch), rec.head, how);
      const gh = L.ghCalls(x.root).filter((c: string[]) => c[0] === 'pr');
      assert.ok(
        gh.length >= 2 && gh.every((c: string[]) => c[c.indexOf('--repo') + 1] === 'github.com/acme/demo'),
        `${how}: ${JSON.stringify(gh)}`
      );
    } finally {
      x.cleanup();
    }
  }
});

// A3 alone: the identity of a repository, and the destinations judged.
test('A (c): repoOf and destinationProblem: one GitHub repository in any spelling; several, another, or not GitHub is a problem', async () => {
  const G: any = await import('../src/delivery.ts');
  for (const u of [
    'git@github.com:acme/demo.git',
    'ssh://git@github.com/acme/demo',
    'https://github.com/acme/demo',
    'https://github.com/Acme/Demo.git',
    'ssh://git@github.com:22/acme/demo.git'
  ])
    assert.equal(G.repoOf(u), 'acme/demo', u);
  for (const u of [
    '/tmp/origin.git',
    'git@elsewhere.example:acme/demo.git',
    'https://github.example.com/acme/demo',
    'file:///tmp/x.git'
  ])
    assert.equal(G.repoOf(u), null, u);
  const ok = (v: string[]) => G.destinationProblem({ ok: true, value: v }, 'acme/demo');
  assert.equal(ok(['git@github.com:acme/demo.git']), null);
  assert.equal(ok(['https://github.com/ACME/demo']), null);
  assert.match(ok(['git@github.com:other/demo.git']), /another repository/);
  assert.match(ok(['git@github.com:acme/demo.git', 'git@github.com:acme/demo.git']), /2 places/);
  assert.match(ok([]), /nowhere/);
  assert.match(ok(['/tmp/origin.git']), /not a GitHub repository/);
  assert.match(G.destinationProblem({ ok: false, why: ['fatal: No such remote'] }, 'acme/demo'), /could not read/);
  assert.match(
    G.destinationProblem({ ok: true, value: ['git@github.com:acme/demo.git'] }, null),
    /not read in a named GitHub repository/
  );
});

// ================================================================== A4: a proven stop is not replaced by an unproven one
// A (d), the review's R3: stopped pr_base; then at deliver the reading fails and gh cannot act (signed out; or not found). Still pr_base, with
// the time of the failed reading; one notice in all; no push command shown; nothing written.
test('A (d): a pr_base stop stands when a later reading fails and gh cannot act: no gh_unavailable, one notice, no push command, the time noted', async () => {
  const L = await lab2(),
    was = process.env.DIRECTOR_GH;
  for (const how of ['signed out', 'not found'] as const) {
    const x = await opened(L);
    try {
      L.setBase(x.root, 1, 'staging');
      let st = await x.d.deliver();
      assert.equal(st.blocked?.cause, 'pr_base');
      const first = st.blocked.detail;
      assert.equal(notices(x), 1);
      if (how === 'signed out') {
        L.authFail(x.root, true);
        L.refuseViews(x.root, 100, 'exit1');
      } else process.env.DIRECTOR_GH = join(x.root, 'no-such-gh');
      const before = world(L, x);
      assert.deepEqual(
        await writesDuring(async () => {
          st = await x.d.deliver();
        }),
        [],
        `${how}: no write command`
      );
      assert.equal(st.blocked?.cause, 'pr_base', `${how}: the proven stop stands`);
      assert.deepEqual(st.blocked.detail, first, `${how}: its sentence as proven`);
      assert.ok(st.blocked.unreadAt, `${how}: with the time it could not be read again`);
      assert.ok(!st.blocked.detail.join('\n').includes('push -u'), `${how}: no push command for the owner`);
      assert.equal(notices(x), 1, `${how}: one notice in all`);
      assert.equal(world(L, x), before);
      assert.match(lineOf(x), /التسليم متوقف \(pr_base\).*وتعذّرت قراءة gh مجددًا/);
      process.env.DIRECTOR_GH = was;
      L.authFail(x.root, false);
      L.refuseViews(x.root, 0);
      st = await x.d.deliver();
      assert.equal(st.blocked?.cause, 'pr_base');
      assert.equal(st.blocked.unreadAt, undefined, 'read again: the note is gone');
      assert.equal(notices(x), 1);
    } finally {
      process.env.DIRECTOR_GH = was;
      x.cleanup();
    }
  }
});

// A4 for the other failed reading: a stop proven by reading the remote's branch (someone else's commit there, nothing on record), then the
// remote cannot be read at all: the proven stop stands with the time noted; it is not replaced by "could not read", and no second notice.
test("A (d): a stop proven from the remote's branch is not replaced when the remote then cannot be read", async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    await x.d.tick(x.adapter, L.opts);
    const rec = x.d.deliveryRecord();
    L.sh(x.project, 'push', '-q', 'origin', `${rec.start}:refs/heads/${rec.branch}`);
    L.foreignPush(x.root, rec.branch);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    let st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_branch');
    const first = st.blocked.detail;
    assert.match(first[0], /does not contain/);
    assert.equal(notices(x), 1);
    L.remoteDown(x.root, true);
    const before = world(L, x);
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      []
    );
    assert.deepEqual(st.blocked.detail, first, 'the proven sentence stands');
    assert.ok(st.blocked.unreadAt);
    assert.equal(notices(x), 1, 'no second notice');
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// A (e), the review's R4: stopped pr_base; the owner corrects the request's base while a task is running; deliver (a task open: it reads and
// writes nothing) finds the request as approved: the stop is gone now, not when the last task settles. And replaced, with its sentence from
// the reading, when the reading shows another stop (the request closed instead).
test('A (e): with a task running, a reading that shows the request corrected clears the stop now; one that shows another stop replaces it', async () => {
  const L = await lab2();
  for (const how of ['corrected', 'closed instead'] as const) {
    const x = await opened(L);
    try {
      L.setBase(x.root, 1, 'staging');
      assert.equal((await x.d.deliver()).blocked?.cause, 'pr_base');
      x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
      // T2 cannot be sent while the stop stands (the send is held); the owner corrects the request, and deliver reads with T2 open.
      await assert.rejects(L.sendWork(x, 'T2', { 'T2.txt': 'T2' }), /delivery is blocked/);
      assert.equal(x.d.task('T2').reason, 'delivery_blocked');
      if (how === 'corrected') L.setBase(x.root, 1, 'main');
      else {
        L.setBase(x.root, 1, 'main');
        L.closePr(x.root, 1);
      }
      const before = world(L, x);
      let st: any;
      assert.deepEqual(
        await writesDuring(async () => {
          st = await x.d.deliver();
        }),
        [],
        'a task open: nothing written'
      );
      if (how === 'corrected') {
        assert.equal(st.blocked, null, 'the stop is gone');
        assert.equal(x.d.task('T2').state, 'ready', 'the held send is given back');
        assert.ok(x.d.all('event').some((e: any) => e.type === 'delivery_unblocked' && e.by === 'reading'));
        await settle(L, x, 'T2');
        assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'T2 delivered into the same request');
      } else {
        assert.equal(st.blocked?.cause, 'pr_closed', 'replaced by what the reading shows');
        assert.match(st.blocked.detail[0], /was closed/);
        assert.equal(world(L, x), before);
      }
    } finally {
      x.cleanup();
    }
  }
});

// A (e), the other side: a reading with a task open clears only what it proves. A merged request with later work (pr_merged), or someone
// else's commit on the remote's branch with nothing on record (pr_branch): the reading of the open requests alone does not prove either gone
// (it would need the remote's branch, which deliver with a task open does not read), so the stop stands and the held send stays held.
// v0.13.1 (C1, docs/evidence/v0.13.1/test-changes.md): deliver with a task open now reads the remote's branch and where a push goes. Each
// stop here still stands, because its cause is still there (the same cause stays word for word); and someone else's commit on the remote's
// branch is now found while T2 is open, not only at completion.
test("A (e): with a task open, a reading that cannot prove the stop gone leaves it standing (pr_merged; push_destination; pr_branch from the remote's branch)", async () => {
  const L = await lab2();
  {
    // push_destination, its cause still there: the reading with a task open finds it again, and it stands.
    const x = await opened(L);
    try {
      L.otherRepo(x.root, 'other/demo');
      L.setPushUrls(x, ['git@github.com:other/demo.git']);
      await laterTask(L, x);
      assert.equal(x.d.deliveryRecord().blocked?.cause, 'push_destination');
      x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T3', ['T2'])] }));
      await assert.rejects(L.sendWork(x, 'T3', { 'T3.txt': 'T3' }), /delivery is blocked/);
      const before = world(L, x);
      let st: any;
      assert.deepEqual(
        await writesDuring(async () => {
          st = await x.d.deliver();
        }),
        []
      );
      assert.equal(st.blocked?.cause, 'push_destination', 'still stopped');
      assert.equal(x.d.task('T3').reason, 'delivery_blocked');
      assert.equal(notices(x), 1);
      assert.equal(world(L, x), before);
    } finally {
      x.cleanup();
    }
  }
  {
    const x = await opened(L);
    try {
      L.mergePr(x.root, 1);
      await x.d.deliver();
      await laterTask(L, x);
      assert.equal(x.d.deliveryRecord().blocked?.cause, 'pr_merged');
      x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T3', ['T2'])] }));
      await assert.rejects(L.sendWork(x, 'T3', { 'T3.txt': 'T3' }), /delivery is blocked/);
      const before = world(L, x);
      let st: any;
      assert.deepEqual(
        await writesDuring(async () => {
          st = await x.d.deliver();
        }),
        []
      );
      assert.equal(st.blocked?.cause, 'pr_merged', 'still stopped');
      assert.equal(x.d.task('T3').reason, 'delivery_blocked', 'the send still held');
      assert.equal(world(L, x), before);
    } finally {
      x.cleanup();
    }
  }
  const x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1'), L.task('T2', ['T1'])], { mode: 'pr', base: 'main' })));
    const rec0 = (await L.sendWork(x, 'T1', { 'T1.txt': 'T1' }), x.d.deliveryRecord());
    await x.d.tick(x.adapter, L.opts);
    L.sh(x.project, 'push', '-q', 'origin', `${rec0.start}:refs/heads/${rec0.branch}`);
    L.foreignPush(x.root, rec0.branch);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    await x.d.tick(x.adapter, L.opts);
    // T2 is open (reported, not reviewed); the owner's deliver reads: no request listed, so nothing proves the branch the engine's.
    L.plantPr(x.root, 'someone-else', 'main');
    assert.notEqual(x.d.task('T2').state, 'verified_done');
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      []
    );
    assert.equal(
      st.blocked?.cause,
      'pr_branch',
      "v0.13.1: the remote's branch is read while T2 is open: someone else's commit is a stop now"
    );
    // v0.13.1: the stop holds T2's review from now on (0.13.0 found it only at completion); a reading with the cause still there leaves it.
    await assert.rejects(L.sendReview(x, 'T2', true), /delivery is blocked/);
    assert.equal(x.d.task('T2').reason, 'delivery_blocked');
    const before = world(L, x);
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      []
    );
    assert.equal(st.blocked?.cause, 'pr_branch', 'still stopped');
    assert.equal(x.d.task('T2').reason, 'delivery_blocked');
    assert.equal(world(L, x), before);
  } finally {
    x.cleanup();
  }
});

// ================================================================== B1: the description says how each task was verified
test("B1: the description's closing sentence says how each task was in fact verified (a review without checks; checks alone), and only that", async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(
      x.d.setPlan(
        L.spec(
          'to main',
          [
            L.task('T1'),
            L.task('T2', ['T1'], {
              review: 'checks',
              checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
            })
          ],
          { mode: 'pr', base: 'main' }
        )
      )
    );
    await settle(L, x, 'T1');
    await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
    for (let i = 0; i < 3 && x.d.task('T2').state !== 'verified_done'; i++) await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.task('T1').verification.kind, 'review-only');
    assert.equal(x.d.task('T2').verification.kind, 'checks-only');
    const body = L.prs(x.root)[0].body;
    assert.ok(!/each task passed its machine checks and an independent review/.test(body), body);
    assert.match(
      body,
      /T1 passed an independent review, with no machine checks; T2 passed its machine checks alone, without a review\. Merging is the owner's decision\.$/
    );
    const D: any = await import('../src/director.ts'),
      t = (id: string, state: string, kind?: string) => ({ id, state, verification: kind ? { kind } : null });
    assert.match(
      D.closingSentence([t('T1', 'verified_done', 'checks+review'), t('T2', 'verified_done', 'checks+review')]),
      /: each task passed its machine checks and an independent review before the director committed it\./
    );
    assert.match(
      D.closingSentence([t('T1', 'verified_done', 'checks+review'), t('T2', 'accepted'), t('T3', 'abandoned')]),
      /T1 passed its machine checks and an independent review; T2 was accepted by the owner with a reviewer's blocking finding standing.*; T3 was not verified/
    );
  } finally {
    x.cleanup();
  }
});

// ================================================================== B2: a count is a field, never an item of the list
// The review's R7: one protected file literally named "and 9 more". 0.12.4 put the count into the list as that sentence and parsed it back:
// the report said nine more files and brief hid the one file. Now the count is a field of its own: the file is a file.
test('B2: one protected file named "and 9 more" is a file: the report names it and counts no more; brief shows it', async () => {
  const f: any = fixture();
  try {
    writeFileSync(join(f.project, 'and 9 more'), 'x');
    const p: any = plan(1);
    p.protectedPaths = ['and 9 more'];
    f.d.approve(f.d.setPlan(p));
    await f.d.tick(f.adapter, { advance: true });
    writeFileSync(join(f.project, 'and 9 more'), 'changed');
    const a = f.d.all('attempt').find((x: any) => x.state === 'running');
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done', summary: 'done' });
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').reason, 'protected_changed');
    const state = join(f.root, 'state.sqlite');
    f.d.close();
    f.d = { close() {} };
    const line =
      cli(state, 'report')
        .stdout.split('\n')
        .find((l: string) => l.startsWith('T1:')) ?? '';
    assert.match(line, /\(and 9 more\)/, line);
    assert.doesNotMatch(line, /أخرى/, 'no count of other files');
    const brief = JSON.parse(cli(state, 'brief', '--task', 'T1').stdout).task;
    assert.deepEqual(brief.detail, ['and 9 more']);
    assert.equal(brief.detailMore, undefined);
  } finally {
    f.cleanup();
  }
});

// B2, a record written by 0.12.4: its lists hold the sentence; they are read once by the exact rule that wrote them (n+1 items, the last
// the sentence), and nothing else is ever read as a count: a list of 0.12.5 has its count field.
test('B2: a list written by 0.12.4 is read by the rule that wrote it; a list with its count field is never parsed', async () => {
  const D: any = await import('../src/director.ts'),
    names = Array.from({ length: 20 }, (_, i) => `f${i}`);
  assert.deepEqual(
    D.readCut([...names, 'and 10 more'], undefined, 20),
    { names, more: 10 },
    '0.12.4: twenty and the sentence'
  );
  assert.deepEqual(
    D.readCut(['and 9 more'], undefined, 20),
    { names: ['and 9 more'], more: 0 },
    '0.12.4: one file of that name was never a cut'
  );
  assert.deepEqual(
    D.readCut([...names.slice(0, 5), 'and 9 more'], undefined, 20),
    { names: [...names.slice(0, 5), 'and 9 more'], more: 0 },
    'six items of a cut of twenty: all names'
  );
  assert.deepEqual(
    D.readCut([...names, 'and 10 more'], 0, 20),
    { names: [...names, 'and 10 more'], more: 0 },
    'with its count field: never parsed'
  );
  assert.deepEqual(D.readCut(null, 4, 20), { names: [], more: 0 }, 'a count without a list says nothing');
  assert.deepEqual(D.taskDetail({ reason: 'subagents_unknown', detail: ['a', 'b', 'c', 'd', 'e', 'and 3 more'] }), {
    names: ['a', 'b', 'c', 'd', 'e'],
    more: 3
  });
  // Through the record: a task as 0.12.4 left it, then saved for something else by 0.12.5, keeps being read right.
  const f: any = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const t = f.d.task('T1');
    f.d.tx(() =>
      f.d.saveTask({
        ...t,
        state: 'awaiting_owner',
        reason: 'protected_changed',
        quiescent: true,
        detail: [...names, 'and 10 more']
      })
    );
    assert.deepEqual([f.d.brief('T1').task.detail.length, f.d.brief('T1').task.detailMore], [20, 10]);
    f.d.tx(() => f.d.saveTask({ ...f.d.task('T1'), retryAt: null }));
    assert.deepEqual(
      [f.d.brief('T1').task.detail.length, f.d.brief('T1').task.detailMore],
      [20, 10],
      'kept across a save'
    );
  } finally {
    f.cleanup();
  }
});

// ================================================================== B3: resolve points to a command that shows what it names
/** A scripted T3 behind the real connector (as in tests/review-0.6.5.test.ts): the coordinator `worker`, its sub-agent sessions. */
function t3(d: Director) {
  const base = (id: string, model: string): any => ({
    threadId: id,
    projectId: 'p',
    title: id,
    link: `t3-thread://v2/env/${id}`,
    model,
    status: 'completed',
    activeRunId: null,
    latestRunId: null,
    runCount: 0,
    itemCount: 0,
    pendingRequestCount: 0,
    blockedOnThreadWait: false,
    pendingBackgroundTasks: [],
    worktreePath: null,
    archived: false
  });
  const b = d.binding(),
    w = {
      threads: { worker: base('worker', 'approved-model'), review: base('review', 'approved-review') } as Record<
        string,
        any
      >,
      messages: { worker: [], review: [] } as Record<string, any[]>,
      down: null as RegExp | null
    };
  const call = async (args: string[], input?: string) => {
    if (w.down?.test(args.join(' '))) throw new Error('T3 CLI exit 1: connection reset');
    if (args[1] === 'list') {
      if (args[3] === b.root)
        return [
          { threadId: 'worker', projectId: 'p' },
          { threadId: 'review', projectId: 'p' }
        ];
      throw new Error('No T3 Code project matches');
    }
    if (args[1] === 'send') {
      const id = args[2],
        t = w.threads[id];
      t.runCount++;
      const runId = `run:thread:${id}:ordinal:${t.runCount}`;
      (w.messages[id] ??= []).push({ role: 'user', runId, text: input });
      Object.assign(t, { latestRunId: runId, activeRunId: runId, status: 'running', itemCount: t.itemCount + 1 });
      return { threadId: id, runId };
    }
    if (args[1] === 'show') {
      const id = args[2],
        n = Number(args[args.indexOf('--messages') + 1]),
        t = w.threads[id];
      if (!t) throw new Error('T3 CLI exit 1: thread not found');
      return { thread: { ...t }, messages: n ? (w.messages[id] ?? []).slice(-n) : [], error: null };
    }
    throw new Error('unknown command');
  };
  const say = (text: string) => {
    w.messages.worker.push({ role: 'assistant', runId: w.threads.worker.latestRunId, text });
    w.threads.worker.itemCount++;
  };
  return {
    w,
    adapter: new CliAdapter(d, { call }),
    delegate(id: string) {
      w.threads[id] = {
        ...base(id, 'claude-sonnet-5-5'),
        parentThreadId: 'worker',
        relationshipToParent: 'subagent',
        title: `helper ${id}`,
        itemCount: 10
      };
      say(`Delegated.\nDELEGATED-THREAD: ${id}`);
    },
    report(fields: any) {
      const c = promptContract(w.messages.worker.filter(m => m.role === 'user').at(-1).text);
      say(
        'Done.\n' +
          JSON.stringify({
            taskId: c.taskId,
            attemptId: c.attemptId,
            status: 'reported_done',
            summary: 'did it',
            ...fields
          })
      );
    },
    end() {
      Object.assign(w.threads.worker, { status: 'completed', activeRunId: null });
    }
  };
}
// The review's R6: four sub-agent sessions could not be read; resolve names two and says two more, pointing to a command; that command prints
// all four. 0.12.4 pointed to brief, which showed none of them.
test('B3: resolve names two unread sessions and points to the command that prints all four', async () => {
  const D: any = await import('../src/director.ts'),
    f: any = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    f.d.setTeam({ subagents: { text: 'four helpers' } }, 'أربعة');
    const s = t3(f.d);
    await f.d.dispatch('T1', null, s.adapter);
    const a = f.d.all('attempt').at(-1);
    for (const k of ['A', 'B', 'C', 'D']) s.delegate(k);
    s.report({ subagents: ['A', 'B', 'C', 'D'] });
    s.end();
    s.w.down = /^thread show [ABCD] /;
    const r = await f.d.resolveAttempt(a.id, 'finished', 'I looked in T3: all four are done', s.adapter);
    assert.equal(r.resolution.basis, 'owner');
    // The command resolve names (brief --task T1, in 0.12.4 and now) prints all four.
    const state = join(f.root, 'state.sqlite');
    f.d.close();
    f.d = { close() {} };
    const out = JSON.parse(cli(state, 'brief', '--task', 'T1').stdout),
      unread = (out.resolutions ?? []).flatMap((x: any) => x.unreadSubagents ?? []);
    for (const k of ['A', 'B', 'C', 'D'])
      assert.ok(
        unread.some(
          (u: string) => u.includes(` ${k} `) || u.startsWith(`${k} `) || u.includes(`${k} could not be read`)
        ),
        `${k} in ${JSON.stringify(out.resolutions)}`
      );
    assert.equal(unread.length, 4);
    const said = D.unreadSaid(r.resolution, 'T1');
    assert.match(said, /and 2 more \(all of them: \.\/director brief --task T1/, said);
  } finally {
    f.cleanup();
  }
});

// ================================================================== B4: the commands given are pasteable as they stand
// The review's R8: a project path with a space, a branch named feature/issue#17. The printed push command goes through a shell's own word
// splitting into the right words, and, run as printed, pushes the branch; the printed link parses to the branch name.
test('B4: without gh, the printed push command survives a shell (a path with spaces, a branch with #) and the link encodes the branch', async () => {
  const L = await lab2(),
    was = process.env.DIRECTOR_GH,
    x = L.labFixture(join(realpathSync(tmpdir()), `pd lab ${process.pid} ${Date.now()}`)),
    branch = 'feature/issue#17';
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main', branch })));
    process.env.DIRECTOR_GH = join(x.root, 'no-such-gh');
    await settle(L, x, 'T1');
    const st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'gh_unavailable');
    const push = st.blocked.detail.find((l: string) => l.startsWith('push: '))!.slice('push: '.length),
      link = st.blocked.detail
        .find((l: string) => l.startsWith('open the pull request: '))!
        .slice('open the pull request: '.length);
    const words = spawnSync('sh', ['-c', `for w in ${push.replace(/^git /, '')}; do printf '%s\\n' "$w"; done`], {
      encoding: 'utf8'
    })
      .stdout.split('\n')
      .filter(Boolean);
    assert.deepEqual(
      words,
      ['-C', x.project, 'push', '-u', 'origin', `refs/heads/${branch}:refs/heads/${branch}`],
      push
    );
    const run = spawnSync('sh', ['-c', push], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(L.remoteSha(x.root, branch), x.d.deliveryRecord().head, 'run as printed, it pushes');
    const u = new URL(link);
    assert.equal(u.hash, '');
    assert.equal(decodeURIComponent(u.pathname.split('...')[1]), branch, link);
    assert.equal(u.searchParams.get('expand'), '1');
  } finally {
    process.env.DIRECTOR_GH = was;
    x.cleanup();
  }
});

// ================================================================== B5: a new record is created exclusively
// The review's R9: a record file that another process created meanwhile is never taken, nor removed, by this one.
test('B5: a record file made by another process meanwhile is not taken and not removed, also when an upgrade refuses this one', async () => {
  const O: any = await import('../src/director.ts'),
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0125-new-'))),
    home = join(dir, 'instance'),
    state = join(home, 'state.sqlite');
  const binding = (p: string) => ({
    environmentId: 'env',
    projectId: p,
    root: join(dir, 'p'),
    manager: { threadId: 'm', projectId: 'pm', workspace: join(dir, 'm') },
    sessions: []
  });
  const was = O.Director.prototype.upgradeCheck;
  try {
    mkdirSync(home);
    mkdirSync(join(dir, 'p'));
    mkdirSync(join(dir, 'm'));
    const other = new Director(state);
    other.bind(binding('theirs'));
    other.close();
    assert.throws(() => O.createRecord(state, binding('mine'), home, false), /already has a project|already bound/);
    // 0.12.4 opened the file that was there and, refused for an upgrade at its binding, removed it by name.
    O.Director.prototype.upgradeCheck = function () {
      throw new O.Upgraded('marked');
    };
    assert.throws(() => O.createRecord(state, binding('mine'), home, false), /marked/);
    // The mark appears after this call's first check, before its binding: the file there is still not this call's to open or remove.
    let n = 0;
    O.Director.prototype.upgradeCheck = function () {
      if (++n > 1) throw new O.Upgraded('marked later');
    };
    assert.throws(() => O.createRecord(state, binding('mine'), home, false), /already has a project/);
    O.Director.prototype.upgradeCheck = was;
    assert.ok(existsSync(state), 'their record is there');
    const d = new Director(state, { readOnly: true });
    assert.equal(d.binding().projectId, 'theirs');
    d.close();
  } finally {
    O.Director.prototype.upgradeCheck = was;
    rmSync(dir, { recursive: true, force: true });
  }
});

// B5: two adopt at once (two processes, the same instant): one creates, the other is told a record exists; neither removes the other's.
test('B5: two processes creating the same record at once: one creates it, the other is told a record exists, and the record is whole', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0125-two-'))),
    state = join(dir, 'instance', 'state.sqlite'),
    at = Date.now() + 1500;
  try {
    mkdirSync(join(dir, 'p'));
    mkdirSync(join(dir, 'm'));
    const child = (p: string) =>
      new Promise<{ code: number | null; err: string }>(res => {
        const src = `const O=await import(${JSON.stringify(join(ROOT, 'src', 'director.ts'))});while(Date.now()<${at});try{O.createRecord(${JSON.stringify(state)},{environmentId:'env',projectId:${JSON.stringify(p)},root:${JSON.stringify(join(dir, 'p'))},manager:{threadId:'m',projectId:'pm',workspace:${JSON.stringify(join(dir, 'm'))}},sessions:[]},${JSON.stringify(join(dir, 'instance'))},false);console.log('made')}catch(e){console.error(e.message);process.exit(1)}`;
        const c = spawn(
          process.execPath,
          ['--experimental-strip-types', '--no-warnings', '--input-type=module', '-e', src],
          { stdio: ['ignore', 'pipe', 'pipe'] }
        );
        let err = '';
        c.stderr.on('data', b => {
          err += b;
        });
        c.on('close', code => res({ code, err }));
      });
    const [a, b] = await Promise.all([child('one'), child('two')]);
    assert.deepEqual([a.code, b.code].sort(), [0, 1], JSON.stringify([a, b]));
    const lost = a.code ? a : b;
    assert.match(lost.err, /already has a project|already bound/);
    const d = new Director(state, { readOnly: true });
    assert.ok(['one', 'two'].includes(d.binding().projectId), 'one whole record');
    d.close();
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// B5 (guard): adopt after a clean earlier failure that left no file, and init, still create their record.
test('B5 (guard): after a refusal that left no file, the record is created; init creates one too', async () => {
  const O: any = await import('../src/director.ts'),
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0125-again-'))),
    home = join(dir, 'instance'),
    state = join(home, 'state.sqlite');
  const binding = {
      environmentId: 'env',
      projectId: 'p',
      root: join(dir, 'p'),
      manager: { threadId: 'm', projectId: 'pm', workspace: join(dir, 'm') },
      sessions: []
    },
    was = O.Director.prototype.upgradeCheck;
  try {
    mkdirSync(join(dir, 'p'));
    mkdirSync(join(dir, 'm'));
    mkdirSync(home);
    let n = 0;
    O.Director.prototype.upgradeCheck = function () {
      if (++n > 1) throw new O.Upgraded('marked after the file was begun');
    };
    assert.throws(() => O.createRecord(state, binding, home, true), /marked after/);
    O.Director.prototype.upgradeCheck = was;
    assert.ok(!existsSync(state) && !existsSync(home), 'nothing left');
    mkdirSync(home);
    O.createRecord(state, binding, home, true);
    const d = new Director(state, { readOnly: true });
    assert.equal(d.binding().projectId, 'p');
    d.close();
    const s2 = join(dir, 'init', 'state.sqlite'),
      bf = join(dir, 'binding.json');
    writeFileSync(bf, JSON.stringify({ ...binding, sessions: [] }));
    const r = cli(s2, 'init', '--binding', bf, '--offline');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /"bound":"p"/);
    const again = cli(s2, 'init', '--binding', bf, '--offline');
    assert.notEqual(again.status, 0);
    assert.match(again.stderr, /already has a project/);
  } finally {
    O.Director.prototype.upgradeCheck = was;
    rmSync(dir, { recursive: true, force: true });
  }
});

// ================================================================== second verification by the lead
// A stop's lines are kept whole. With a project path and a branch name of ordinary length, the sentence of a moved-back branch is past 400
// characters and its command near it: the build cut each line at 400, so the sentence lost its end ("then ./director deliver, which reads
// again") and a longer path would have cut the command in the middle (a cut command is still a command: it names a shorter branch). Here the
// project sits in a long folder with spaces and the branch name is long: every line is stored as the engine wrote it, the report's task line
// and status carry the command whole, and the command, run as printed, puts the branch back.
test("A (lead): a stop's sentence and command are stored whole with a long project path and a long branch name; the command runs as printed", async () => {
  const L = await lab2(),
    G: any = await import('../src/delivery.ts'),
    D: any = await import('../src/director.ts');
  const root = join(
      realpathSync(tmpdir()),
      `pd lab ${process.pid} ${Date.now()} ${'a long folder name with spaces '.repeat(4)}`.trim()
    ),
    branch = `director/${'export-the-weekly-digest-of-keyword-news-to-csv-'.repeat(2)}9f3a1c2b`;
  const x = L.labFixture(root);
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main', branch })));
    await settle(L, x, 'T1');
    await laterTask(L, x);
    const rec = x.d.deliveryRecord(),
      T1 = rec.tasks.T1.commit,
      T2 = rec.head;
    assert.equal(rec.branch, branch);
    assert.equal(L.remoteSha(x.root, branch), T2);
    L.forceBranch(x.root, branch, T1);
    const st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_branch');
    const want = G.prMovedBackProblem(branch, 'origin', T1, T2, PR(1), x.project);
    assert.ok(
      want[0].length > 400 && want[1].length > 400,
      `the case is past the old cut: ${want.map((l: string) => l.length)}`
    );
    assert.deepEqual(st.blocked.detail, want, 'every line as the engine wrote it');
    assert.match(st.blocked.detail[0], /then \.\/director deliver, which reads again$/);
    // The report shows the sentence whole and the command on a line of its own, whole (with every task settled, no task line carries it).
    const rep = reportOf(x).split('\n'),
      at = rep.findIndex(l => l.startsWith('   ← التسليم متوقف (pr_branch): '));
    assert.ok(at > 0 && rep[at].includes(want[0]) && rep[at].endsWith(' ← بعد الإصلاح: ./director deliver'), rep[at]);
    assert.equal(rep[at + 1], `      ${want[1]}`);
    const run = spawnSync('sh', ['-c', want[1].slice('put the branch back: '.length)], { encoding: 'utf8' });
    assert.equal(run.status, 0, run.stderr);
    assert.equal(L.remoteSha(x.root, branch), T2);
    assert.equal((await x.d.deliver()).blocked, null);
    // A line no real path reaches is cut and says so.
    const long = D.stopLine('x'.repeat(D.STOP_LINE_MAX + 50));
    assert.ok(
      long.startsWith('x'.repeat(D.STOP_LINE_MAX)) &&
        /do not paste this line\]$/.test(long) &&
        long.length < D.STOP_LINE_MAX + 100
    );
    assert.equal(D.stopLine('y'.repeat(D.STOP_LINE_MAX)), 'y'.repeat(D.STOP_LINE_MAX));
  } finally {
    x.cleanup();
  }
});

// The lab cannot reach a real host. Its remote is spelled like a real one and the tests run on the owner's machine at install, so: an https
// remote is refused by Git itself before any connection, and an ssh remote is answered by the lab's script (it logs the connection and finds
// no such repository), never by the real ssh. Proved here by Git's own trace of what it ran.
test("lab (lead): Git in the lab refuses https before any connection, and ssh is the lab's script, not the real ssh", async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    const trace = join(x.root, 'trace'),
      env = { ...process.env, GIT_TRACE: trace };
    const https = spawnSync('git', ['ls-remote', 'https://github.com/acme/demo.git'], {
      cwd: x.project,
      encoding: 'utf8',
      env
    });
    assert.notEqual(https.status, 0);
    assert.match(https.stderr, /transport 'https' not allowed/);
    assert.doesNotMatch(readFileSync(trace, 'utf8'), /remote-https|remote-http/, 'no helper was started');
    const ssh = spawnSync('git', ['ls-remote', 'git@github.com:acme/no-such-repository.git'], {
      cwd: x.project,
      encoding: 'utf8',
      env
    });
    assert.notEqual(ssh.status, 0);
    assert.match(ssh.stderr, /Repository not found/);
    assert.match(
      readFileSync(join(x.root, 'gh', 'ssh-log'), 'utf8'),
      /git-upload-pack github\.com acme\/no-such-repository/,
      "the lab's script answered"
    );
    const ran = readFileSync(trace, 'utf8')
      .split('\n')
      .filter(l => /run_command:.* git@github\.com /.test(l));
    assert.ok(ran.length && ran.every(l => l.includes(L.sshScript)), ran.join('\n'));
  } finally {
    x.cleanup();
  }
});

// A binding refused for any reason other than an upgrade (here: the project folder is gone by the time the record binds) left the empty
// file this call had just created, and the next adopt read it as "this manager already has a project". The file this call created holds
// nothing: it is removed (with the folder, when this call's command made it), and the same call with a good binding then creates the record.
test('B5 (lead): a binding refused for another reason than an upgrade leaves no empty record file; the next creation succeeds', async () => {
  const O: any = await import('../src/director.ts'),
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0125-lead-'))),
    home = join(dir, 'instance'),
    state = join(home, 'state.sqlite');
  const binding = (root: string) => ({
    environmentId: 'env',
    projectId: 'p',
    root,
    manager: { threadId: 'm', projectId: 'pm', workspace: join(dir, 'm') },
    sessions: []
  });
  try {
    mkdirSync(join(dir, 'p'));
    mkdirSync(join(dir, 'm'));
    mkdirSync(home);
    assert.throws(() => O.createRecord(state, binding(join(dir, 'gone')), home, true), /ENOENT/);
    assert.ok(
      !existsSync(state) && !existsSync(state + '-wal') && !existsSync(state + '-shm'),
      'no empty record file is left'
    );
    assert.ok(!existsSync(home), 'nor the folder this command made');
    mkdirSync(home);
    O.createRecord(state, binding(join(dir, 'p')), home, true);
    const d = new Director(state, { readOnly: true });
    assert.equal(d.binding().projectId, 'p');
    d.close();
    // A record that is there is still not this call's to remove, whatever refuses.
    assert.throws(() => O.createRecord(state, binding(join(dir, 'gone')), home, false), /already has a project/);
    assert.ok(existsSync(state));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// ---- Second verification by the lead: five of fourteen mutants of mine survived the build's tests; each of these tests kills one.
// The sibling rule for A3: the destination decides on every path that can push, not only before a first push and before a push to the
// recorded request. (1) The recorded request was merged and a later task was verified: the push that follows a merge. (2) The recorded
// request was closed and another open request of the same branch is taken instead. With the remote made to push to another repository,
// both stop push_destination with no write command, nothing in the other repository, the branch and the requests as they were; put right,
// each goes on as 0.12.4 decided (after a merge: pushed, then pr_merged, no second request; taken instead: pushed and written to).
test('A (c) (lead): the push after a merge, and the push to a request taken instead of a closed one, are stopped too when the remote pushes elsewhere', async () => {
  const L = await lab2();
  for (const how of ['after a merge', 'taken instead'] as const) {
    const x = await opened(L);
    try {
      const T1 = x.d.deliveryRecord().head,
        branch = x.d.deliveryRecord().branch,
        other = L.otherRepo(x.root, 'other/demo');
      if (how === 'after a merge') L.mergePr(x.root, 1);
      else {
        L.closePr(x.root, 1);
        assert.equal(L.plantPr(x.root, branch, 'main'), 2);
      }
      L.setPushUrls(x, ['git@github.com:other/demo.git']);
      const before = world(L, x),
        writes = await writesDuring(() => laterTask(L, x)),
        st = x.d.deliveryStatus(),
        T2 = x.d.deliveryRecord().head;
      assert.deepEqual(writes, [], `${how}: no write command`);
      assert.equal(st.blocked?.cause, 'push_destination', how);
      assert.notEqual(T2, T1);
      assert.equal(world(L, x), before, `${how}: the branch and the requests are as they were`);
      assert.equal(L.ok(other, 'for-each-ref', 'refs/heads'), '', `${how}: nothing in the other repository`);
      assert.ok(
        !L.sshCalls(x.root).some((c: string[]) => c[0] === 'git-receive-pack' && c[2] !== 'acme/demo'),
        `${how}: no connection to push elsewhere`
      );
      L.setPushUrls(x, []);
      const now = await x.d.deliver();
      assert.equal(L.remoteSha(x.root, branch), T2, `${how}: put right, the later work is pushed`);
      if (how === 'after a merge') {
        assert.equal(now.blocked?.cause, 'pr_merged');
        assert.equal(L.prs(x.root).length, 1, 'no second request');
      } else {
        assert.equal(now.blocked, null);
        assert.equal(now.pr, PR(2));
        assert.equal(L.prs(x.root)[1].body, x.d.prBody());
      }
    } finally {
      x.cleanup();
    }
  }
});

// Departure 3 of the design, pinned: a branch that is absent on the remote after the engine pushed it, with no request on record (GitHub
// refused to open one), is pushed again and the request opened. The push is decided by what was read (absent), not by the record of the
// last push: with the record deciding, a request would be opened for a branch that is not there.
test('A1 (lead): pushed, the request refused, then the branch gone from the remote: read absent, it is pushed again and the request opened', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    L.refuseCreates(x.root, 1);
    await settle(L, x, 'T1');
    const rec = x.d.deliveryRecord();
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_failed');
    assert.equal(L.remoteSha(x.root, rec.branch), rec.head, 'pushed');
    assert.equal(rec.push.head, rec.head);
    assert.equal(L.prs(x.root).length, 0);
    L.sh(join(x.root, 'origin.git'), 'update-ref', '-d', `refs/heads/${rec.branch}`);
    assert.equal(L.remoteSha(x.root, rec.branch), null);
    let st: any;
    const writes = await writesDuring(async () => {
      st = await x.d.deliver();
    });
    assert.deepEqual(
      writes.map(w => w.split(' ').slice(0, 2).join(' ')),
      ['git push', 'gh pr'],
      `a push, then the request: ${writes}`
    );
    assert.match(writes[1], /^gh pr create/);
    assert.equal(L.remoteSha(x.root, rec.branch), rec.head, "the branch is there again, at the engine's head");
    assert.equal(st.blocked, null);
    assert.equal(st.pr, PR(1));
    assert.equal(st.pushed, true);
  } finally {
    x.cleanup();
  }
});

// A2: the branch's head is read from this repository's branch only. A fork's request of the same branch name (isCrossRepository) stops the
// delivery as before (pr_branch); its head, even when it is the engine's own commit, is not the head of the branch here: `pushed` stays
// false and no reading of the branch is put on record. (With the fork's head taken, the report would say "pushed" of a branch never pushed.)
test("A2 (lead): a fork's request of the same branch name at the engine's commit is not a reading of the branch: pushed stays false", async () => {
  const L = await lab2(),
    x = L.labFixture(),
    branch = 'feature/same-name';
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main', branch })));
    assert.equal(L.plantPr(x.root, branch, 'main'), 1);
    L.forkPr(x.root, 1, 'f'.repeat(40));
    assert.deepEqual(await writesDuring(() => settle(L, x, 'T1')), [], 'no write command');
    const rec = x.d.deliveryRecord();
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_branch');
    assert.equal(L.remoteSha(x.root, branch), null);
    L.forkPr(x.root, 1, rec.head);
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      []
    );
    assert.equal(st.blocked?.cause, 'pr_branch', "still someone else's request");
    assert.equal(st.pushed, false, "the fork's head is not this branch's");
    assert.notEqual(st.remoteHead, rec.head);
    assert.notEqual(
      x.d.deliveryRecord().seen?.head,
      rec.head,
      "no reading of the branch at the engine's head on record"
    );
    assert.equal(L.remoteSha(x.root, branch), null);
  } finally {
    x.cleanup();
  }
});

// A4: gh_unavailable is among the stops a good reading clears with a task open. gh stopped working (not logged in) and a reading failed:
// gh_unavailable. A later task is approved and held; gh works again; deliver, with the task open, reads the plan's request as approved:
// the stop is cleared now and the held send given back, nothing written.
test('A (e) (lead): gh_unavailable is cleared by a good reading with a task open, and the held send is given back', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.authFail(x.root, true);
    L.refuseViews(x.root, 1);
    assert.equal((await x.d.deliver()).blocked?.cause, 'gh_unavailable');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    await assert.rejects(L.sendWork(x, 'T2', { 'T2.txt': 'T2' }), /delivery is blocked/);
    assert.equal(x.d.task('T2').reason, 'delivery_blocked');
    L.authFail(x.root, false);
    const before = world(L, x);
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      [],
      'a task open: nothing written'
    );
    assert.equal(st.blocked, null, 'the stop is gone');
    assert.equal(x.d.task('T2').state, 'ready', 'the held send is given back');
    assert.equal(world(L, x), before);
    await settle(L, x, 'T2');
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'T2 delivered into the same request');
    assert.equal(L.remoteSha(x.root, x.d.deliveryRecord().branch), x.d.deliveryRecord().head);
  } finally {
    x.cleanup();
  }
});

// A2, a record written by 0.12.4: it has the last push and no reading (`seen`). Until the first reading under 0.12.5, "pushed" is said from
// that push, with its time, and nothing is owed for it: a relay step asks gh nothing and pushes nothing.
test('A2 (lead): a delivery record of 0.12.4 (no reading on it) says pushed from its last push, owes nothing, and a relay step asks nothing', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    x.d.tx(() => {
      const { seen: _, ...old } = x.d.deliveryRecord();
      x.d.putDelivery(old);
    });
    const rec = x.d.deliveryRecord();
    assert.equal(rec.seen, undefined);
    assert.equal(rec.push.head, rec.head);
    const st = x.d.deliveryStatus();
    assert.equal(st.pushed, true);
    assert.equal(st.remoteHead, rec.head);
    assert.equal(st.pushedReadAt, rec.push.at);
    assert.ok(!st.owed?.push, JSON.stringify(st.owed));
    const n = L.ghCalls(x.root).length;
    assert.deepEqual(await writesDuring(() => x.d.tick(x.adapter, L.opts)), []);
    assert.equal(L.ghCalls(x.root).length, n, 'nothing owed: gh is not asked');
  } finally {
    x.cleanup();
  }
});
