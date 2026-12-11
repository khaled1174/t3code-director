// v0.10.1 (P1): the rule question in the planning skill, and `refresh` carrying the changed skill into an existing manager folder.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skill = () => readFileSync(join(ROOT, 'skills', 'director-plan', 'SKILL.md'), 'utf8');

test('P1: the planning skill asks the rule question once per task, says when it is worth a property check, and how the check is protected', () => {
  const s = skill(),
    sec = s.split('\n').find(l => l.startsWith('The rule question (v0.10.1).'));
  assert.ok(sec, "one paragraph, in the skill's voice");
  assert.match(
    sec,
    /what rule must stay true if the input changes, the request is repeated, or the work is interrupted and resumed\?/
  );
  assert.match(sec, /"None" is an acceptable answer; write it as such and do not invent one/);
  assert.match(sec, /do it twice \/ stop in the middle and continue, then compare/);
  assert.match(sec, /a criterion stated as the rule \(not as a test's name\)/);
  assert.match(
    sec,
    /property test written with the project's own test tooling and run as a machine check, bounded \(a fixed number of generated cases and a time limit/
  );
  // A5: worth it by cost of a wrong result and number of cases, not by use.
  assert.match(
    sec,
    /what a wrong result costs and on how many distinct cases the rule must hold for, not on how often the part is used/
  );
  assert.match(sec, /one-off data migration/);
  assert.doesNotMatch(sec, /few people use/);
  // Protection with what exists: protectedPaths from the start, allowProtected on the one creating task only.
  assert.match(
    sec,
    /`protectedPaths` from the start, and the one task that creates it carries `allowProtected` for that path/
  );
  assert.match(sec, /no later task gets `allowProtected` for it/);
  assert.match(
    sec,
    /`reviewNotes` tell the reviewer to judge the check itself \(does it fail when the rule is broken\) and which assumption of the generator to challenge/
  );
  assert.match(sec, /new dependency: the task's goal names it, so the owner sees it in the summary/);
  // Only fields the engine has.
  for (const f of sec.matchAll(/`([a-zA-Z]+)`/g))
    assert.ok(
      ['protectedPaths', 'allowProtected', 'reviewNotes'].includes(f[1]),
      `names only existing plan fields: ${f[1]}`
    );
});

test('P1: ./director refresh copies the changed planning skill into an existing manager folder', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-c0101-'))),
    m = join(dir, 'm'),
    cli = join(ROOT, 'src', 'cli.ts');
  const run = (...a: string[]) =>
    spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...a], {
      encoding: 'utf8',
      env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
    });
  try {
    assert.equal(run('new', '--dir', m).status, 0);
    const installed = join(m, '.claude', 'skills', 'director-plan', 'SKILL.md');
    // The 0.10.0 text: this version's without the new paragraph.
    const old = skill()
      .split('\n')
      .filter(l => !l.startsWith('The rule question (v0.10.1).'))
      .join('\n')
      .replace(/\n\n\n/g, '\n\n');
    writeFileSync(installed, old);
    assert.doesNotMatch(readFileSync(installed, 'utf8'), /The rule question/);
    const r = run('refresh', '--state', join(m, 'instance', 'state.sqlite'));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(installed, 'utf8'), skill());
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
