import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { existsSync } from 'node:fs';
import { fixture } from './helpers.ts';
const cli = join(dirname(fileURLToPath(import.meta.url)), '../src/cli.ts');
test('status has no creation side effect and a fresh process reads the stored plan', () => {
  const f = fixture();
  try {
    let p = spawnSync(
      process.execPath,
      ['--experimental-strip-types', cli, 'status', '--state', join(f.root, 'missing.sqlite')],
      { encoding: 'utf8' }
    );
    assert.equal(p.status, 1);
    assert.equal(existsSync(join(f.root, 'missing.sqlite')), false);
    p = spawnSync(
      process.execPath,
      ['--experimental-strip-types', cli, 'status', '--state', join(f.root, 'state.sqlite'), '--json'],
      { encoding: 'utf8' }
    );
    assert.equal(p.status, 0, p.stderr);
    assert.equal(JSON.parse(p.stdout).binding.projectId, 'p');
  } finally {
    f.cleanup();
  }
});
