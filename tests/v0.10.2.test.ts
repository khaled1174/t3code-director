// v0.10.2 (L1, G1): the "in the end" question in the planning skill, the grade of the evidence in the verifying skill, and `refresh`
// carrying both changed skills into an existing manager folder. Asserts on distinctive phrases, not whole sentences.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const skill = (name: string) => readFileSync(join(ROOT, 'skills', name, 'SKILL.md'), 'utf8');
const planPara = (s: string) => s.split('\n').find(l => l.startsWith('The rule question ('));
const reportPara = (s: string) => s.split('\n').find(l => l.startsWith('Use `director report` for owner updates'));

test('L1: the rule-question paragraph asks what must have happened in the end, and keeps the two rules and their checks apart', () => {
  const sec = planPara(skill('director-plan'));
  assert.ok(sec, 'inside the rule-question paragraph, not a new section');
  assert.match(sec, /interruption, a retry or a resume/);
  assert.match(sec, /what must have happened in the end/);
  assert.match(sec, /under what assumption/);
  assert.match(sec, /the outside service answers again/);
  assert.match(sec, /its own criterion and its own check/);
  assert.match(sec, /must hold at every moment/);
  assert.match(sec, /must be reached in the end/);
  assert.match(sec, /stops forever passes the first/);
  assert.match(sec, /assumption into the criterion/);
  assert.match(sec, /never meets the assumption is not read as a pass/);
  // "None" stays acceptable for both questions.
  assert.equal([...sec.matchAll(/"None" is an acceptable answer/g)].length, 2);
  // Still only fields the engine has.
  for (const f of sec.matchAll(/`([a-zA-Z]+)`/g))
    assert.ok(
      ['protectedPaths', 'allowProtected', 'reviewNotes'].includes(f[1]),
      `names only existing plan fields: ${f[1]}`
    );
});

test('G1: the owner-update paragraph names the grade of evidence from a check that explores cases', () => {
  const sec = reportPara(skill('director-verify'));
  assert.ok(sec, 'inside the owner-update paragraph, not a new section');
  assert.match(sec, /a property test, a sweep, a model/);
  assert.match(sec, /exhaustive, every case of a finite set, and name the set/);
  assert.match(sec, /bounded, the search stopped at a limit/);
  assert.match(sec, /not a proof/);
  assert.match(sec, /decides nothing about what happens in the end/);
  assert.match(sec, /sampled, a stated number of generated cases/);
  assert.match(sec, /Never write "proved" or "all cases" for sampled or bounded evidence/);
  assert.match(sec, /what was not covered/);
});

test('L1, G1: ./director refresh copies both changed skills into an existing manager folder', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-c0102-'))),
    m = join(dir, 'm'),
    cli = join(ROOT, 'src', 'cli.ts');
  const run = (...a: string[]) =>
    spawnSync(process.execPath, ['--experimental-strip-types', '--no-warnings', cli, ...a], {
      encoding: 'utf8',
      env: { ...process.env, DIRECTOR_NO_RELAY: '1' }
    });
  try {
    assert.equal(run('new', '--dir', m).status, 0);
    const cases: [string, (s: string) => string | undefined, RegExp][] = [
      ['director-plan', planPara, /what must have happened in the end/],
      ['director-verify', reportPara, /exhaustive, every case of a finite set/]
    ];
    for (const [name, para, phrase] of cases) {
      const installed = join(m, '.claude', 'skills', name, 'SKILL.md');
      // An older text: this version's without the paragraph that changed.
      const p = para(skill(name));
      assert.ok(p);
      const old = skill(name)
        .split('\n')
        .filter(l => l !== p)
        .join('\n')
        .replace(/\n\n\n/g, '\n\n');
      writeFileSync(installed, old);
      assert.doesNotMatch(readFileSync(installed, 'utf8'), phrase);
    }
    const r = run('refresh', '--state', join(m, 'instance', 'state.sqlite'));
    assert.equal(r.status, 0, r.stderr);
    for (const [name, , phrase] of cases) {
      const installed = readFileSync(join(m, '.claude', 'skills', name, 'SKILL.md'), 'utf8');
      assert.equal(installed, skill(name));
      assert.match(installed, phrase);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
