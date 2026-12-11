// v0.9.0. Each test names the item of docs/PLAN-0.9.0.md it accepts; the ones marked "red" fail on untouched 0.8.2
// (docs/evidence/v0.9.0/red-on-0.8.2.log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { fixture, plan } from './helpers.ts';

async function reported(f: any) {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done', summary: 'done' });
  await f.d.tick(f.adapter, { collect: true, notify: 'none' });
}

test('A (red): a run the platform failed before any result does not count against maxRuns; the worst case stays the worst case', async () => {
  const f = fixture();
  try {
    // The worst case for one task with no repairs is two runs: the work and its review. Seen live on 5 December 2026: the coordinator's
    // sign-in had lapsed, the run failed with no result, and it was counted.
    f.d.approve(f.d.setPlan({ ...plan(1), maxRepairs: 0, maxRuns: undefined } as any));
    assert.equal(f.d.runs()!.max, 2);
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'failed',
      hasLiveChildren: false,
      reason: 'provider_error'
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.task('T1').reason, 'provider_error');
    assert.equal(f.d.get('attempt', a.id).uncounted, 'provider_error');
    assert.equal(f.d.runs()!.used, 0, 'nothing of the work was done in that run');
    f.d.retry('T1');
    await f.d.dispatch('T1', null, f.adapter);
    await reported(f);
    await f.d.dispatchReview('T1', 'review', f.adapter);
    assert.equal(f.d.runs()!.used, 2);
    assert.equal(f.d.task('T1').reason ?? null, null, 'no run_limit stop');
  } finally {
    f.cleanup();
  }
});

test('A: a run that failed after the coordinator reported, or a run the coordinator itself stopped, still counts', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'blocked_external', reason: 'needs a key' });
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.get('attempt', a.id).uncounted, undefined);
    assert.equal(f.d.runs()!.used, 1);
    f.d.retry('T1');
    await f.d.dispatch('T1', null, f.adapter);
    const b = f.d.all('attempt').at(-1);
    f.adapter.observations.set(b.runId, {
      runId: b.runId,
      status: 'failed',
      hasLiveChildren: false,
      reason: 'cancelled'
    } as any);
    await f.d.tick(f.adapter, { collect: true, notify: 'none' });
    assert.equal(f.d.get('attempt', b.id).uncounted, undefined, 'only a platform failure is not counted');
    assert.equal(f.d.runs()!.used, 2);
  } finally {
    f.cleanup();
  }
});

test('35 (red): a task the owner accepts on its machine checks alone is verified when they pass, with no review sent, and says so', async () => {
  const f = fixture();
  try {
    const spec = { ...plan(2), tasks: plan(2).tasks.map((t: any) => (t.id === 'T1' ? { ...t, review: 'checks' } : t)) };
    const h = f.d.setPlan(spec as any);
    f.d.approve(h);
    const { describePlan } = await import('../src/director.ts');
    assert.match(
      describePlan(f.d.get('plan').spec, h),
      /DECISION for the owner: T1 is accepted on its machine checks alone/
    );
    await f.d.dispatch('T1', null, f.adapter);
    await reported(f);
    const t = f.d.task('T1');
    assert.equal(t.state, 'verified_done');
    assert.equal(t.verification.kind, 'checks-only');
    assert.equal(t.verification.reviewer, null);
    assert.equal(f.adapter.sends.length, 1, 'nothing went to a reviewer');
    // The other task is reviewed as always.
    await f.d.dispatch('T2', null, f.adapter);
    await reported(f);
    assert.equal(f.d.task('T2').state, 'reported_done', 'evidence ready, waiting for its review');
  } finally {
    f.cleanup();
  }
});

test('35: "checks" is refused for a task with a criterion no check runs, and for an unknown value', () => {
  const f = fixture();
  try {
    const base = plan(1).tasks[0] as any;
    assert.throws(
      () => f.d.setPlan({ ...plan(1), tasks: [{ ...base, review: 'checks', criteria: ['AC1', 'AC2'] }] } as any),
      /every criterion needs a machine check; these have none: AC2/
    );
    assert.throws(
      () => f.d.setPlan({ ...plan(1), tasks: [{ ...base, review: 'none' }] } as any),
      /invalid review in T1/
    );
  } finally {
    f.cleanup();
  }
});

test("constraints (red on 0.8.2's code with this version's CONSTRAINTS.md): refresh updates a CONSTRAINTS.md that is exactly an earlier version's text, and still never touches one the owner edited", async () => {
  const { spawnSync } = await import('node:child_process');
  const { mkdtempSync, readFileSync, writeFileSync, existsSync, rmSync, realpathSync } = await import('node:fs');
  const { join, resolve, dirname } = await import('node:path');
  const { tmpdir } = await import('node:os');
  const { fileURLToPath } = await import('node:url');
  const root = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
    cli = join(root, 'src', 'cli.ts'),
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-c090-'))),
    m = join(dir, 'm');
  const run = (...a: string[]) =>
    spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...a], {
      encoding: 'utf8',
      env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
    });
  try {
    assert.equal(run('new', '--dir', m).status, 0);
    const now = readFileSync(join(root, 'templates', 'manager', 'CONSTRAINTS.md'), 'utf8');
    // v0.10.0 changed point 2 as well: the 0.8.x text has the point 2 that 0.9.x had (the rebuild is checked by the hash refresh compares).
    const old082 = now
      .replace(
        /^2\. .*$/m,
        '2. An action that cannot be undone or that leaves the project: publishing, Git push, buying, keys, deleting.'
      )
      .replace(
        /^7\. .*$/m,
        '7. Nobody writes outside the project folder and the temporary folder. This is an instruction only; nothing enforces it yet. A file an agent writes in its own temporary or scratch folder is allowed and is not a reason to stop.'
      );
    writeFileSync(join(m, 'CONSTRAINTS.md'), old082);
    assert.equal(run('refresh', '--state', join(m, 'instance', 'state.sqlite')).status, 0);
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), now, 'the 0.8.x text, never edited, is updated');
    assert.equal(existsSync(join(m, 'CONSTRAINTS.md.new')), false);
    writeFileSync(join(m, 'CONSTRAINTS.md'), now + '\n11. My own rule.\n');
    assert.equal(run('refresh', '--state', join(m, 'instance', 'state.sqlite')).status, 0);
    assert.match(readFileSync(join(m, 'CONSTRAINTS.md'), 'utf8'), /11\. My own rule\./, "the owner's edit stays");
    assert.equal(readFileSync(join(m, 'CONSTRAINTS.md.new'), 'utf8'), now);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("11: the coordinator is told that a refusal by the project's guard is not to be worked around", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    assert.match(
      f.adapter.sends.at(-1).prompt,
      /If the project's guard refuses a command \("Blocked by the project guard"\), do not reach the same effect another way/
    );
  } finally {
    f.cleanup();
  }
});
