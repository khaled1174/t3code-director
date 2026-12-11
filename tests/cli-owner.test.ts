// Review fixes 2026-12-02: the owner exits exist at the CLI, need a reason, and the report says which exit applies.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, plan, approve } from './helpers.ts';

const cli = join(dirname(fileURLToPath(import.meta.url)), '../src/cli.ts');
const run = (f: any, ...args: string[]) =>
  spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', cli, ...args, '--state', join(f.root, 'state.sqlite')],
    { encoding: 'utf8', env: { ...process.env, T3_BIN: join(f.root, 'no-t3-here'), DIRECTOR_NO_RELAY: '1' } }
  );

test('plan prints only the hash on stdout and shows the owner the exact commands and warnings on stderr', () => {
  const f = fixture();
  try {
    const p: any = plan(2);
    p.tasks[1].checks = [];
    p.readiness = { summary: 'nothing needed', items: [] };
    writeFileSync(join(f.root, 'plan.json'), JSON.stringify(p));
    const r = run(f, 'plan', '--file', join(f.root, 'plan.json'));
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout.trim(), /^[0-9a-f]{64}$/);
    assert.ok(r.stderr.includes(JSON.stringify(p.tasks[0].checks[0].argv)));
    assert.match(r.stderr, /WARNING: T2 is reviewer-only/);
    assert.match(r.stderr, /WARNING: .*protectedPaths/);
    const shown = run(f, 'plan-show');
    assert.equal(shown.status, 0);
    assert.match(shown.stdout, new RegExp(r.stdout.trim()));
  } finally {
    f.cleanup();
  }
});

test('a stuck delivery is visible in the report with its exit, and resolve refuses to act without a reason', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.adapter.send = async () => {
      throw new Error('connection reset');
    };
    await f.d.dispatch('T1', 'worker', f.adapter);
    let r = run(f, 'report');
    assert.match(r.stdout, /T1: delivery_unknown/);
    assert.match(r.stdout, /resolve --task T1 --as stopped\|finished/);
    assert.match(r.stdout, /--as not-delivered .*--unverified/);
    assert.match(r.stdout, /محاولات غير محسومة/);
    r = run(f, 'resolve', '--task', 'T1', '--as', 'not-delivered');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--reason is required/);
    r = run(f, 'resolve', '--task', 'T1', '--as', 'not-delivered', '--reason', 'T3 was down');
    assert.equal(r.status, 1, 'without T3 the live proof is impossible, so it must refuse unless told unverified');
    assert.equal(f.d.task('T1').state, 'delivery_unknown');
    r = run(
      f,
      'resolve',
      '--task',
      'T1',
      '--as',
      'not-delivered',
      '--reason',
      'T3 was reinstalled; thread history shows nothing',
      '--unverified'
    );
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /YOUR DECISION, not verified by T3/);
    assert.equal(f.d.task('T1').state, 'ready');
    const ev = f.d.all('event').find((e: any) => e.type === 'owner_resolution');
    assert.equal(ev.verified, false);
    assert.equal(ev.basis, 'owner');
    assert.match(ev.reason, /reinstalled/);
    r = run(f, 'abandon', '--reason', 'starting over with a smaller plan');
    assert.equal(r.status, 0, r.stderr);
    assert.match(run(f, 'report').stdout, /T1: abandoned/);
    assert.match(run(f, 'report').stdout, /ملغاة: 1/);
  } finally {
    f.cleanup();
  }
});
