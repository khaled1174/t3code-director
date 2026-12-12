// v0.13.5: three ideas of the "agents-ambition" kit, adapted to the manager's own files (docs/DESIGN-0.13.5.md).
// Nothing goes into the project: they live in the manager folder's guides, notebook and the plan skill.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = join(import.meta.dirname, '..');
const text = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const flat = (p: string) => text(p).replace(/\s+/g, ' ');

test('A: a task that ends without being done gets one reason, taken from the record, in the notebook', () => {
  const g = text('templates/manager/guides/stops.md');
  assert.match(
    g.split('\n')[0],
    /^Read when: .*or a task ends without being done$/,
    'the guide is read when it applies'
  );
  const part = g.slice(g.indexOf('## A task that ends without being done'));
  assert.ok(part.length > 200, 'the section exists');
  for (const reason of ['**Unclear request:**', '**No way to check:**', '**Model limit:**'])
    assert.ok(part.includes(reason), reason);
  assert.match(part.replace(/\s+/g, ' '), /the engine's stop sentence word for word, the runs it used/);
  assert.match(part, /never from the executor's report/, "the reason is not the executor's own account");
  assert.match(
    part,
    /`## Tasks not done, and why` in `notes\.md` \(add the heading if the notebook has none\)/,
    'a notebook made before 0.13.5 is not refreshed, so the guide says to add the heading'
  );
});

test("B: the owner's corrections become one line of what the project taught, written before the new plan", () => {
  const a = flat('templates/manager/AGENTS.md');
  assert.match(
    a,
    /When the owner asks to undo or redo work that was verified, write first, under "What this project has taught", what was wrong and which criterion or check let it through/
  );
  assert.match(a, /when a task ends without being done, `guides\/stops\.md` says what to record/);
  assert.ok(Buffer.byteLength(text('templates/manager/AGENTS.md')) <= 14000, 'AGENTS.md stays within its bound');
  const n = text('templates/manager/notes.md');
  assert.ok(
    n.indexOf('## What this project has taught') < n.indexOf('## Tasks not done, and why'),
    'the new section, after what the project taught'
  );
  assert.match(n, /When the owner asks to undo or redo verified work, add one line before the new plan/);
});

test('C: checks first: the cases each change must handle, and a check that can run before the work must fail first', () => {
  const s = flat('skills/director-plan/SKILL.md');
  const at = s.indexOf('Checks first (v0.13.5).');
  assert.ok(at > 0 && at < s.indexOf('Checks per task (v0.10.0).'), 'before the rule on checks per task');
  for (const c of [
    'the normal use',
    'empty, missing or wrong input',
    'the limits (zero, one, many, too long)',
    'the same request twice or in an unexpected order',
    'something it depends on failing or slow',
    'who may and may not use it'
  ])
    assert.ok(s.includes(c), c);
  assert.match(s, /name in the summary the ones you leave to the reviewer, and why/);
  assert.match(
    s,
    /run it on the project as it is now: it must fail, for the reason the task removes\. A check that passes before the work proves nothing about it\./
  );
});

test('D: a new manager folder gets the new notebook section; nothing of it is placed in a project', () => {
  const dir = mkdtempSync(join(tmpdir(), 'pd-0135-'));
  try {
    const m = join(dir, 'manager');
    const r = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'new', '--dir', m],
      { encoding: 'utf8' }
    );
    assert.equal(r.status, 0, r.stderr);
    assert.match(readFileSync(join(m, 'notes.md'), 'utf8'), /^## Tasks not done, and why$/m);
    assert.match(readFileSync(join(m, 'guides', 'stops.md'), 'utf8'), /^## A task that ends without being done$/m);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
