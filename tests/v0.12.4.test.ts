// v0.12.4 (docs/PLAN-0.12.4.md, A to E; docs/DESIGN-0.12.4.md): A one rule for the pull request, prove it or stop (no push, no create and no
// edit without a proof read in the same step); B an upgrade is checked where a write or an outside effect begins; C a note is `reviewed` for
// the content a reviewer saw; D a count is the count. Every delivery test compares the outside world before and after: the remote branch's
// SHA in the lab's bare repository and each pull request's body, base and state. Each test failed on an untouched 0.12.3 for the reason the
// plan gives (docs/evidence/v0.12.4/01-red-*.log), except those named as guards of what stays.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  existsSync,
  cpSync,
  renameSync,
  chmodSync,
  readdirSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Director } from '../src/director.ts';
import { lab } from './cli-lab.ts';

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
const ghOf = (L: any, x: any, verb: string) =>
  L.ghCalls(x.root).filter((c: string[]) => c[0] === 'pr' && c[1] === verb);
const PR = (n: number) => `https://github.com/acme/demo/pull/${n}`;
/** A pull-request plan of one task, verified, pushed, and its request #1 opened by the director (to main). */
async function opened(L: any) {
  const x = L.labFixture();
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
  await settle(L, x, 'T1');
  const rec = x.d.deliveryRecord();
  assert.equal(rec.pr.url, PR(1));
  assert.equal(L.prs(x.root)[0].base, 'main');
  assert.equal(L.prs(x.root)[0].body, x.d.prBody());
  assert.equal(L.remoteSha(x.root, rec.branch), rec.head);
  return x;
}
async function laterTask(L: any, x: any, id = 'T2') {
  x.d.approve(x.d.prepareAmendment({ tasks: [L.task(id, ['T1'])] }));
  await settle(L, x, id);
  assert.equal(x.d.task(id).state, 'verified_done');
}
/** The outside world: the remote branch's SHA and every request's number, head, base, state and body. */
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
const events = (x: any, type: string) => x.d.all('event').filter((e: any) => e.type === type);
/**
 * The lead's addendum: in a step with a failed or unclear reading the decisive evidence is the command log. Every write command the engine
 * ran during `fn` (git push, gh pr create, gh pr edit), from the module's own trace of every command it runs.
 */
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

// ------------------------------------------------------------------ A: no outside write without a proof read in the same step
// A (a), the review's R1: a request from the branch to staging is open; the reading fails in each of the three ways (exit 1 with an error
// text, as a real gh gives for "no pull requests found"; a server error; an answer that is not JSON). Nothing is pushed into its branch, nothing
// is created, the failed reading is counted and tried again; once gh answers, the request to staging is found: pr_base, still nothing pushed.
test('A (a): a failed reading is never "none": with a request to staging open, nothing is pushed or created, the try is counted and repeated', async () => {
  const L = await lab2(),
    D: any = await import('../src/director.ts');
  // (lead, second verification) `object` and `entries`: gh exits 0 with JSON that is not a list of requests. Not "none" either.
  for (const how of ['exit1', '503', 'junk', 'object', 'entries'] as const) {
    const x = L.labFixture();
    try {
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
      await x.d.tick(x.adapter, L.opts);
      const rec = x.d.deliveryRecord();
      L.sh(x.project, 'push', '-q', 'origin', `${rec.start}:refs/heads/${rec.branch}`);
      L.plantPr(x.root, rec.branch, 'staging');
      L.refuseViews(x.root, 100, how);
      const before = world(L, x);
      assert.deepEqual(
        await writesDuring(async () => {
          await L.sendReview(x, 'T1', true);
          await x.d.tick(x.adapter, L.opts);
        }),
        [],
        `${how}: no write command in that step`
      );
      assert.equal(
        world(L, x),
        before,
        `${how}: nothing pushed into the request to staging, nothing created or written`
      );
      assert.equal(
        ghOf(L, x, 'create').length + ghOf(L, x, 'edit').length,
        0,
        `${how}: no gh pr create, no gh pr edit`
      );
      let st = x.d.deliveryStatus();
      assert.equal(st.blocked, null, `${how}: not a block`);
      assert.equal(st.owed?.tries, 1, `${how}: counted`);
      assert.equal(st.owed.unread, true);
      assert.equal(events(x, 'delivery_pr_not_read').length, 1);
      assert.equal(x.d.bodyRetryPending(), true, `${how}: the relay stays`);
      const t = Date.now() + D.BODY_RETRY_MS + 1000;
      x.d.now = () => t;
      assert.deepEqual(await writesDuring(() => x.d.tick(x.adapter, L.opts)), []);
      st = x.d.deliveryStatus();
      assert.equal(st.owed.tries, 2, `${how}: tried again by a relay step`);
      assert.equal(world(L, x), before);
      L.refuseViews(x.root, 0);
      assert.deepEqual(
        await writesDuring(async () => {
          st = await x.d.deliver();
        }),
        [],
        `${how}: none either once read`
      );
      assert.equal(st.blocked?.cause, 'pr_base', `${how}: read at last, the request to staging is found`);
      assert.ok(st.blocked.detail[0].includes(PR(1)) && st.blocked.detail[0].includes('staging'));
      assert.equal(world(L, x), before, `${how}: and still nothing pushed`);
    } finally {
      x.cleanup();
    }
  }
});

// A (b), what stays (a guard; it passes on 0.12.3): the reading succeeds and is empty: pushed and opened as before, with one reading first.
test("A (b) (guard): an empty list, nothing on record: the branch is pushed and one request opened to the plan's base", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    assert.equal(L.prs(x.root).length, 1);
    assert.equal(L.prs(x.root)[0].state, 'OPEN');
    assert.equal(x.d.deliveryStatus().blocked, null);
  } finally {
    x.cleanup();
  }
});

// A (c), the review's R2: recorded to main, retargeted to staging and merged there before the next reading. Not delivered: pr_base, naming
// staging; nothing written; the report says into which branch it was merged and that the director does not count it as delivered.
test('A (c): a request retargeted and merged into staging is not "merged" for a plan to main: pr_base, the report names staging', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    L.mergePr(x.root, 1);
    const before = world(L, x);
    const st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_base');
    assert.match(st.blocked.detail[0], /merged into staging, not into main/);
    assert.equal(st.prMergedInto, 'staging');
    assert.equal(st.prDelivered, false);
    assert.equal(world(L, x), before, 'nothing written');
    const line = lineOf(x);
    assert.match(line, /مدموج في staging/);
    assert.match(line, /لا يعدّه المدير مُسلَّمًا/);
  } finally {
    x.cleanup();
  }
});

// A (addendum) (lead, second verification): the remote is read before EVERY push that no open request proves, not only the first one.
// After a merge, verified work that came later may be pushed only when the branch on the remote is absent or at a commit the engine's
// branch contains. Someone else's commit there, or a remote that cannot be read: pr_branch, and no push is even tried.
test("A (addendum) (lead): later work after a merge is not pushed over someone else's commit on the branch, nor when the remote cannot be read", async () => {
  const L = await lab2();
  for (const how of ['foreign', 'unreadable'] as const) {
    const x = await opened(L);
    try {
      L.mergePr(x.root, 1);
      assert.equal((await x.d.deliver()).prDelivered, true);
      x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
      await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
      await x.d.tick(x.adapter, L.opts);
      const rec = x.d.deliveryRecord();
      if (how === 'foreign') L.foreignPush(x.root, rec.branch);
      // v0.12.5: the remote is made unreadable by the lab's ssh refusing the connection. 0.12.4 did it with a push URL that differs from the
      // URL, which is now a stop of its own (push_destination) (docs/evidence/v0.12.5/test-changes.md).
      else L.remoteDown(x.root, true);
      const before = world(L, x);
      assert.deepEqual(
        await writesDuring(async () => {
          await L.sendReview(x, 'T2', true);
          await x.d.tick(x.adapter, L.opts);
        }),
        [],
        `${how}: no push tried`
      );
      assert.equal(x.d.task('T2').state, 'verified_done');
      assert.equal(world(L, x), before, 'the remote and the requests are as they were');
      assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_branch', how);
    } finally {
      x.cleanup();
    }
  }
});

// A (lead, second verification): a request that would take a closed one's place is proven like any other: to the plan's base AND with a
// head the engine's branch contains. One opened to the right base over someone else's commit on the branch is not adopted, and nothing is
// written to it or pushed.
test('A (lead): a replacement for a closed request is not adopted when the branch holds a commit the engine did not make', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    const rec = x.d.deliveryRecord();
    L.closePr(x.root, 1);
    L.foreignPush(x.root, rec.branch);
    L.plantPr(x.root, rec.branch, 'main');
    const before = world(L, x);
    let st: any;
    assert.deepEqual(
      await writesDuring(async () => {
        st = await x.d.deliver();
      }),
      [],
      'no write command'
    );
    assert.equal(st.blocked?.cause, 'pr_branch');
    assert.equal(
      x.d.deliveryRecord().pr.url,
      PR(1),
      'the request on record is still the closed one: nothing was adopted'
    );
    assert.equal(world(L, x), before, 'the remote and both requests are as they were');
  } finally {
    x.cleanup();
  }
});

// A (d): merged into main at the engine's head: delivered, no stop; a relay step then asks gh nothing.
test("A (d): merged into main holding the engine's head: delivered, no stop, and a relay step asks gh nothing", async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.mergePr(x.root, 1);
    const st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.prMergedInto, 'main');
    assert.equal(st.prDelivered, true);
    assert.equal(st.owed, undefined);
    assert.match(lineOf(x), /مدموج في main عند آخر قراءة؛ فيه كل ما تحقق منه المدير/);
    const n = L.ghCalls(x.root).length;
    await x.d.tick(x.adapter, L.opts);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.ghCalls(x.root).length, n);
  } finally {
    x.cleanup();
  }
});

// A (e): someone else pushes to the branch. The request's head is a commit the engine's branch does not contain: pr_branch, nothing edited or
// pushed. Merged into main with that commit on top: not called delivered while the commit is not at hand (pr_branch); once the owner fetches
// it, reported as merged with a commit the director did not verify, with no request for a replacement that would carry nothing.
test('A (e): a foreign commit on the branch: pr_branch, nothing written; merged with it on top: delivered with an unverified commit once at hand', async () => {
  const L = await lab2();
  let x = await opened(L);
  try {
    const foreign = L.foreignPush(x.root, x.d.deliveryRecord().branch),
      before = world(L, x);
    await laterTask(L, x);
    const st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_branch');
    assert.ok(st.blocked.detail[0].includes(foreign.slice(0, 12)), st.blocked.detail[0]);
    assert.equal(world(L, x), before, 'nothing edited, nothing pushed');
    assert.equal(ghOf(L, x, 'edit').length, 0);
  } finally {
    x.cleanup();
  }
  x = await opened(L);
  try {
    const foreign = L.foreignPush(x.root, x.d.deliveryRecord().branch);
    L.mergePr(x.root, 1);
    const before = world(L, x);
    let st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_branch', 'the merged head is not at hand: not proven');
    assert.match(st.blocked.detail[0], /git fetch origin/);
    L.sh(x.project, 'fetch', '-q', 'origin');
    st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.prDelivered, true);
    assert.equal(st.prForeign, foreign);
    assert.equal(world(L, x), before, 'nothing written');
    assert.ok(!events(x, 'delivery_blocked').some((e: any) => e.cause === 'pr_merged'), 'no request for a replacement');
    assert.equal(events(x, 'delivery_pr_merged_foreign').length, 1);
    assert.match(lineOf(x), /تثبيت لم يتحقق منه المدير/);
  } finally {
    x.cleanup();
  }
});

// A (f), the review's R4: blocked pr_base, then one failed reading at deliver. The block stays (no delivery_unblocked), with the time it could
// not be read again; read again with the cause gone, it clears.
test('A (f): a failed reading never clears a block: pr_base stays, with the time of the failed reading, until a reading proves it gone', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    let st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_base');
    const notices = x.d.all('inbox').length;
    for (const how of ['exit1', '503', 'junk'] as const) {
      L.refuseViews(x.root, 1, how);
      assert.deepEqual(
        await writesDuring(async () => {
          st = await x.d.deliver();
        }),
        [],
        `${how}: no write command`
      );
      assert.equal(st.blocked?.cause, 'pr_base', `${how}: still blocked`);
      assert.ok(st.blocked.unreadAt, `${how}: the failed reading is said on the block`);
      assert.equal(events(x, 'delivery_unblocked').length, 0, `${how}: no delivery_unblocked`);
    }
    assert.equal(x.d.all('inbox').length, notices, 'the owner is not told again');
    assert.match(lineOf(x), /تعذّرت قراءة gh مجددًا/);
    st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_base');
    assert.equal(st.blocked.unreadAt, undefined, 'read again: the note goes');
    L.setBase(x.root, 1, 'main');
    st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(events(x, 'delivery_unblocked').length, 1);
  } finally {
    x.cleanup();
  }
});

// A (g), the review's R3: deliver with a task still open (its run not yet collected). The recorded request is read: shown closed and
// stopped (pr_closed), or its open replacement adopted; nothing is written to GitHub.
test('A (g): deliver with a task open reads the request: a closed one is shown closed and stops, or its replacement is adopted; nothing written', async () => {
  const L = await lab2();
  for (const replaced of [false, true]) {
    const x = await opened(L);
    try {
      x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
      await L.sendWork(x, 'T2', { 'T2.txt': 'T2' });
      L.closePr(x.root, 1);
      if (replaced) L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
      const before = world(L, x);
      const st = await x.d.deliver();
      assert.equal(world(L, x), before, 'nothing written to GitHub while a task is open');
      if (!replaced) {
        assert.equal(st.prState, 'closed', 'read and shown closed');
        assert.equal(st.blocked?.cause, 'pr_closed');
      } else {
        assert.equal(st.pr, PR(2));
        assert.equal(st.prState, 'open');
        assert.deepEqual(
          st.prReplaced.map((r: any) => r.url),
          [PR(1)]
        );
        assert.equal(st.blocked, null);
      }
    } finally {
      x.cleanup();
    }
  }
});

// A (h), the review's R5: work verified after a merge, and the first reading fails. The relay stays and tries again (0.12.3 hid what was owed
// behind the request's merged state); the next reading pushes the work and stops pr_merged, or adopts an open replacement.
test('A (h): later work after a merge with a failed first reading: the relay stays, tries again, then pushes and stops, or adopts', async () => {
  const L = await lab2(),
    D: any = await import('../src/director.ts');
  for (const replaced of [false, true]) {
    const x = await opened(L);
    try {
      L.mergePr(x.root, 1);
      assert.equal((await x.d.deliver()).prDelivered, true);
      L.refuseViews(x.root, 1);
      const before = world(L, x);
      assert.deepEqual(
        await writesDuring(() => laterTask(L, x)),
        [],
        'no write command in the step whose reading failed'
      );
      assert.equal(world(L, x), before, 'the failed reading wrote nothing');
      assert.equal(x.d.bodyRetryPending(), true, 'the relay stays');
      let st = x.d.deliveryStatus();
      assert.equal(st.owed.push, true);
      assert.equal(st.owed.tries, 1);
      assert.ok(st.owed.nextTry);
      assert.match(lineOf(x), /تعذّرت قراءة طلب الدمج/);
      if (replaced) L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
      const t = Date.now() + D.BODY_RETRY_MS + 1000;
      x.d.now = () => t;
      await x.d.tick(x.adapter, L.opts);
      st = x.d.deliveryStatus();
      const rec = x.d.deliveryRecord();
      assert.equal(L.remoteSha(x.root, rec.branch), rec.head, 'the later work is pushed');
      assert.equal(L.prs(x.root)[0].body, L.prs(x.root)[0].bodyAtClose, 'the merged request is not written to');
      if (!replaced) {
        assert.equal(st.blocked?.cause, 'pr_merged');
        assert.equal(L.prs(x.root).length, 1, 'no second request by itself');
      } else {
        assert.equal(st.blocked, null);
        assert.equal(st.pr, PR(2));
        assert.equal(L.prs(x.root)[1].body, x.d.prBody());
      }
      assert.equal(x.d.bodyRetryPending(), false);
    } finally {
      x.cleanup();
    }
  }
});

// A (i) (lead, second verification): a gh that is there and keeps failing (signed out, or no network): the relay's steps count the failed
// readings and write nothing; when the tries of this text are used up and gh still cannot act, the delivery stops gh_unavailable, told once.
// A gh that fails once and then works never stops the delivery.
test("A (i) (lead): a gh that keeps failing stops the delivery only when the relay's tries are used up; one that recovers never does", async () => {
  const L = await lab2(),
    D: any = await import('../src/director.ts');
  for (const recovers of [false, true]) {
    const x = L.labFixture();
    try {
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      L.authFail(x.root, true);
      L.refuseViews(x.root, 100, 'exit1');
      let t = Date.now();
      x.d.now = () => t;
      assert.deepEqual(await writesDuring(() => settle(L, x, 'T1')), [], 'no write command');
      assert.equal(x.d.deliveryStatus().blocked, null, 'no stop at the first failed reading');
      if (recovers) {
        L.authFail(x.root, false);
        L.refuseViews(x.root, 0);
        t += D.BODY_RETRY_MS;
        await x.d.tick(x.adapter, L.opts);
        const st = x.d.deliveryStatus();
        assert.equal(st.blocked, null);
        assert.equal(st.pr, PR(1), 'delivered by the relay, with no stop and no deliver');
        assert.equal(L.remoteSha(x.root, x.d.deliveryRecord().branch), x.d.deliveryRecord().head);
        continue;
      }
      for (let i = 2; i < D.BODY_TRIES_MAX; i++) {
        t += D.BODY_RETRY_MS;
        assert.deepEqual(await writesDuring(() => x.d.tick(x.adapter, L.opts)), []);
        assert.equal(x.d.deliveryStatus().blocked, null, `try ${i}: still no stop`);
      }
      t += D.BODY_RETRY_MS;
      assert.deepEqual(await writesDuring(() => x.d.tick(x.adapter, L.opts)), []);
      const st = x.d.deliveryStatus();
      assert.equal(st.blocked?.cause, 'gh_unavailable', 'the tries are used up and gh still cannot act');
      assert.equal(L.remoteSha(x.root, x.d.deliveryRecord().branch), null, 'nothing pushed');
      assert.equal(x.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length, 1, 'told once');
    } finally {
      x.cleanup();
    }
  }
});

// A (i): gh not installed, or not signed in. Nothing can be proven, so nothing is pushed: committed here, gh_unavailable once, with the push
// command and the compare link (then the owner's own act).
test('A (i): without a working gh nothing is pushed: gh_unavailable, said once, with the push command and the compare link', async () => {
  const L = await lab2(),
    was = process.env.DIRECTOR_GH;
  for (const how of ['missing', 'signed out'] as const) {
    const x = L.labFixture();
    try {
      // v0.12.5: the lab's remote is a github.com repository already (git@github.com:acme/demo.git, reached over the lab's ssh). 0.12.4 made
      // it one here with url.BARE.insteadOf, which now makes the push go to a local path: push_destination (docs/evidence/v0.12.5/test-changes.md).
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      if (how === 'missing') process.env.DIRECTOR_GH = join(x.root, 'no-such-gh');
      else {
        L.authFail(x.root, true);
        L.refuseViews(x.root, 100, 'exit1');
      }
      assert.deepEqual(await writesDuring(() => settle(L, x, 'T1')), [], `${how}: no write command`);
      // (lead, second verification) gh not found stops at once. A gh that is there and fails is, at a relay step, a reading that failed
      // (it cannot be told from a network that is down for a minute): counted, nothing written, no stop yet; deliver then stops at once.
      if (how === 'signed out') {
        assert.equal(x.d.deliveryStatus().blocked, null, 'a relay step does not stop for a gh that fails');
        assert.ok(x.d.deliveryRecord().pr?.unread, 'a failed reading, on record');
        assert.equal(L.remoteSha(x.root, x.d.deliveryRecord().branch), null);
        assert.deepEqual(await writesDuring(() => x.d.deliver()), [], 'deliver: no write command');
      }
      const rec = x.d.deliveryRecord(),
        st = x.d.deliveryStatus();
      assert.equal(L.remoteSha(x.root, rec.branch), null, `${how}: nothing pushed`);
      assert.equal(L.prs(x.root).length, 0);
      assert.ok(rec.tasks.T1.commit, 'committed here');
      assert.equal(st.blocked?.cause, 'gh_unavailable');
      const why = st.blocked.detail.join('\n');
      assert.ok(why.includes(`push -u origin refs/heads/${rec.branch}:refs/heads/${rec.branch}`), why);
      assert.ok(why.includes(`https://github.com/acme/demo/compare/main...${rec.branch}`), why);
      const told = x.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length;
      await x.d.deliver();
      await x.d.deliver();
      assert.equal(
        x.d.all('inbox').filter((e: any) => e.reason === 'delivery_blocked').length,
        told,
        `${how}: said once`
      );
      assert.equal(L.remoteSha(x.root, rec.branch), null);
      // gh works again: the next deliver proves the list empty, pushes and opens.
      process.env.DIRECTOR_GH = was;
      L.authFail(x.root, false);
      L.refuseViews(x.root, 0);
      const now = await x.d.deliver();
      assert.equal(now.blocked, null);
      assert.equal(now.pr, PR(1));
      assert.equal(L.remoteSha(x.root, rec.branch), rec.head);
    } finally {
      process.env.DIRECTOR_GH = was;
      x.cleanup();
    }
  }
});

// A (the lead's addendum, A2): an empty list proves no request receives the first push, not that the branch on the remote is the engine's.
// The remote is read (git ls-remote) first: a branch there at a commit the engine's branch does not contain, or a reading that fails, is
// pr_branch, and no push is even tried (the command log has none).
test("A (addendum): before the first push the remote branch is read: someone else's commit there, or a failed git ls-remote, stops pr_branch with no push", async () => {
  const L = await lab2();
  for (const how of ['foreign', 'unreadable'] as const) {
    const x = L.labFixture();
    try {
      x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
      await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
      await x.d.tick(x.adapter, L.opts);
      const rec = x.d.deliveryRecord();
      if (how === 'foreign') {
        L.sh(x.project, 'push', '-q', 'origin', `${rec.start}:refs/heads/${rec.branch}`);
        L.foreignPush(x.root, rec.branch);
      }
      // v0.12.5: unreadable through the lab's ssh, no longer through a push URL that differs from the URL (test-changes.md).
      else L.remoteDown(x.root, true);
      const before = world(L, x);
      assert.deepEqual(
        await writesDuring(async () => {
          await L.sendReview(x, 'T1', true);
          await x.d.tick(x.adapter, L.opts);
        }),
        [],
        `${how}: no push tried`
      );
      assert.equal(world(L, x), before);
      const st = x.d.deliveryStatus();
      assert.equal(st.blocked?.cause, 'pr_branch', how);
      assert.match(
        st.blocked.detail[0],
        how === 'foreign' ? /a commit the director's branch does not contain/ : /git ls-remote origin could not read/
      );
    } finally {
      x.cleanup();
    }
  }
});

// A, the cost and the readings: a relay step with nothing owed asks gh nothing; a step that writes makes one `pr list` (and one `pr view` only
// when the recorded request is not in it); deliver always reads; `gh pr view BRANCH` is never used.
test('A: one pr list before a write, a pr view only for a recorded request not in it, none on a relay step with nothing owed; never pr view BRANCH', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    let n = L.ghCalls(x.root).length;
    await x.d.tick(x.adapter, L.opts);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.ghCalls(x.root).length, n, 'nothing owed: no gh call');
    const verbs = (from: number) =>
      L.ghCalls(x.root)
        .slice(from)
        .map(
          (c: string[]) =>
            c[1] +
            (c[1] === 'list'
              ? ' ' +
                c
                  .slice(2)
                  .join(' ')
                  .replace(/ --repo .*/, '')
              : c[1] === 'auth'
                ? ''
                : ' ' + c[2])
        );
    await x.d.deliver();
    assert.deepEqual(verbs(n), [
      `list --head ${x.d.deliveryRecord().branch} --state open --json url,state,baseRefName,headRefName,headRefOid,isCrossRepository`
    ]);
    n = L.ghCalls(x.root).length;
    await laterTask(L, x);
    assert.deepEqual(
      verbs(n).map(v => v.split(' ')[0]),
      ['list', 'edit'],
      'one reading, then the write'
    );
    L.closePr(x.root, 1);
    L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
    n = L.ghCalls(x.root).length;
    await x.d.deliver();
    assert.deepEqual(
      verbs(n),
      [verbs(n)[0], `view ${PR(1)}`, `edit ${PR(2)}`],
      'the recorded one read by its address only because it is not in the list'
    );
    assert.ok(
      !L.ghCalls(x.root).some((c: string[]) => c[1] === 'view' && !String(c[2]).startsWith('https://')),
      'gh pr view BRANCH is never used'
    );
  } finally {
    x.cleanup();
  }
});

// A, the door rule: git push, gh pr create and gh pr edit are reached through one function. A test that fails if any other code path calls them.
test('A: G.push, G.createPr and G.editPr are called from one function (Director.door) and nowhere else in src/', () => {
  const calls: string[] = [];
  for (const f of readdirSync(join(ROOT, 'src')).filter(f => f.endsWith('.ts'))) {
    const src = readFileSync(join(ROOT, 'src', f), 'utf8'),
      lines = src.split('\n');
    lines.forEach((l, i) => {
      for (const m of l.matchAll(/\bG\.(push|createPr|editPr)\(/g)) calls.push(`${f}:${i + 1}:${m[1]}`);
    });
  }
  const director = readFileSync(join(ROOT, 'src', 'director.ts'), 'utf8').split('\n'),
    start = director.findIndex(l => /^\s*private door\(/.test(l)),
    end = start + director.slice(start).findIndex(l => /^\s*}\s*$/.test(l));
  assert.ok(start > 0 && end > start, 'Director.door exists');
  const outside = calls.filter(c => {
    const [f, ln] = c.split(':');
    return !(f === 'director.ts' && Number(ln) - 1 >= start && Number(ln) - 1 <= end);
  });
  assert.deepEqual(
    outside.filter(c => !c.startsWith('delivery.ts')),
    [],
    `only Director.door calls them: ${calls.join(', ')}`
  );
  assert.deepEqual(
    calls
      .filter(c => c.startsWith('director.ts'))
      .map(c => c.split(':')[2])
      .sort(),
    ['createPr', 'editPr', 'push'],
    'one call of each, in door'
  );
  // In src/delivery.ts the only uses are the definitions: gh pr create, gh pr edit and git push are run by those three functions alone.
  const dl = readFileSync(join(ROOT, 'src', 'delivery.ts'), 'utf8');
  // v0.13.4 (formatting, docs/DESIGN-0.13.4.md): an argument list the formatter puts one element per line is still found.
  assert.equal((dl.match(/\[\s*'pr',\s*'create'/g) ?? []).length, 1);
  assert.equal((dl.match(/\[\s*'pr',\s*'edit'/g) ?? []).length, 1);
  assert.equal((dl.match(/\[\s*'push'/g) ?? []).length, 1);
  for (const f of ['cli.ts', 't3.ts', 'evidence.ts', 'guard.ts'])
    assert.doesNotMatch(
      readFileSync(join(ROOT, 'src', f), 'utf8'),
      /'pr',\s*'(create|edit)'|\[\s*'push'|G\.(push|createPr|editPr)/,
      f
    );
});

// ------------------------------------------------------------------ B: an upgrade is checked where a write or an outside effect begins
function packageCopy() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0124-pkg-'))),
    pkg = join(dir, 'project-director');
  for (const p of ['src', 'bin', 'templates', 'skills', 'package.json', join('docs', 'install')])
    cpSync(join(ROOT, p), join(pkg, p), { recursive: true });
  return {
    dir,
    pkg,
    bin: join(pkg, 'bin', 'director'),
    cleanup: () => rmSync(dir, { recursive: true, force: true }),
    mark: (pid: number) => {
      writeFileSync(
        join(pkg, '.upgrading.tmp'),
        JSON.stringify({ pid, at: new Date().toISOString(), target: '0.12.9' }) + '\n'
      );
      renameSync(join(pkg, '.upgrading.tmp'), join(pkg, '.upgrading'));
    }
  };
}
const rows = (state: string) => {
  const d = new Director(state, { readOnly: true });
  try {
    return JSON.stringify(d.db.prepare('SELECT kind,id,value FROM records ORDER BY kind,id').all());
  } finally {
    d.close();
  }
};
function gated(dir: string, name: string, real: string, when: string, armed = true) {
  const f = join(dir, name),
    gate = join(dir, `${name}-gate`);
  mkdirSync(gate, { recursive: true });
  if (armed) writeFileSync(join(gate, 'armed'), '');
  writeFileSync(
    f,
    `#!/bin/sh\nif [ -f "${gate}/armed" ] && { [ "$2" = "${when}" ] || [ "$1 $2" = "${when}" ]; }; then : > "${gate}/waiting"; while [ ! -f "${gate}/go" ]; do sleep 0.05; done; fi\nexec "${real}" "$@"\n`
  );
  chmodSync(f, 0o755);
  return {
    bin: f,
    arm: () => writeFileSync(join(gate, 'armed'), ''),
    waiting: () => existsSync(join(gate, 'waiting')),
    go: () => writeFileSync(join(gate, 'go'), '')
  };
}
const until = async (what: () => boolean, ms = 60000) => {
  const t = Date.now();
  while (!what()) {
    if (Date.now() - t > ms) throw new Error('timed out waiting');
    await new Promise(r => setTimeout(r, 25));
  }
};
const said = (err: string) => err.split('\n').filter(l => l.startsWith('director:'));
const exited = (c: any) =>
  new Promise<{ code: number | null; out: string; err: string }>(r => {
    let out = '',
      err = '';
    c.stdout.on('data', (b: any) => {
      out += b;
    });
    c.stderr.on('data', (b: any) => {
      err += b;
    });
    c.on('exit', (code: number | null) => r({ code, out, err }));
  });
function managerOf(p: { bin: string }) {
  const l = lab();
  assert.equal(l.run(p.bin, 'new', '--dir', l.mgr).status, 0);
  return { l, state: join(l.mgr, 'instance', 'state.sqlite') };
}
const PLAN = JSON.stringify({
  title: 'one',
  readiness: { summary: 'nothing needed', items: [] },
  allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
  tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
});

// B, the review's R7 (1): a record in the oldest supported shape (no home on file, as `init` made it before 0.6.1). The command's first write is
// the engine's migration of it; then it waits for T3; the mark appears: its later write is refused (exit 3) and the record is as it was then.
test("B: a command whose first write (an older record's migration) came before its wait for T3 writes nothing after the mark: exit 3", async () => {
  const p = packageCopy(),
    { l, state } = managerOf(p),
    t3 = gated(l.root, 't3-slow', join(l.root, 't3'), 'show', false);
  try {
    const env = { ...process.env, T3_BIN: t3.bin, FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
      d = (...a: string[]) => spawnSync(join(l.mgr, 'director'), a, { encoding: 'utf8', env });
    assert.equal(d('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status, 0);
    {
      const raw = new DatabaseSync(state);
      raw.exec("DELETE FROM records WHERE kind='meta' AND id='home'");
      raw.close();
    }
    t3.arm();
    const run = spawn(join(l.mgr, 'director'), ['session-add', '--thread', 'R2', '--role', 'reviewer'], { env }),
      done = exited(run);
    await until(t3.waiting);
    const migrated = rows(state);
    assert.match(migrated, /home_recorded/, 'the migration was its first write, before the wait');
    p.mark(process.pid);
    t3.go();
    const r = await done;
    assert.equal(r.code, 3, r.err);
    assert.equal(said(r.err).length, 1, r.err);
    assert.match(said(r.err)[0], /being upgraded to 0\.12\.9/);
    assert.equal(rows(state), migrated, 'nothing written after the mark: the session is not registered');
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// B, R7 (2): a command waiting for SQLite's write lock when the mark appears is refused once it has the lock (0.12.3 checked before the wait).
test("B: a write that waited for SQLite's lock while the mark appeared is refused once it has the lock; nothing written", async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    const h = f.d.setPlan(plan(1)),
      state = f.d.file,
      dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0124-lock-'))),
      markf = join(dir, 'mark');
    const d: any = f.d;
    d.db.exec('PRAGMA busy_timeout=60000');
    d.upgradeMark = () => (existsSync(markf) ? { pid: process.pid, target: '0.12.9' } : null);
    const holder = spawn(process.execPath, [
      '--no-warnings',
      '-e',
      `const {DatabaseSync}=require('node:sqlite'),fs=require('fs'),db=new DatabaseSync(${JSON.stringify(state)});db.exec('PRAGMA busy_timeout=60000');db.exec('BEGIN IMMEDIATE');
      fs.writeFileSync(${JSON.stringify(join(dir, 'locked'))},'');const w=()=>{if(!fs.existsSync(${JSON.stringify(join(dir, 'go'))}))return setTimeout(w,20);setTimeout(()=>{fs.writeFileSync(${JSON.stringify(markf)},'');db.exec('COMMIT');db.close();},700)};w();`
    ]);
    const out = exited(holder);
    await until(() => existsSync(join(dir, 'locked')));
    const before = rows(state);
    writeFileSync(join(dir, 'go'), '');
    assert.throws(
      () => d.approve(h),
      (e: any) => e.upgraded && /being upgraded to 0\.12\.9/.test(e.message),
      'refused after the wait for the lock'
    );
    assert.equal((await out).code, 0);
    assert.equal(rows(state), before, 'nothing written');
    assert.equal(d.get('control').approved, null);
    rmSync(dir, { recursive: true, force: true });
  } finally {
    f.cleanup();
  }
});

// B, R7 (3): a relay that has sent one notice; the mark appears (here written by the notification command itself); a second notice is due:
// it is not sent, the relay ends with exit 3, and the first notice's receipt is recorded although the mark is there.
test("B: once one notice is sent and the mark appears, the second is not sent; the first one's receipt is recorded after the mark", async () => {
  const p = packageCopy(),
    { l, state } = managerOf(p);
  try {
    const env = { ...process.env, T3_BIN: join(l.root, 't3'), FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
      d = (...a: string[]) => spawnSync(join(l.mgr, 'director'), a, { encoding: 'utf8', env });
    assert.equal(d('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status, 0);
    writeFileSync(join(l.mgr, 'plans', 'p.json'), PLAN);
    assert.equal(
      d('approve', '--hash', d('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim(), '--owner-said', 'موافق')
        .status,
      0
    );
    const heard = join(l.root, 'heard.txt'),
      teller = join(l.root, 'tell.js'),
      up = join(p.pkg, '.upgrading');
    writeFileSync(
      teller,
      `const fs=require('fs');fs.appendFileSync(${JSON.stringify(heard)},'told\\n');fs.writeFileSync(${JSON.stringify(up)},JSON.stringify({pid:${process.pid},at:new Date().toISOString(),target:'0.12.9'}));`
    );
    assert.equal(
      d('notify', '--on', '--command', JSON.stringify([process.execPath, teller]), '--owner-said', 'نبهني').status,
      0
    );
    {
      const x = new Director(state);
      for (const k of ['one', 'two'])
        x.eventOnce(`test:${k}`, { taskId: 'T1', type: 'needs_owner', reason: 'external', detail: [k] });
      x.close();
    }
    const r = spawnSync(join(l.mgr, 'director'), ['watch', '--ticks', '1', '--interval', '1'], {
      encoding: 'utf8',
      env
    });
    assert.equal(r.status, 3, r.stderr);
    assert.match(said(r.stderr)[0] ?? '', /being upgraded to 0\.12\.9/);
    assert.equal(readFileSync(heard, 'utf8'), 'told\n', 'one notice sent, the second not');
    const x = new Director(state, { readOnly: true });
    try {
      assert.deepEqual(
        ['one', 'two'].map(k => x.get('inbox', `test:${k}`).ownerNotified ?? null),
        ['sent', null],
        'the receipt of the first, after the mark'
      );
    } finally {
      x.close();
    }
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// ------------------------------------------------------------------ C: a note is `reviewed` for the content a reviewer saw
const idOf = (about: string, note: string) => sha(about + '\n' + note).slice(0, 12);
const mapPart = (prompt: string) => /\n<project_map>\n([\s\S]*?)\n<\/project_map>\n/.exec(prompt)?.[1] ?? '';
const contractOf = (prompt: string) => {
  const l = prompt.split('\n');
  return JSON.parse(l[l.indexOf('<task>') + 1]);
};
const putIn = (dir: string, p: string, c: string) => {
  mkdirSync(dirname(join(dir, p)), { recursive: true });
  writeFileSync(join(dir, p), c);
};
// The review's run: a note learned from SQLite in a feature worktree (reviewed); JSON in the project folder; a task verified by its checks
// alone offers the note there. The entry keeps the SQLite look (not confirmed; an event says so), and the next executor in the project folder
// receives it marked as changed. The same content offered the same way is confirmed as before.
test('C: a checks-only task offering a reviewed note where the content differs does not move its look; the next executor there sees it changed', async () => {
  for (const same of [false, true]) {
    const H = await import('./helpers.ts'),
      f: any = H.fixture(),
      wt = join(realpathSync(f.root), 'wt');
    mkdirSync(wt);
    try {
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
      const p: any = H.plan(3);
      p.tasks[1].review = 'checks';
      f.d.approve(f.d.setPlan(p));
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
      const about = 'src/store.txt',
        note = 'The store is read through src/store.txt only.',
        id = idOf(about, note);
      putIn(wt, about, 'sqlite\n');
      putIn(f.project, about, same ? 'sqlite\n' : 'json\n');
      await work('T1', 'wworker', { learned: [{ about, note }] });
      const rv = await f.d.dispatchReview('T1', 'wreview', f.adapter),
        c = contractOf(rv.prompt);
      f.adapter.finish(f.d.get('attempt', rv.id), {
        taskId: 'T1',
        attemptId: rv.id,
        status: 'pass',
        sourceHash: c.sourceHash,
        criteria: Object.fromEntries(c.criteria.map((k: string) => [k, true])),
        findings: []
      });
      await collect();
      assert.equal(f.d.get('map', id).verified, 'reviewed');
      assert.equal(f.d.get('map', id).learnedIn, wt);
      await work('T2', 'worker', { learned: [{ about, note }] });
      assert.equal(f.d.task('T2').state, 'verified_done');
      assert.equal(f.d.task('T2').verification.kind, 'checks-only');
      const e = f.d.get('map', id);
      if (!same) {
        assert.equal(e.sha256, sha('sqlite\n'), 'the reviewed look stays');
        assert.equal(e.learnedIn, wt);
        assert.equal(e.count, 1, 'not counted as a confirmation');
        assert.equal(e.verified, 'reviewed');
        assert.deepEqual(
          events({ d: f.d }, 'map_offer_not_confirmed').map((x: any) => x.ids),
          [[id]]
        );
        const a = await f.d.dispatch('T3', 'worker', f.adapter),
          line =
            mapPart(a.prompt)
              .split('\n')
              .find((l: string) => l.includes(id)) ?? '';
        assert.match(
          line,
          /its file changed since this note was learned/,
          `the executor in the project folder: ${line}`
        );
      } else {
        assert.equal(e.count, 2, 'the same content: confirmed as before');
        assert.equal(e.learnedIn, undefined);
        assert.equal(events({ d: f.d }, 'map_offer_not_confirmed').length, 0);
      }
    } finally {
      f.cleanup();
    }
  }
});

// ------------------------------------------------------------------ D: a count is the count
// The review's R6: 30 protected files changed. The report names five and says 25 more (pointing to where all are); brief names twenty and
// says 10 more; status --json has all thirty. The closing "and N more" is never shown as a name.
test('D: 30 protected files: the report names five and says 25 more, brief names twenty and says 10 more, status --json has all thirty', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f: any = fixture();
  try {
    mkdirSync(join(f.project, 'guarded'));
    writeFileSync(join(f.project, 'guarded', 'keep.txt'), 'k');
    const p: any = plan(1);
    p.protectedPaths = ['guarded'];
    f.d.approve(f.d.setPlan(p));
    await f.d.tick(f.adapter, { advance: true });
    for (let i = 0; i < 30; i++)
      writeFileSync(join(f.project, 'guarded', `f${String(i).padStart(2, '0')}.txt`), String(i));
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
    assert.match(line, /guarded\/f04\.txt، و25 أخرى ← كلها في \.\/director status --json/, line);
    assert.doesNotMatch(line, /f05|more/);
    const brief = JSON.parse(cli(state, 'brief', '--task', 'T1').stdout).task;
    assert.equal(brief.detail.length, 20);
    assert.ok(
      brief.detail.every((x: string) => x.startsWith('guarded/')),
      'names only'
    );
    assert.equal(brief.detailMore, 10);
    const st = JSON.parse(cli(state, 'status', '--json').stdout);
    assert.equal(st.tasks[0].protectedChanged.length, 30);
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ A: the judgement alone, one condition at a time
// G.judge is pure: these cases take away one condition of the proof each, and the answer must turn from a write into a stop.
test('A: G.judge: each condition of the proof, taken away alone, turns a write into a stop', async () => {
  const G: any = await import('../src/delivery.ts'),
    H = 'a'.repeat(40),
    OLD = 'b'.repeat(40),
    OTHER = 'c'.repeat(40);
  const mine = (o: any = {}) => ({
    url: PR(1),
    state: 'OPEN',
    base: 'main',
    headName: 'b',
    head: OLD,
    cross: false,
    missing: [],
    ...o
  });
  const j = (o: any) =>
    G.judge({
      branch: 'b',
      base: 'main',
      remote: 'origin',
      head: H,
      recorded: PR(1),
      list: [mine()],
      view: null,
      tip: undefined,
      contains: (x: string) => x === H || x === OLD,
      holds: (x: string) => x === H,
      ...o
    });
  assert.equal(j({}).act, 'write', 'the proof');
  assert.equal(j({ list: [mine({ state: 'CLOSED' })] }).cause, 'pr_branch', 'open');
  assert.equal(j({ list: [mine(), mine({ url: PR(2) })] }).cause, 'pr_branch', 'only one');
  assert.equal(j({ list: [mine({ cross: true })] }).cause, 'pr_branch', 'same repository');
  assert.equal(j({ list: [mine({ headName: 'other' })] }).cause, 'pr_branch', 'from the branch');
  assert.equal(j({ list: [mine({ base: 'staging' })] }).cause, 'pr_base', 'the base');
  assert.equal(j({ list: [mine({ head: OTHER })] }).cause, 'pr_branch', 'head contained');
  for (const f of ['url', 'state', 'baseRefName', 'headRefName', 'headRefOid', 'isCrossRepository'])
    assert.equal(j({ list: [mine({ missing: [f], ...(f === 'url' ? { url: '' } : {}) })] }).act, 'stop', `field ${f}`);
  assert.equal(j({ list: [mine({ missing: ['isCrossRepository'], cross: null })] }).cause, 'pr_unverified');
  // Nothing on record: create only on an empty list and a remote branch absent or contained.
  const c = (o: any) => j({ recorded: null, list: [], tip: { ok: true, value: null }, ...o });
  assert.equal(c({}).act, 'create');
  assert.equal(c({ tip: { ok: true, value: OLD } }).act, 'create');
  assert.equal(
    c({ tip: { ok: true, value: OTHER } }).cause,
    'pr_branch',
    'the remote branch holds a commit the engine does not'
  );
  assert.equal(c({ tip: { ok: false, why: ['x'] } }).cause, 'pr_branch', 'ls-remote failed');
  assert.equal(c({ list: [mine({ url: PR(3) })] }).act, 'adopt');
  assert.equal(c({ list: [mine({ url: PR(3), base: 'staging' })] }).cause, 'pr_base');
  // The recorded one, not in the list, read by its address.
  const v = (o: any, list: any[] = []) => j({ list, view: mine({ ...o }), tip: { ok: true, value: OLD } });
  assert.equal(v({ state: 'CLOSED' }).cause, 'pr_closed');
  assert.equal(v({ state: 'CLOSED' }, [mine({ url: PR(2) })]).act, 'adopt');
  assert.equal(
    v({ state: 'CLOSED' }, [mine({ url: PR(2), base: 'staging' })]).cause,
    'pr_base',
    'a replacement is proven like any other'
  );
  assert.equal(v({ state: 'MERGED', head: H }).act, 'delivered');
  assert.equal(v({ state: 'MERGED', head: H, base: 'staging' }).cause, 'pr_base', 'merged elsewhere');
  assert.equal(v({ state: 'MERGED', head: OLD }).act, 'merged', 'later work');
  assert.equal(
    j({ list: [], view: mine({ state: 'MERGED', head: OLD }), tip: { ok: true, value: OTHER } }).cause,
    'pr_branch',
    'later work, the remote moved'
  );
  assert.equal(v({ state: 'MERGED', head: OTHER }).cause, 'pr_branch', 'merged at a commit not at hand');
  assert.equal(v({ state: 'MERGED', head: null, missing: ['headRefOid'] }).cause, 'pr_unverified');
  assert.equal(v({ state: 'OPEN' }).cause, 'pr_unverified', 'open but not listed');
  assert.equal(v({ state: 'DRAFTED' }).cause, 'pr_unverified');
});

// B: a new record is made whole or not at all: refused at the transaction that binds it (an upgrade marked after the file was begun), the
// file is removed, with the folder the command made, so adopt can be run again.
test('B: a new record refused by an upgrade at its binding leaves no file and no folder behind', async () => {
  const O: any = await import('../src/director.ts'),
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0124-new-'))),
    home = join(dir, 'instance'),
    state = join(home, 'state.sqlite');
  const was = O.Director.prototype.upgradeCheck;
  let n = 0;
  O.Director.prototype.upgradeCheck = function () {
    if (++n > 1) throw new O.Upgraded('marked after the file was begun');
  };
  try {
    mkdirSync(home);
    mkdirSync(join(dir, 'p'));
    mkdirSync(join(dir, 'm'));
    assert.throws(
      () =>
        O.createRecord(
          state,
          {
            environmentId: 'env',
            projectId: 'p',
            root: join(dir, 'p'),
            manager: { threadId: 'm', projectId: 'pm', workspace: join(dir, 'm') },
            sessions: []
          },
          home,
          true
        ),
      /marked after/
    );
    assert.equal(n, 2, 'checked before the file and again at the binding');
    assert.ok(!existsSync(state) && !existsSync(home), 'nothing left');
  } finally {
    O.Director.prototype.upgradeCheck = was;
    rmSync(dir, { recursive: true, force: true });
  }
});

// A (i): the summary shown before approval says the rule, and that without a working gh nothing is pushed; the warning at submission says
// the same when gh is not ready here.
test('A (i): the summary before approval and the warning at submission say that without a working gh nothing is pushed', async () => {
  const D: any = await import('../src/director.ts'),
    L = await lab2();
  const sum = D.describePlan(
    {
      title: 't',
      tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }],
      delivery: { mode: 'pr', remote: 'origin', draft: false, base: 'main' }
    },
    'a'.repeat(64)
  );
  assert.match(
    sum,
    /WARNING: DECISION for the owner: the director writes to GitHub only what it reads and proves in the same step .*Without a working gh \(installed and signed in\) nothing is pushed/
  );
  assert.doesNotMatch(
    D.describePlan(
      {
        title: 't',
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }],
        delivery: { mode: 'branch', remote: 'origin', draft: false }
      },
      'a'.repeat(64)
    ),
    /nothing is pushed/
  );
  const x = L.labFixture(),
    was = process.env.DIRECTOR_GH;
  try {
    process.env.DIRECTOR_GH = join(x.root, 'no-such-gh');
    x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' }));
    assert.match(
      x.d.deliveryPreflight({ fetch: false })!.warnings.join('\n'),
      /gh was not found .*: nothing will be pushed and no pull request opened; the director commits on the branch here and stops \(gh_unavailable\)/
    );
  } finally {
    process.env.DIRECTOR_GH = was;
    x.cleanup();
  }
});

// A, the door itself: a write whose judgement of this step does not allow it is refused before anything runs (a second line behind publish,
// whose call sites follow the judgement; this test holds the door to its table).
test('A: Director.door refuses a write its judgement does not allow, and runs nothing', async () => {
  const L = await lab2(),
    x = await opened(L),
    G: any = await import('../src/delivery.ts');
  try {
    const before = world(L, x),
      d: any = x.d,
      cwd = x.project,
      o = {
        remote: 'origin',
        branch: x.d.deliveryRecord().branch,
        url: PR(1),
        body: 'x',
        repo: null,
        base: 'main',
        title: 't',
        draft: false
      };
    const allowed: Record<string, string[]> = {
      push: ['create', 'write', 'adopt', 'merged'],
      create: ['create'],
      edit: ['write', 'adopt']
    };
    for (const what of ['push', 'create', 'edit'])
      for (const act of ['create', 'write', 'adopt', 'delivered', 'merged', 'stop'])
        if (!allowed[what].includes(act))
          assert.deepEqual(
            await writesDuring(async () =>
              assert.throws(() => d.door(cwd, { act }, what, o), /refused, the reading of this step does not allow it/)
            ),
            [],
            `${what} on ${act}`
          );
    assert.equal(world(L, x), before);
    void G;
  } finally {
    x.cleanup();
  }
});

// B: a single write outside a transaction (an event the relay records, a migration's write) is a transaction of its own, checked once it
// holds the lock like any other; inside the record's taking it is not checked (a holder finishes).
test('B: a single write outside a transaction is checked like a transaction; inside lease() it is not', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const state = f.d.file,
      d: any = f.d;
    d.upgradeMark = () => ({ pid: process.pid, target: '0.12.9' });
    const before = rows(state);
    assert.throws(
      () => d.event('relay_error', { error: 'x' }),
      (e: any) => e.upgraded
    );
    assert.throws(
      () => d.put('meta', 'probe', { x: 1 }),
      (e: any) => e.upgraded
    );
    assert.equal(rows(state), before, 'nothing written');
    d.upgradeMark = () => null;
    await d.lease(async () => {
      d.upgradeMark = () => ({ pid: process.pid, target: '0.12.9' });
      d.event('inside', {});
    });
    assert.ok(
      d.all('event').some((e: any) => e.type === 'inside'),
      'a holder finishes what it began'
    );
  } finally {
    f.cleanup();
  }
});
