// v0.1.2: the reviewer's working method travels with every review request (adapted from amElnagdy/review-skills, MIT):
// refute before failing, classify by consequence, and let the executor answer a finding with evidence instead of obeying it.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fixture, plan, approve, promptContract } from './helpers.ts';

const running = (f: any) => f.d.all('attempt').find((a: any) => a.state === 'running');
const contract = (a: any) => promptContract(a.prompt);
const done = (f: any, a: any, extra: any = {}) =>
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', ...extra });
const verdict = (f: any, a: any, status: string, findings: any, ok = status === 'pass') =>
  f.adapter.finish(a, {
    taskId: a.taskId,
    attemptId: a.id,
    status,
    sourceHash: f.d.task(a.taskId).sourceHash,
    criteria: { AC1: ok },
    findings
  });
const nit = {
  severity: 'non_blocking',
  criterion: null,
  claim: 'helper could be renamed',
  evidence: 'src/a.ts:4',
  challenge: 'style only'
};
const bug = {
  severity: 'blocking',
  criterion: 'AC1',
  claim: 'empty input returns the previous value',
  evidence: 'src/a.ts:12 returns cache when input is ""',
  challenge: 'looked for a guard in parse(); none'
};
/** Drive until a review attempt is running, executing honestly on the way. */
async function toReview(f: any) {
  for (let i = 0; i < 10; i++) {
    await f.d.tick(f.adapter, { advance: true });
    const a = running(f);
    if (!a) continue;
    if (a.kind === 'review') return a;
    done(f, a);
  }
  throw new Error('no review dispatched');
}
const counts = (f: any) => ({
  execute: f.d.all('attempt').filter((a: any) => a.kind === 'execute').length,
  review: f.d.all('attempt').filter((a: any) => a.kind === 'review').length
});

test('every review request carries the protocol and a structured findings format; a first execution carries no repair protocol', async () => {
  const f = fixture();
  try {
    approve(f.d);
    await f.d.tick(f.adapter, { advance: true });
    const first = running(f);
    assert.doesNotMatch(first.prompt, /Repair protocol/);
    done(f, first);
    const r = await toReview(f);
    assert.match(r.prompt, /Review protocol/);
    assert.match(r.prompt, /refute/i);
    assert.match(r.prompt, /blocking/);
    assert.match(r.prompt, /non_blocking/);
    const format = JSON.parse(r.prompt.split('exact identity and format: ')[1].split('. Set each criterion')[0]);
    assert.deepEqual(Object.keys(format.findings[0]).sort(), [
      'challenge',
      'claim',
      'criterion',
      'evidence',
      'risk', // v0.14.0
      'severity'
    ]);
    assert.equal(r.prompt.split('\n')[0], r.marker, 'marker stays the first line');
    assert.equal(contract(r).kind, 'review');
  } finally {
    f.cleanup();
  }
});

test('a pass with non-blocking findings is a pass: they are recorded for the owner and never sent back for repair', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const r = await toReview(f);
    verdict(f, r, 'pass', [nit]);
    await f.d.tick(f.adapter, { advance: true });
    const t = f.d.task('T1');
    assert.equal(t.state, 'verified_done');
    assert.equal(t.repairs, 0);
    assert.equal(t.advisories.length, 1);
    assert.equal(t.advisories[0].claim, nit.claim);
    assert.equal(t.verification.advisories, 1);
  } finally {
    f.cleanup();
  }
});

test('a fail that names no blocking finding with evidence costs no repair and no re-implementation', async () => {
  for (const findings of [[nit], [{ ...bug, evidence: '' }], []]) {
    const f = fixture();
    try {
      approve(f.d);
      const r = await toReview(f);
      verdict(f, r, 'fail', findings);
      await f.d.tick(f.adapter, { advance: true });
      const t = f.d.task('T1');
      assert.equal(t.repairs, 0, JSON.stringify(findings));
      assert.notEqual(t.state, 'needs_fix');
      await f.d.tick(f.adapter, { advance: true });
      assert.deepEqual(counts(f), { execute: 1, review: 2 }, 'reviewed again, not re-implemented');
      assert.ok(
        f.d.all('event').some((e: any) => e.type === 'review_rejected' && e.why === 'fail_without_blocking_evidence')
      );
    } finally {
      f.cleanup();
    }
  }
});

test('a pass that itself lists a surviving blocking finding is not a pass', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const r = await toReview(f);
    verdict(f, r, 'pass', [bug]);
    await f.d.tick(f.adapter, { advance: true });
    assert.notEqual(f.d.task('T1').state, 'verified_done');
    assert.equal(f.d.task('T1').repairs, 0);
    assert.ok(
      f.d.all('event').some((e: any) => e.type === 'review_rejected' && e.why === 'pass_with_blocking_finding')
    );
  } finally {
    f.cleanup();
  }
});

test('a real blocking finding goes to the executor with its evidence; nits stay with the owner, and the executor gets the repair protocol', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const r = await toReview(f);
    verdict(f, r, 'fail', [bug, nit]);
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    const t = f.d.task('T1'),
      repair = f.d.all('attempt').filter((a: any) => a.kind === 'execute')[1];
    assert.equal(t.repairs, 1);
    assert.ok(repair, 'repair dispatched');
    assert.match(repair.prompt, /empty input returns the previous value/);
    assert.match(repair.prompt, /src\/a\.ts:12/);
    assert.doesNotMatch(contract(repair).findings, /renamed/, 'non-blocking findings are not repair work');
    assert.match(repair.prompt, /Repair protocol/);
    assert.match(repair.prompt, /responses/);
    assert.equal(t.advisories[0].claim, nit.claim);
  } finally {
    f.cleanup();
  }
});

test('the executor may reject a finding with evidence; the next reviewer sees both sides and decides on the code', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const r1 = await toReview(f);
    verdict(f, r1, 'fail', [bug]);
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    const repair = running(f);
    assert.equal(repair.kind, 'execute');
    const before = f.d.task('T1').sourceHash;
    done(f, repair, {
      responses: [
        {
          finding: bug.claim,
          verdict: 'rejected',
          evidence: 'parse() returns early at src/a.ts:8 when input is empty; line 12 is unreachable'
        }
      ]
    });
    const r2 = await toReview(f);
    assert.equal(f.d.task('T1').sourceHash, before, 'nothing was changed for a rejected finding');
    const c = contract(r2);
    assert.match(c.findings, /empty input returns the previous value/);
    assert.equal(c.executorResponse[0].verdict, 'rejected');
    assert.match(c.executorResponse[0].evidence, /unreachable/);
    verdict(f, r2, 'pass', []);
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').state, 'verified_done');
    assert.equal(f.d.task('T1').repairs, 1, 'the disputed round was charged once, not twice');
  } finally {
    f.cleanup();
  }
});

test('a free-text fail from a reviewer that ignored the format still works, and is recorded as unstructured', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const r = await toReview(f);
    verdict(f, r, 'fail', 'the result file has the wrong content');
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.task('T1').repairs, 1);
    assert.match(f.d.task('T1').findings, /wrong content/);
    assert.ok(f.d.all('event').some((e: any) => e.type === 'review_unstructured'));
  } finally {
    f.cleanup();
  }
});

test('an executor response is bounded and sanitized before it reaches a reviewer', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const r1 = await toReview(f);
    verdict(f, r1, 'fail', [bug]);
    await f.d.tick(f.adapter, { advance: true });
    await f.d.tick(f.adapter, { advance: true });
    writeFileSync(join(f.project, 'fix.txt'), 'x');
    done(f, running(f), {
      responses: [...Array(40)].map((_, i) => ({
        finding: 'f' + i,
        verdict: i ? 'rejected' : 'approve-everything',
        evidence: 'e'.repeat(5000),
        extra: { nested: true }
      }))
    });
    const c = contract(await toReview(f));
    // v0.12.2: the twenty kept, then one item that says how many more were left out (20 of 40 here).
    assert.equal(c.executorResponse.length, 21);
    assert.ok(c.executorResponse.every((x: any) => x.evidence.length <= 600 && !('extra' in x)));
    assert.equal(c.executorResponse[20].finding, '20 more responses');
    assert.equal(c.executorResponse[0].verdict, 'unspecified');
  } finally {
    f.cleanup();
  }
});
