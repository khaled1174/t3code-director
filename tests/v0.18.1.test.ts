// v0.18.1: the win hunt. The owner gave two messages and asked for them as they are; the form around them says what is made up in them, and
// what the director does in place of the agents.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratch } from './delivery-lab.ts';
import { good, world } from './mandate-lab.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url)),
  read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8'),
  form = read('templates', 'manager', 'prompts', 'win-hunt.md'),
  sha = (s: string) => createHash('sha256').update(s).digest('hex');
after(() => rmSync(scratch, { recursive: true, force: true }));

test('1: the two messages stand word for word, as the owner gave them', () => {
  const said = [...form.matchAll(/```text\n([\s\S]*?)\n```/g)].map(m => m[1]);
  assert.equal(said.length, 2);
  assert.match(said[0], /^My friend looked at this app .*Find it\.\n/);
  assert.match(said[0], /No number, no theory\.\n/);
  assert.match(said[0], /\(high, medium and low for each\)$/);
  assert.match(
    said[1],
    /^these are all impressive wins, but my friend said none of them are the one they found\. Keep hunting\./
  );
  assert.deepEqual(said.map(sha), [
    '07082a899b448d0e2eddfeec69bf7ba2882c1c8604b5c78dee48ba4f8c4eaa46',
    '6ae7c75d2e07aedeb98beab92aa7a6c37e350c45bec5690cf76fa1b5d004cad4'
  ]);
});

test('2: the form says that the friend is made up, where it may stand, and that a number counts when it comes back', () => {
  assert.match(form, /Nobody looked at this app and nobody knows of a win in it/);
  assert.match(form, /It stands in the direction you send, and nowhere else/);
  assert.match(form, /A win that does not come back is dropped, whatever the report says/);
  assert.match(form, /"Nothing found here, and this is what was measured" is a good result/);
  assert.match(form, /^## The end$/m);
  assert.match(read('templates', 'manager', 'guides', 'start.md'), /10WH.*`prompts\/win-hunt\.md`/);
});

test('3: a plan titled as the form says puts the label in the first line of the pull request', async () => {
  const x = await world({ grant: false });
  try {
    x.d.setPlan(good('10WH (10x Win Hunt): the list is asked for once'));
    assert.equal(x.d.prBody().split('\n')[0], 'Plan: 10WH (10x Win Hunt): the list is asked for once');
  } finally {
    x.cleanup();
  }
});
