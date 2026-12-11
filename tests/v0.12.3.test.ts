// v0.12.3 (docs/PLAN-0.12.3.md, A to E; docs/DESIGN-0.12.3.md): the fixes from the independent review of 0.12.2. A the pull request is read
// before it is written to; B a command that waited does not write during an upgrade; C the project map compares content where it has no
// earlier look; D every rejection of a note that was shown is applied. Each test failed on an untouched 0.12.2 for the reason the plan gives
// (docs/evidence/v0.12.3/01-red-*.log), except those named as guards of what stays.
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
  utimesSync,
  chmodSync,
  readdirSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Director } from '../src/director.ts';
import { lab, FAKE_T3 } from './cli-lab.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const sha = (s: string) => createHash('sha256').update(s).digest('hex');
const lab2 = () => import('./delivery-lab.ts');
const CLI = join(ROOT, 'src', 'cli.ts');
const cli = (state: string, ...x: string[]) =>
  spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', CLI, ...x, '--state', state], {
    encoding: 'utf8',
    env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
  });
/** One task through its execute and review sends, collected by the tick after each (the relay's steps). */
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
  return x;
}
/** The owner adds a task to the plan and approves it; the task is then worked and verified, with the relay's steps between. */
async function laterTask(L: any, x: any) {
  x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
  await settle(L, x, 'T2');
  assert.equal(x.d.task('T2').state, 'verified_done');
}
const remoteHead = (L: any, x: any) =>
  L.ok(x.bare, 'rev-parse', '-q', '--verify', `refs/heads/${x.d.deliveryRecord().branch}`);
const reportOf = (x: any) => {
  x.d.close();
  const r = cli(x.state, 'report');
  x.d = new Director(x.state);
  return r.stdout;
};

// ------------------------------------------------------------------ A: the pull request is read before it is written to
// A (a), the review's R1: recorded to main, retargeted to staging by someone, then a task added. Nothing is written to it (no push to its
// branch, no description), and delivery is blocked pr_base, at the relay's step and again at deliver.
test('A (a): a request retargeted after it was recorded is not written to; pr_base at a relay step and at deliver', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.setBase(x.root, 1, 'staging');
    const body = L.prs(x.root)[0].body,
      pushed = remoteHead(L, x),
      edits = ghOf(L, x, 'edit').length;
    await laterTask(L, x);
    assert.equal(ghOf(L, x, 'edit').length, edits, 'no gh pr edit');
    assert.equal(L.prs(x.root)[0].body, body, 'its description is as it was');
    assert.equal(remoteHead(L, x), pushed, 'the later commit is not pushed into a request that targets staging');
    let st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_base');
    const why = st.blocked.detail.join(' ');
    assert.ok(why.includes('main') && why.includes('staging') && why.includes(PR(1)), why);
    st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_base', 'deliver reads it again and finds the same');
    assert.equal(ghOf(L, x, 'edit').length, edits);
    assert.equal(remoteHead(L, x), pushed);
    assert.equal(ghOf(L, x, 'create').length, 1, 'and opens nothing');
    // Changed back by the owner: the next deliver writes as approved.
    L.setBase(x.root, 1, 'main');
    st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
    assert.equal(remoteHead(L, x), x.d.deliveryRecord().head);
  } finally {
    x.cleanup();
  }
});

// A (b), the review's R2: a record in the 0.12.1 shape (a URL, no base, no hash of its description) whose request now targets staging. Its
// first relay step writes nothing and blocks; 0.12.2 wrote the description first and found the base only at deliver.
test('A (b): a record in the 0.12.1 shape whose request targets another base: the first relay step writes nothing and blocks', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    const rec = x.d.deliveryRecord();
    x.d.put('delivery', rec.root, { ...rec, pr: { url: rec.pr.url, bodyFor: rec.pr.bodyFor } });
    L.setBase(x.root, 1, 'staging');
    const body = L.prs(x.root)[0].body + 'edited by hand\n';
    writeFileSync(join(x.root, 'gh', 'prs', '1', 'body'), body);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.prs(x.root)[0].body, body, 'nothing was written to it');
    assert.equal(ghOf(L, x, 'edit').length, 0);
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_base', 'blocked at the relay step');
  } finally {
    x.cleanup();
  }
});

// A (c), the review's R3: the recorded request is closed and another is open from the branch to the plan's base: it is adopted in the
// closed one's place (an event names both), its description is written, and the report shows it, not the closed one.
test('A (c): a closed request with an open replacement: the replacement is adopted, described, and shown; the closed one is not written to', async () => {
  const L = await lab2();
  for (const how of ['a later task', 'deliver']) {
    const x = await opened(L);
    try {
      L.closePr(x.root, 1);
      const closedBody = L.prs(x.root)[0].body;
      L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
      if (how === 'deliver') await x.d.deliver();
      else await laterTask(L, x);
      const st = x.d.deliveryStatus(),
        [one, two] = L.prs(x.root);
      assert.equal(st.pr, PR(2), `${how}: the replacement is the plan's request`);
      assert.equal(st.prState, 'open');
      assert.equal(st.blocked, null);
      assert.deepEqual(
        st.prReplaced.map((r: any) => [r.url, r.state]),
        [[PR(1), 'CLOSED']]
      );
      assert.equal(two.body, x.d.prBody(), "its description is the plan's");
      assert.equal(one.body, closedBody, 'the closed one is not written to');
      assert.equal(remoteHead(L, x), x.d.deliveryRecord().head);
      assert.equal(ghOf(L, x, 'create').length, 1, 'nothing opened');
      const ev = x.d.all('event').find((e: any) => e.type === 'delivery_pr_replaced');
      assert.deepEqual([ev?.from, ev?.to, ev?.was], [PR(1), PR(2), 'CLOSED']);
      const line =
        reportOf(x)
          .split('\n')
          .find((l: string) => l.startsWith('التسليم')) ?? '';
      assert.ok(line.includes(PR(2)) && !line.includes(PR(1)), `the delivery line names the replacement only: ${line}`);
    } finally {
      x.cleanup();
    }
  }
});

// A (c): closed with none open: nothing written, nothing created, pr_closed with its exits; reopened to the plan's base, delivery goes on
// with the same request.
test('A (c): a closed request with none to replace it: pr_closed, nothing written or created; reopened, delivery continues on it', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.closePr(x.root, 1);
    const body = L.prs(x.root)[0].body,
      pushed = remoteHead(L, x);
    await laterTask(L, x);
    let st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_closed');
    assert.match(st.blocked.detail[0], /was closed.*reopens it, or opens one from .* to main/);
    assert.equal(L.prs(x.root).length, 1, 'nothing created');
    assert.equal(L.prs(x.root)[0].body, body, 'nothing written');
    assert.equal(remoteHead(L, x), pushed, 'nothing pushed');
    st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_closed');
    assert.equal(L.prs(x.root).length, 1);
    assert.equal(st.prState, 'closed');
    assert.ok(
      x.d
        .all('inbox')
        .some((e: any) => e.reason === 'delivery_blocked' && String(e.detail?.[0]).startsWith('pr_closed')),
      'the owner is told'
    );
    L.reopenPr(x.root, 1);
    st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.pr, PR(1));
    assert.equal(st.prState, 'open');
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'the same request is described');
    assert.equal(remoteHead(L, x), x.d.deliveryRecord().head, 'and the later work pushed');
  } finally {
    x.cleanup();
  }
});

// A (c): a closed request whose would-be replacement targets another base: it is not adopted (pr_base names it), and nothing is written to
// either. The lookup for a replacement is judged like any other.
test('A (c): a closed request and an open one to another base: neither is written to, pr_base names the open one', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.closePr(x.root, 1);
    L.plantPr(x.root, x.d.deliveryRecord().branch, 'staging');
    const pushed = remoteHead(L, x);
    await laterTask(L, x);
    const st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_base');
    assert.ok(st.blocked.detail[0].includes(PR(2)), st.blocked.detail[0]);
    assert.equal(st.pr, PR(1), 'nothing adopted');
    assert.equal(L.prs(x.root)[1].body, 'opened by hand\n');
    assert.equal(remoteHead(L, x), pushed, 'nothing pushed');
  } finally {
    x.cleanup();
  }
});

// A, a door of the push: with no request on record, an open request from the branch to another base is found before the first push, so
// nothing is pushed into it (0.12.2 pushed the branch first and looked afterwards).
test('A: no request on record and one open from the branch to another base: nothing is pushed into it', async () => {
  const L = await lab2(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    L.plantPr(x.root, x.d.deliveryRecord().branch, 'staging');
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_base');
    assert.equal(remoteHead(L, x), null, 'the branch was not pushed');
  } finally {
    x.cleanup();
  }
});

// A (d): merged with nothing new: no block, the report says merged, and a relay step asks gh nothing. Merged with a later task: pr_merged
// (the later work is pushed to the branch; nothing is written to the merged request and nothing is opened), or an open replacement adopted.
test('A (d): a merged request: nothing new, no block and the report says merged; later work, pr_merged or an open replacement adopted', async () => {
  const L = await lab2();
  let x = await opened(L);
  try {
    // A record in the 0.12.1 shape (no hash of its description, which is therefore behind): merged, it is still never written to.
    const r0 = x.d.deliveryRecord();
    x.d.put('delivery', r0.root, { ...r0, pr: { url: r0.pr.url, bodyFor: r0.pr.bodyFor } });
    const edits = ghOf(L, x, 'edit').length;
    L.mergePr(x.root, 1);
    const st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(ghOf(L, x, 'edit').length, edits, 'not written to');
    assert.equal(st.prBodyBehind, undefined, 'nothing is behind on a merged request');
    assert.equal(x.d.bodyRetryPending(), false, 'and no relay stays for it');
    assert.match(
      reportOf(x)
        .split('\n')
        .find((l: string) => l.startsWith('التسليم')) ?? '',
      /مدموج/,
      'the report says it was merged'
    );
    assert.equal(x.d.deliveryStatus().prState, 'merged');
    const calls = L.ghCalls(x.root).length;
    await x.d.tick(x.adapter, L.opts);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.ghCalls(x.root).length, calls, 'a relay step asks gh nothing');
  } finally {
    x.cleanup();
  }
  x = await opened(L);
  try {
    L.mergePr(x.root, 1);
    const body = L.prs(x.root)[0].body;
    await laterTask(L, x);
    let st = x.d.deliveryStatus();
    assert.equal(st.blocked?.cause, 'pr_merged');
    assert.match(st.blocked.detail[0], new RegExp(`${PR(1).replace(/[./]/g, '\\$&')} was merged`));
    assert.equal(L.prs(x.root)[0].body, body, 'the merged request is not written to');
    assert.equal(ghOf(L, x, 'create').length, 1, 'no second request opened by itself');
    assert.equal(
      remoteHead(L, x),
      x.d.deliveryRecord().head,
      'the later work is on the branch, for a request the owner opens'
    );
    // A stop right after the later work was pushed and before the block was written: the next relay step reads again and blocks.
    const r1 = x.d.deliveryRecord();
    x.d.put('delivery', r1.root, { ...r1, blocked: null });
    await x.d.tick(x.adapter, L.opts);
    assert.equal(
      x.d.deliveryStatus().blocked?.cause,
      'pr_merged',
      'the merged request does not hold the head: read again, blocked again'
    );
    L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
    st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.pr, PR(2));
    assert.equal(L.prs(x.root)[1].body, x.d.prBody());
    assert.equal(L.prs(x.root)[0].body, body);
  } finally {
    x.cleanup();
  }
});

// A (d): a gh that does not give a merged request's head. The request is taken to hold the head only when everything committed had been
// pushed when it was first read merged; later work the engine pushes after that does not make a later reading call it merged.
// v0.12.4 (A) supersedes this (docs/evidence/v0.12.4/test-changes.md): a field missing proves nothing. A merged request whose head gh does
// not give is not called delivered (0.12.3 assumed it held the head when everything had been pushed): pr_unverified, nothing written. With
// the head given again, the same request is judged as any other: later work pushed, pr_merged; an open replacement adopted.
test('A (d): a gh without the merged head: not delivered (pr_unverified, nothing written); with the head given, pr_merged, then a replacement adopted', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.noHeadOid(x.root, true);
    L.mergePr(x.root, 1);
    const body = L.prs(x.root)[0].body;
    let st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_unverified', 'the merged head is not given: not proven delivered');
    assert.match(st.blocked.detail[0], /does not report headRefOid/);
    assert.equal(st.prState, 'merged');
    assert.equal(st.prDelivered, false);
    L.noHeadOid(x.root, false);
    st = await x.d.deliver();
    assert.equal(st.blocked, null, 'given again: delivered');
    assert.equal(st.prDelivered, true);
    await laterTask(L, x);
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_merged');
    assert.equal(L.prs(x.root)[0].body, body);
    st = await x.d.deliver();
    assert.equal(st.blocked?.cause, 'pr_merged', 'read again: still merged without the later work');
    L.plantPr(x.root, x.d.deliveryRecord().branch, 'main');
    st = await x.d.deliver();
    assert.equal(st.blocked, null);
    assert.equal(st.pr, PR(2));
    assert.equal(L.prs(x.root)[1].body, x.d.prBody());
  } finally {
    x.cleanup();
  }
});

// A (e), the review's R7: a gh that does not give the base. A request found by the branch is not adopted; one on record is not written to:
// pr_unverified, saying why, with the exit. 0.12.2 adopted it and replaced its description.
test('A (e): a gh that does not give baseRefName: nothing adopted, nothing written, pr_unverified', async () => {
  const L = await lab2();
  let x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await L.sendWork(x, 'T1', { 'T1.txt': 'T1' });
    L.plantPr(x.root, x.d.deliveryRecord().branch, 'staging');
    L.oldGh(x.root, true);
    await x.d.tick(x.adapter, L.opts);
    await L.sendReview(x, 'T1', true);
    await x.d.tick(x.adapter, L.opts);
    const st = x.d.deliveryStatus();
    assert.equal(st.pr, null, 'not adopted');
    assert.equal(st.blocked?.cause, 'pr_unverified');
    assert.match(st.blocked.detail[0], /does not report the branch it targets.*current gh/);
    assert.equal(L.prs(x.root)[0].body, 'opened by hand\n');
    assert.equal(ghOf(L, x, 'edit').length + ghOf(L, x, 'create').length, 0);
  } finally {
    x.cleanup();
  }
  x = await opened(L);
  try {
    L.oldGh(x.root, true);
    const body = L.prs(x.root)[0].body,
      pushed = remoteHead(L, x);
    await laterTask(L, x);
    assert.equal(x.d.deliveryStatus().blocked?.cause, 'pr_unverified');
    assert.equal(L.prs(x.root)[0].body, body);
    assert.equal(remoteHead(L, x), pushed);
  } finally {
    x.cleanup();
  }
});

// A (f): gh fails at the reading. No write in that step; counted and tried again exactly as a refused description is: at once by deliver, by
// a relay step no sooner than the interval, at most six tries, the relay staying for them, and the report says so (and promises no try
// after the sixth).
test("A (f): a reading that fails writes nothing, is counted with the description's tries and bound, and the report says so", async () => {
  const L = await lab2(),
    D: any = await import('../src/director.ts'),
    x = await opened(L);
  try {
    L.refuseViews(x.root, 100);
    const body = L.prs(x.root)[0].body,
      pushed = remoteHead(L, x);
    await laterTask(L, x);
    assert.equal(L.prs(x.root)[0].body, body);
    assert.equal(remoteHead(L, x), pushed, 'nothing pushed');
    assert.equal(ghOf(L, x, 'edit').length, 0, 'nothing edited');
    let pb = x.d.deliveryStatus().prBodyBehind;
    assert.equal(pb.editFailed, true);
    assert.equal(pb.unread, true);
    assert.equal(pb.tries, 1);
    assert.equal(x.d.deliveryStatus().blocked, null, 'not a block');
    assert.equal(x.d.all('event').filter((e: any) => e.type === 'delivery_pr_not_read').length, 1);
    assert.equal(x.d.bodyRetryPending(), true, 'the relay stays');
    // v0.12.4 (A): a reading is now a `gh pr list` of the branch.
    const views = () => ghOf(L, x, 'list').length;
    let v = views();
    await x.d.tick(x.adapter, L.opts);
    assert.equal(views(), v, 'inside the interval a relay step asks nothing');
    let t = Date.now();
    for (let i = 2; i <= 6; i++) {
      t += D.BODY_RETRY_MS;
      x.d.now = () => t;
      await x.d.tick(x.adapter, L.opts);
      assert.equal(views(), ++v, `try ${i}`);
    }
    pb = x.d.deliveryStatus().prBodyBehind;
    assert.equal(pb.tries, 6);
    assert.equal(pb.nextTry, undefined);
    assert.equal(x.d.bodyRetryPending(), false, 'the relay may end');
    t += D.BODY_RETRY_MS * 3;
    await x.d.tick(x.adapter, L.opts);
    assert.equal(views(), v, 'no seventh try by itself');
    const line =
      reportOf(x)
        .split('\n')
        .find((l: string) => l.includes('وصف طلب الدمج')) ?? '';
    assert.match(line, /تعذّرت قراءة طلب الدمج/);
    assert.match(line, /لن تُعاد المحاولة تلقائيًا/);
    await x.d.deliver();
    assert.equal(views(), v + 1, 'deliver tries at once');
    assert.equal(ghOf(L, x, 'edit').length, 0);
    L.refuseViews(x.root, 0);
    const st = await x.d.deliver();
    assert.equal(st.prBodyBehind, undefined);
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
    assert.equal(remoteHead(L, x), x.d.deliveryRecord().head);
  } finally {
    x.cleanup();
  }
});

// A (lead, second verification): a reading that failed when nothing was owed is shown to the owner and is not a refused try of any text
// (the tries belong to a text that is owed); and the next good reading takes it off the record, so the report stops saying the request
// could not be read once it was read.
test('A (lead): a failed reading at a deliver with nothing owed is shown, not counted as a try, and cleared by the next good reading', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    L.refuseViews(x.root, 100);
    let st = await x.d.deliver();
    assert.ok(st.prUnread, 'the failed reading is shown');
    assert.equal(st.prBodyBehind, undefined, 'nothing is behind');
    assert.equal(st.blocked, null);
    const pr = x.d.deliveryRecord().pr;
    assert.equal(pr.bodyTries, undefined, 'not a try: nothing was owed');
    assert.equal(pr.bodyFailedHash, undefined);
    assert.match(reportOf(x), /تعذّرت قراءة طلب الدمج/);
    L.refuseViews(x.root, 0);
    st = await x.d.deliver();
    assert.equal(st.prUnread, undefined, 'a good reading takes the failed one off');
    assert.equal(x.d.deliveryRecord().pr.unread, undefined);
    assert.doesNotMatch(reportOf(x), /تعذّرت قراءة طلب الدمج/);
    assert.equal(st.prState, 'open');
  } finally {
    x.cleanup();
  }
});

// A, what stays (and the cost): a request as approved is written exactly as in 0.12.2 (pushed, its description the plan's), with one reading
// before the write; a relay step with nothing to write asks gh nothing; every explicit deliver reads it once.
test('A: one reading before a write, one at each deliver, none on a relay step with nothing to write; the write is as in 0.12.2', async () => {
  const L = await lab2(),
    x = await opened(L);
  try {
    let n = L.ghCalls(x.root).length;
    await x.d.tick(x.adapter, L.opts);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(L.ghCalls(x.root).length, n, 'nothing to write: no gh call');
    // v0.12.4 (A): the reading is one `gh pr list --head` (the recorded request is in it, so it is not read by its address).
    await x.d.deliver();
    let calls = L.ghCalls(x.root).slice(n);
    assert.deepEqual(
      calls.map((c: string[]) => c.slice(0, 3)),
      [['pr', 'list', '--head']],
      'deliver reads once'
    );
    n = L.ghCalls(x.root).length;
    await laterTask(L, x);
    calls = L.ghCalls(x.root).slice(n);
    assert.deepEqual(
      calls.map((c: string[]) => c.slice(0, 3)),
      [
        ['pr', 'list', '--head'],
        ['pr', 'edit', PR(1)]
      ],
      'one reading, then the write'
    );
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
    assert.equal(remoteHead(L, x), x.d.deliveryRecord().head);
    const pr = x.d.deliveryRecord().pr;
    assert.equal(pr.state, 'OPEN');
    assert.equal(pr.base, 'main');
    assert.ok(pr.readAt, 'the time it was read is on record');
    n = L.ghCalls(x.root).length;
    for (let i = 0; i < 3; i++) await x.d.tick(x.adapter, L.opts);
    assert.equal(L.ghCalls(x.root).length, n);
  } finally {
    x.cleanup();
  }
});

// ------------------------------------------------------------------ B: a command that waited does not write during an upgrade
/** A copy of the package outside the tree (src, bin, templates, skills, docs/install, package.json), so a test can add `.upgrading`. */
function packageCopy() {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0123-pkg-'))),
    pkg = join(dir, 'project-director');
  for (const p of ['src', 'bin', 'templates', 'skills', 'package.json', join('docs', 'install')])
    cpSync(join(ROOT, p), join(pkg, p), { recursive: true });
  const pj = join(pkg, 'package.json'),
    orig = readFileSync(pj, 'utf8');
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
    },
    setVersion: (v: string) => {
      writeFileSync(pj + '.tmp', JSON.stringify({ ...JSON.parse(orig), version: v }, null, 2));
      renameSync(pj + '.tmp', pj);
    }
  };
}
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
/**
 * A program that runs `real`; once armed, when called with `when` (its second argument, or its first two), it first touches GATE/waiting
 * and waits for GATE/go. Unarmed it only passes through, so the commands that prepare a test are not held.
 */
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
const until = async (what: () => boolean, ms = 20000) => {
  const t = Date.now();
  while (!what()) {
    if (Date.now() - t > ms) throw new Error('timed out waiting');
    await new Promise(r => setTimeout(r, 25));
  }
};
/** The lines a command wrote that are its own (the runtime may add a warning of its own on stderr). */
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
/** A manager made by the command line of a package copy (no record yet). */
function managerOf(p: { bin: string }) {
  const l = lab();
  assert.equal(l.run(p.bin, 'new', '--dir', l.mgr).status, 0);
  return { l, state: join(l.mgr, 'instance', 'state.sqlite') };
}

// B, the review's R4: a manager with no record when the upgrade began; `adopt` waits for T3; the mark is written and the holder runs (HELD 0);
// the reply arrives: adopt exits 3 with one sentence, and no record exists (state.sqlite, nor its folder).
test('B: an adopt that waited for T3 while the install marked the package and held the records exits 3 and creates no record', async () => {
  const p = packageCopy(),
    { l, state } = managerOf(p),
    t3 = gated(l.root, 't3-slow', join(l.root, 't3'), 'show');
  let holder: any = null;
  try {
    rmSync(dirname(state), { recursive: true }); // instance/, made empty by `new`: adopt makes it again when it creates the record
    const run = spawn(
      join(l.mgr, 'director'),
      ['adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M'],
      { env: { ...process.env, T3_BIN: t3.bin, FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' } }
    );
    const done = exited(run);
    await until(t3.waiting);
    holder = spawn(process.execPath, [join(p.pkg, 'docs', 'install', 'preinstall-check.mjs'), '--hold', l.mgr], {
      stdio: ['pipe', 'pipe', 'pipe']
    });
    let heard = '';
    holder.stdout.on('data', (b: any) => {
      heard += b;
    });
    await until(() => /HELD /.test(heard));
    assert.match(heard, /HELD 0/);
    p.mark(holder.pid);
    t3.go();
    const r = await done;
    assert.equal(r.code, 3, r.err);
    assert.equal(said(r.err).length, 1, `one sentence: ${r.err}`);
    assert.match(said(r.err)[0], /^director: Project Director is being upgraded to 0\.12\.9/);
    assert.ok(!existsSync(state), 'no record was created');
    assert.ok(!existsSync(dirname(state)), 'nor its folder');
  } finally {
    holder?.kill('SIGTERM');
    l.cleanup();
    p.cleanup();
  }
});

/** A git repository with an origin, in the lab's project folder, so a plan can name pull-request delivery. */
function gitProject(l: any) {
  const g = (cwd: string, ...a: string[]) =>
    spawnSync('git', a, {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, GIT_CONFIG_GLOBAL: join(l.root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' }
    });
  writeFileSync(join(l.root, 'gitconfig'), '');
  const bare = join(l.root, 'origin.git');
  g(l.root, 'init', '-q', '--bare', '-b', 'main', bare);
  g(l.project, 'init', '-q', '-b', 'main');
  g(l.project, 'config', 'user.name', 'Owner');
  g(l.project, 'config', 'user.email', 'owner@example.invalid');
  g(l.project, 'add', '-A');
  g(l.project, 'commit', '-q', '-m', 'initial');
  g(l.project, 'remote', 'add', 'origin', bare);
  g(l.project, 'push', '-q', 'origin', 'main');
  g(l.project, 'fetch', '-q', 'origin');
  return { GIT_CONFIG_GLOBAL: join(l.root, 'gitconfig'), GIT_CONFIG_NOSYSTEM: '1' };
}
// B: approve that started before the mark (its delivery check waits for gh) and writes after it is refused (exit 3) and records nothing.
test('B: an approve that started before the mark and writes after it is refused with exit 3 and records nothing', async () => {
  const p = packageCopy(),
    { l, state } = managerOf(p);
  try {
    const genv = gitProject(l),
      gh = join(l.root, 'gh-real');
    writeFileSync(gh, '#!/bin/sh\necho "github.com: Logged in"\nexit 0\n');
    chmodSync(gh, 0o755);
    const slow = gated(l.root, 'gh-slow', gh, 'auth status', false),
      env = {
        ...process.env,
        ...genv,
        T3_BIN: join(l.root, 't3'),
        FAKE_T3_WORLD: l.world,
        DIRECTOR_NO_RELAY: '1',
        DIRECTOR_GH: slow.bin
      };
    const d = (...a: string[]) => spawnSync(join(l.mgr, 'director'), a, { encoding: 'utf8', env });
    assert.equal(d('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status, 0);
    writeFileSync(
      join(l.mgr, 'plans', 'p.json'),
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        delivery: { mode: 'pr', base: 'main' },
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    const hash = d('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
    assert.match(hash, /^[0-9a-f]{64}$/);
    const before = rows(state);
    slow.arm();
    const run = spawn(join(l.mgr, 'director'), ['approve', '--hash', hash, '--owner-said', 'موافق'], { env }),
      done = exited(run);
    await until(slow.waiting);
    p.mark(process.pid);
    slow.go();
    const r = await done;
    assert.equal(r.code, 3, r.err);
    assert.equal(said(r.err).length, 1, r.err);
    assert.match(said(r.err)[0], /being upgraded to 0\.12\.9/);
    assert.equal(rows(state), before, 'nothing was recorded: the plan is not approved');
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// B, what stays (a guard; it passes on 0.12.2 too): a dispatch that holds the record when the mark appears finishes and records its send.
// Refusing it in the middle would turn the install into an unrecorded send.
test('B (guard): a dispatch that holds the record when the mark appears finishes and records its send', async () => {
  const p = packageCopy(),
    { l, state } = managerOf(p),
    slow = gated(l.root, 't3-send', join(l.root, 't3'), 'send');
  try {
    const env = { ...process.env, T3_BIN: slow.bin, FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
      d = (...a: string[]) => spawnSync(join(l.mgr, 'director'), a, { encoding: 'utf8', env });
    assert.equal(d('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status, 0);
    writeFileSync(
      join(l.mgr, 'plans', 'p.json'),
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    assert.equal(
      d('approve', '--hash', d('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim(), '--owner-said', 'موافق')
        .status,
      0
    );
    const run = spawn(join(l.mgr, 'director'), ['dispatch', '--task', 'T1'], { env }),
      done = exited(run);
    await until(slow.waiting);
    p.mark(process.pid);
    slow.go();
    const r = await done;
    assert.equal(r.code, 0, r.err);
    assert.match(r.out, /"attemptId"/);
    const x = new Director(state, { readOnly: true });
    try {
      assert.equal(x.all('attempt').length, 1, 'the send is recorded');
      assert.equal(x.all('attempt')[0].state, 'running');
    } finally {
      x.close();
    }
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// B: the taking of the record checks the mark as well as the version; the refusal exits 3 with one sentence on that path too (0.12.2: the
// mark was read only when a command started, and a refusal at the lease exited 1).
test('B: a command waiting for a busy record is refused at the taking of it, for the mark and for the version, exit 3, nothing recorded', async () => {
  for (const how of ['mark', 'version']) {
    const p = packageCopy(),
      { l, state } = managerOf(p);
    try {
      const env = { ...process.env, T3_BIN: join(l.root, 't3'), FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
        d = (...a: string[]) => spawnSync(join(l.mgr, 'director'), a, { encoding: 'utf8', env });
      assert.equal(
        d('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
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
      assert.equal(
        d(
          'approve',
          '--hash',
          d('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim(),
          '--owner-said',
          'موافق'
        ).status,
        0
      );
      const holder = new Director(state);
      holder.db
        .prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)')
        .run(process.pid, 'held-by-the-test');
      holder.close();
      const before = rows(state),
        run = spawn(join(l.mgr, 'director'), ['dispatch', '--task', 'T1'], { env }),
        done = exited(run);
      await new Promise(r => setTimeout(r, 1500));
      if (how === 'mark') p.mark(process.pid);
      else p.setVersion('9.9.9');
      const free = new Director(state);
      free.db.prepare('DELETE FROM lease WHERE token=?').run('held-by-the-test');
      free.close();
      const r = await done;
      assert.equal(r.code, 3, `${how}: ${r.err}`);
      assert.match(
        r.err,
        how === 'mark' ? /being upgraded to 0\.12\.9/ : /upgraded from .* to 9\.9\.9 while this process ran/
      );
      assert.equal(said(r.err).length, 1, r.err);
      assert.equal(
        rows(state).replace(/\[\{"id":1[^\]]*\]$/, '[]'),
        before.replace(/\[\{"id":1[^\]]*\]$/, '[]'),
        'nothing was recorded'
      );
    } finally {
      l.cleanup();
      p.cleanup();
    }
  }
});

// B, in the engine: a command that writes without the lease is checked once, before its first write: refused while marked (nothing
// written, for approve and for a team change), and not stopped between its transactions once its first write passed.
// v0.12.4 (B) supersedes the middle of this test (docs/evidence/v0.12.4/test-changes.md): every transaction outside the lease is checked,
// not only a command's first, so a write after the mark is refused even when an earlier write of the same command passed.
test('B: the first write of a command outside the lease is checked; v0.12.4: so is every later one, after the mark', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    const h = f.d.setPlan(plan(1)),
      state = f.d.file;
    f.d.close();
    const live = { pid: process.pid, target: '0.12.9' };
    let d: any = new Director(state);
    f.d = d;
    d.upgradeMark = () => live;
    const before = rows(state);
    assert.throws(
      () => d.approve(h),
      (e: any) => e.upgraded && /being upgraded to 0\.12\.9/.test(e.message)
    );
    assert.throws(
      () => d.setTeam({ coordinator: 'x' }, 'the owner said so'),
      (e: any) => e.upgraded
    );
    assert.equal(rows(state), before, 'nothing was written');
    d.close();
    // v0.12.4: a command whose first write passed is checked again at its next transaction: the mark that appeared since refuses it.
    d = new Director(state);
    f.d = d;
    d.upgradeMark = () => null;
    d.setTeam({ coordinator: 'x' }, 'the owner said so');
    d.upgradeMark = () => live;
    const after = rows(state);
    assert.throws(
      () => d.approve(h),
      (e: any) => e.upgraded
    );
    assert.equal(d.get('control').approved, null);
    assert.equal(rows(state), after);
    // A new record is a write: not created while marked.
    const fresh = join(dirname(state), 'other', 'state.sqlite');
    const O: any = await import('../src/director.ts');
    const was = O.Director.prototype.upgradeCheck;
    O.Director.prototype.upgradeCheck = function () {
      throw new O.Upgraded('marked');
    };
    try {
      assert.throws(() => new Director(fresh), /marked/);
    } finally {
      O.Director.prototype.upgradeCheck = was;
    }
    assert.ok(!existsSync(fresh) && !existsSync(dirname(fresh)), 'no record and no folder');
  } finally {
    f.cleanup();
  }
});

// B (lead, second verification): the first write outside the lease is checked for the version too, not only for the mark. A command that
// started before the install and writes after it has finished (the mark is gone, the package is the new version) must not write with the
// old code.
test('B (lead): the first write of a command outside the lease is refused when the package changed version, with no mark there', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    const h = f.d.setPlan(plan(1)),
      state = f.d.file;
    f.d.close();
    const d: any = new Director(state);
    f.d = d;
    d.upgradeMark = () => null;
    d.diskVersion = () => '9.9.9';
    const before = rows(state);
    assert.throws(
      () => d.approve(h),
      (e: any) => e.upgraded && /was upgraded from .* to 9\.9\.9 while this process ran/.test(e.message)
    );
    assert.equal(rows(state), before, 'nothing was written');
    d.diskVersion = () => null;
    assert.throws(
      () => d.approve(h),
      (e: any) => e.upgraded && /is being replaced/.test(e.message)
    );
    assert.equal(rows(state), before);
  } finally {
    f.cleanup();
  }
});

// B: the taking of the record (lease) checks the mark, in the engine: a dispatch and a relay tick are refused and nothing is recorded.
test('B: lease() refuses while the package is marked; nothing is taken, written or sent', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const state = f.d.file;
    (f.d as any).upgradeMark = () => ({ pid: process.pid, target: '0.12.9' });
    const before = rows(state);
    await assert.rejects(
      f.d.dispatch('T1', null, f.adapter),
      (e: any) => e.upgraded && /being upgraded to 0\.12\.9/.test(e.message)
    );
    await assert.rejects(f.d.tick(f.adapter, { collect: true, notify: 'none' }), (e: any) => e.upgraded);
    assert.equal(rows(state), before);
    assert.equal(f.adapter.sends.length, 0);
  } finally {
    f.cleanup();
  }
});

// B: the relay checks before it sends the owner a notice, not only when it records it: a notice is never sent and left unrecorded. Here the
// mark appears while the relay's tick holds the record (waiting for T3); the tick finishes (it held the record) and raises a notice for the
// owner; the relay then refuses (exit 3) without running the owner's notification command.
test('B: once the package is marked the relay sends the owner no notice, and ends with exit 3', async () => {
  const p = packageCopy(),
    { l, state } = managerOf(p),
    slow = gated(l.root, 't3-show', join(l.root, 't3'), 'show', false);
  try {
    const env = { ...process.env, T3_BIN: slow.bin, FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
      d = (e: any, ...a: string[]) =>
        spawnSync(join(l.mgr, 'director'), a, { encoding: 'utf8', env: { ...env, ...e } });
    assert.equal(
      d({}, 'adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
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
    assert.equal(
      d(
        {},
        'approve',
        '--hash',
        d({}, 'plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim(),
        '--owner-said',
        'موافق'
      ).status,
      0
    );
    const heard = join(l.root, 'heard.txt'),
      teller = join(l.root, 'tell.js');
    writeFileSync(teller, `require('fs').appendFileSync(${JSON.stringify(heard)}, 'told\\n')`);
    assert.equal(
      d({}, 'notify', '--on', '--command', JSON.stringify([process.execPath, teller]), '--owner-said', 'نبهني').status,
      0
    );
    assert.equal(
      d({ FAKE_T3_QUESTION: '1' }, 'dispatch', '--task', 'T1').status,
      0,
      'the run waits on a question for the owner'
    );
    slow.arm();
    const run = spawn(join(l.mgr, 'director'), ['watch', '--ticks', '1', '--interval', '1'], { env }),
      done = exited(run);
    await until(slow.waiting);
    p.mark(process.pid);
    slow.go();
    const r = await done;
    assert.equal(r.code, 3, r.err);
    assert.equal(said(r.err).length, 1, r.err);
    assert.match(said(r.err)[0], /being upgraded to 0\.12\.9/);
    assert.ok(!existsSync(heard), "the owner's notification command was not run");
    const x = new Director(state, { readOnly: true });
    try {
      assert.ok(
        x.all('inbox').some((e: any) => e.reason === 'input_required'),
        'the notice is on record, still owed'
      );
    } finally {
      x.close();
    }
  } finally {
    l.cleanup();
    p.cleanup();
  }
});

// ------------------------------------------------------------------ C: the map compares content where it has no earlier look
const idOf = (about: string, note: string) => sha(about + '\n' + note).slice(0, 12);
const mapPart = (prompt: string) => /\n<project_map>\n([\s\S]*?)\n<\/project_map>\n/.exec(prompt)?.[1] ?? '';
const contractOf = (prompt: string) => {
  const l = prompt.split('\n');
  return JSON.parse(l[l.indexOf('<task>') + 1]);
};
const putIn = (dir: string, p: string, c: string | Buffer) => {
  mkdirSync(dirname(join(dir, p)), { recursive: true });
  writeFileSync(join(dir, p), c);
};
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
      findings: [],
      ...extra
    });
    await collect();
    return a;
  };
  return { f, wt, work, review };
}

// C, the review's R5: a file of the same size and the same modification time in two worktrees, with other content; a note learned in one.
// The executor in the other receives it marked as changed, read in that executor's own prompt. In its own folder it stays the same.
test('C: same size and time in another folder is not the same: the executor there gets the note marked changed', async () => {
  const { f, wt, work, review } = await wtFixture(3);
  try {
    const about = 'src/conf.js',
      note = 'Configuration is read once in src/conf.js at start.',
      id = idOf(about, note),
      when = new Date(1_700_000_000_000);
    putIn(wt, about, 'AAAA\n');
    putIn(f.project, about, 'BBBB\n');
    utimesSync(join(wt, about), when, when);
    utimesSync(join(f.project, about), when, when);
    await work('T1', 'wworker', { learned: [{ about, note }] });
    await review('T1', 'wreview', true);
    const e = f.d.get('map', id);
    assert.equal(e.learnedIn, wt);
    assert.equal(e.sha256, sha('AAAA\n'));
    const a = await f.d.dispatch('T2', 'worker', f.adapter),
      line =
        mapPart(a.prompt)
          .split('\n')
          .find((l: string) => l.includes(id)) ?? '';
    assert.match(line, /its file changed since this note was learned/, `the executor in the project folder: ${line}`);
    f.adapter.finish(f.d.get('attempt', a.id), {
      taskId: 'T2',
      attemptId: a.id,
      status: 'reported_done',
      summary: 'did it'
    });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    await review('T2', 'review', true);
    const b = await f.d.dispatch('T3', 'wworker', f.adapter),
      own =
        mapPart(b.prompt)
          .split('\n')
          .find((l: string) => l.includes(id)) ?? '';
    assert.ok(own && !/changed/.test(own), `in the folder it was learned in it is the same: ${own}`);
  } finally {
    f.cleanup();
  }
});

// C, what stays (a guard; it passes on 0.12.2 too): in the folder an entry was learned in, the same size and time are taken as the same
// without reading the file, so a send does not hash every entry. Shown by a change that keeps both: there it is not seen.
test('C (guard): in the folder it was learned in, the same size and time are taken as the same without hashing', async () => {
  const { f, work, review } = await wtFixture(2);
  try {
    const about = 'src/conf.js',
      note = 'Configuration is read once in src/conf.js at start.',
      id = idOf(about, note),
      when = new Date(1_700_000_000_000);
    putIn(f.project, about, 'AAAA\n');
    utimesSync(join(f.project, about), when, when);
    await work('T1', 'worker', { learned: [{ about, note }] });
    await review('T1', 'review', true);
    assert.equal(f.d.get('map', id).learnedIn, undefined);
    putIn(f.project, about, 'CCCC\n');
    utimesSync(join(f.project, about), when, when);
    const a = await f.d.dispatch('T2', 'worker', f.adapter),
      line =
        mapPart(a.prompt)
          .split('\n')
          .find((l: string) => l.includes(id)) ?? '';
    assert.ok(line && !/changed/.test(line), `not hashed in its own folder: ${line}`);
  } finally {
    f.cleanup();
  }
});

// ------------------------------------------------------------------ D: every rejection of a note that was shown is applied
// D, the review's R6: 55 notes shown to a reviewer and rejected with a reason: none is left, and none is sent to the next task. What is
// not applied (an id not shown, an item without a reason) is counted in one event.
test('D: 55 notes shown and rejected: none left and none sent on; what is not applied is counted', async () => {
  const { f, work, review } = await wtFixture(2);
  try {
    putIn(f.project, 'a.js', 'a\n');
    const at = new Date().toISOString(),
      ids: string[] = [];
    for (let i = 0; i < 55; i++) {
      const note = `n${String(i).padStart(2, '0')}`,
        id = idOf('a.js', note);
      ids.push(id);
      f.d.put('map', id, {
        id,
        about: 'a.js',
        note,
        kind: 'file',
        sha256: sha('a\n'),
        size: 2,
        mtimeMs: 0,
        task: 'S',
        plan: 'seed',
        attempt: 'seed',
        learnedAt: at,
        confirmedAt: at,
        verified: 'reviewed',
        count: 1
      });
    }
    const w = await work('T1', 'worker');
    assert.equal(f.d.get('attempt', w.id).map.length, 55, 'all 55 were sent to the worker');
    const mapWrong = [
      ...ids.map(id => ({ id, why: 'a.js says otherwise' })),
      { id: 'aaaaaaaaaaaa', why: 'not shown' },
      { id: ids[0] },
      'junk'
    ];
    const rv = await review('T1', 'review', true, { mapWrong });
    assert.equal(f.d.get('attempt', rv.id).map.length, 55, 'all 55 were shown to the reviewer');
    assert.equal(f.d.all('map').length, 0, 'none is left');
    assert.equal(f.d.all('event').filter((e: any) => e.type === 'map_entry_removed' && e.by === 'reviewer').length, 55);
    const ev = f.d.all('event').find((e: any) => e.type === 'map_wrong_not_applied');
    assert.deepEqual([ev?.notShown, ev?.malformed], [1, 2]);
    const next = await f.d.dispatch('T2', 'worker', f.adapter);
    assert.equal(mapPart(next.prompt), '', 'none is sent to the next task');
  } finally {
    f.cleanup();
  }
});

// D: the report's line of a task that shows five of its details says how many more there are, and where to read them.
test('D: a task line that shows five details says how many more there are', async () => {
  const { fixture, plan } = await import('./helpers.ts'),
    f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    const t = f.d.task('T1');
    f.d.saveTask({
      ...t,
      state: 'awaiting_owner',
      reason: 'unattributed',
      quiescent: true,
      detail: Array.from({ length: 8 }, (_, i) => `p${i}.js`)
    });
    f.d.close();
    const r = cli(join(f.root, 'state.sqlite'), 'report');
    f.d = new Director(join(f.root, 'state.sqlite'));
    const line = r.stdout.split('\n').find((l: string) => l.startsWith('T1:')) ?? '';
    assert.match(line, /p4\.js، و3 أخرى ← \.\/director brief --task T1/, line);
    assert.doesNotMatch(line, /p5\.js/);
  } finally {
    f.cleanup();
  }
});
