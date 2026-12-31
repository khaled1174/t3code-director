// v0.18.2: the win hunt ends. Two messages, two rounds, each sent once; the coordinator is told the bound; the decider can read it.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratch } from './delivery-lab.ts';

const ROOT = fileURLToPath(new URL('..', import.meta.url)),
  read = (...p: string[]) => readFileSync(join(ROOT, ...p), 'utf8'),
  form = read('templates', 'manager', 'prompts', 'win-hunt.md');
after(() => rmSync(scratch, { recursive: true, force: true }));

test('1: the bound stands before the messages, and each message opens one round and is sent once', () => {
  const bound = form.indexOf('**Two rounds at most, then it ends.**');
  assert.ok(bound > 0 && bound < form.indexOf('## Message 1: round 1'), 'the bound comes first');
  assert.match(
    form,
    /Message 1 is sent once and opens round 1; message 2 is sent once and opens round 2\. No third round/
  );
  assert.match(form, /^## Message 2: round 2, the last$/m);
});

test('2: the coordinator gets the bound under the message: one pass, report, end the run, no round of its own', () => {
  const lines = form.match(/```\n(This is round 1 of at most 2\.[\s\S]*?)\n```/)?.[1] ?? '';
  assert.match(lines, /Then report and end your run\./);
  assert.match(lines, /Do not begin another round/);
  assert.match(lines, /an empty one with what was measured, is a full result/);
  assert.match(form, /with the bound under it/);
});

test('3: nothing in the form asks for more rounds, and a round has a bound of its own', () => {
  assert.doesNotMatch(form, /recommend three|how many rounds at most|from the second round on/);
  assert.match(form, /The best three candidates at most/);
  assert.match(form, /go to round 2 only when at least one win of round 1 came back/);
  assert.match(form, /The hunt ends at the first of these: round 2 is over;/);
});

test('4: the bound goes where the decider reads it: the exit of the stage', () => {
  assert.match(form, /its `exit` holds the bound.*"At most two rounds, at most three wins built in each;/);
});
