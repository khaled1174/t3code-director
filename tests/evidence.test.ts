import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, symlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fingerprint, executeCheck } from '../src/evidence.ts';
test('source fingerprint includes new code but excludes cache and build output', () => {
  const r = mkdtempSync(join(tmpdir(), 'director-source-'));
  try {
    writeFileSync(join(r, 'code.ts'), 'first');
    const a = fingerprint(r);
    mkdirSync(join(r, 'build'));
    writeFileSync(join(r, 'build', 'cache'), 'noise');
    assert.equal(fingerprint(r).hash, a.hash);
    writeFileSync(join(r, 'untracked.ts'), 'new code');
    assert.notEqual(fingerprint(r).hash, a.hash);
  } finally {
    rmSync(r, { recursive: true, force: true });
  }
});
test('source symlink escaping the approved root is refused', () => {
  const r = mkdtempSync(join(tmpdir(), 'director-source-'));
  try {
    mkdirSync(join(r, 'target'));
    writeFileSync(join(r, 'outside'), 'outside');
    symlinkSync(join(r, 'outside'), join(r, 'target', 'link'));
    assert.throws(() => fingerprint(join(r, 'target')), /outside/);
  } finally {
    rmSync(r, { recursive: true, force: true });
  }
});
test('mechanical verification captures actual output and nonzero exits', async () => {
  const r = mkdtempSync(join(tmpdir(), 'director-check-'));
  try {
    const x = await executeCheck(r, [process.execPath, '-e', 'console.log("evidence");process.exit(7)']);
    assert.equal(x.exitCode, 7);
    assert.match(x.stdout, /evidence/);
  } finally {
    rmSync(r, { recursive: true, force: true });
  }
});
test('mechanical verification kills its own timed-out process', async () => {
  const r = mkdtempSync(join(tmpdir(), 'director-check-'));
  try {
    const x = await executeCheck(r, [process.execPath, '-e', 'setInterval(()=>{},1000)'], 40);
    assert.equal(x.timedOut, true);
    assert.notEqual(x.exitCode, 0);
  } finally {
    rmSync(r, { recursive: true, force: true });
  }
});
