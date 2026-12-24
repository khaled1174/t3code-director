// v0.13.11: what the swarm project's T7 repair prompt showed. A promise with no conditions made every exotic race a blocking finding;
// a direction named files outside `files` while the text said a direction cannot widen scope; a finding reached the coordinator cut in
// the middle of a sentence; and nothing tied the tests a repair adds to the time limit of the check that runs them.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import * as D from '../src/director.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const read = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const prompt = (kind: 'execute' | 'review', team = true) =>
  D.renderPrompt({
    marker: '[M]',
    kind,
    team,
    repairing: kind === 'execute',
    delivery: true,
    unreadable: false,
    contract: { taskId: 'T1' },
    format: {}
  } as any);

test('A: an executing session is told that files is where the work is expected and only protectedPaths is closed', () => {
  for (const team of [true, false]) {
    const p = prompt('execute', team);
    assert.match(
      p,
      /`files` in the task names where the work is expected, not a fence: change another file when the goal needs it, and say which and why in your summary\. Only protectedPaths is closed\./
    );
  }
  assert.doesNotMatch(
    prompt('review'),
    /names where the work is expected, not a fence: change another file/,
    'the reviewer changes nothing'
  );
});

test('B: the reviewer holds as blocking only a failure reachable under the stated conditions or ordinary use; security stays blocking', () => {
  const p = prompt('review');
  assert.match(p, /4a\. Blocking needs a reachable failure\./);
  assert.match(
    p,
    /holding a process at a chosen line, with an input far beyond any stated or ordinary size, or with another program racing on purpose, is non_blocking: say how you reached it and which condition it needs/
  );
  assert.match(p, /A security, authorization or data-loss exposure stays blocking however it is reached\./);
  assert.match(
    p,
    /A change to a file not in `files` is inside the task when the goal needs it; only protectedPaths is closed\./
  );
  // AGENTS.md: the reviewer protocol is prompt text and the long form in skills/director-review, changed together.
  const skill = read('skills/director-review/SKILL.md');
  assert.match(skill, /\*\*Blocking needs a reachable failure \(v0\.13\.11\)\.\*\*/);
  assert.match(skill, /stays `blocking` however it is reached/);
  assert.match(
    skill,
    /A change to a file not in `files` is inside the task when the goal needs it; only `protectedPaths` is closed\./
  );
});

test('C: a long finding is cut at a sentence end and says so; a short one is unchanged; findings keep far more than before', () => {
  assert.equal(D.clipSaid('short. text', 100), 'short. text');
  const long = Array.from({ length: 60 }, (_, i) => `Sentence number ${i} says one thing.`).join(' ');
  const cut = D.clipSaid(long, 500);
  assert.ok(cut.length <= 500, String(cut.length));
  assert.match(cut, /says one thing\. \[…cut for length\]$/, 'ends after a whole sentence, then the mark');
  const words = 'x'.repeat(900);
  assert.match(D.clipSaid(words, 500), /^x+ \[…cut for length\]$/, 'no sentence end: cut where it fits, still marked');
  const evidence = 'The failure occurs specifically when the scaled numerator is large. '.repeat(25).trim();
  const [f] = D.reviewFindings({
    findings: [{ severity: 'blocking', criterion: 'c'.repeat(300), claim: 'claim', evidence, challenge: 'tried it' }]
  });
  assert.equal(f.evidence, evidence, '1,700 characters of evidence arrive whole (0.13.10 cut at 800)');
  assert.equal(f.criterion.length, 300, 'the criterion keeps 300 characters (0.13.10 cut at 200)');
});

test('D: planning writes promises with their conditions and keeps a test file under half of its check time', () => {
  const plan = read('skills/director-plan/SKILL.md');
  assert.match(plan, /Promises with their conditions \(v0\.13\.11\)\./);
  assert.match(plan, /Write each such promise with the conditions it holds under: who sends a signal and when/);
  assert.match(plan, /Put the same conditions in the `reviewNotes` severity line\./);
  assert.match(plan, /in the dry run measure how long the file takes, keep it under half of the limit/);
  const run = read('skills/director-run/SKILL.md');
  assert.match(run, /\*\*Two things a repair direction says when they apply \(v0\.13\.11\)\.\*\*/);
  assert.match(run, /the check's `timeoutMs` less what the check took at the last collect/);
  const form = read('templates/manager/prompts/direction-repair.md');
  assert.match(form, /## Two things `Change:` says when they apply/);
  assert.match(form, /`files` is where the work is expected, not a fence; `protectedPaths` is\./);
});

// v0.13.12: a docs tool (Context7) keeps code on the current API; the executor says what it looked up, the reviewer checks for deprecated
// or removed APIs against it, and setup asks whether the member that writes the code has such a tool.
test('E: executing sessions look up changing APIs and name them; the reviewer checks deprecated APIs; setup checks who has the tool', () => {
  for (const team of [true, false]) {
    const p = prompt('execute', team);
    assert.match(
      p,
      /look it up in the documentation tool your session has \(Context7, for example\)\. Name in your summary each library you looked up; if your session has no such tool, say so, and never write that you checked when you did not\./
    );
  }
  const r = prompt('review');
  assert.doesNotMatch(r, /Name in your summary each library you looked up/, 'a reviewer writes no code');
  assert.match(
    r,
    /an API the version of the library the project uses has deprecated or removed \(check it with the documentation tool your session has, Context7 for example/
  );
  assert.match(
    read('skills/director-review/SKILL.md'),
    /an API that the version of the library the project uses has deprecated or removed \(v0\.13\.12\)/
  );
  const setup = read('skills/director-setup/SKILL.md');
  assert.match(setup, /Which documentation tools each member of the team has in its sessions \(v0\.13\.12\)/);
  assert.match(setup, /`claude mcp list`; for Codex, the `\[mcp_servers\.\*\]` entries of `~\/\.codex\/config\.toml`/);
  assert.match(setup, /\| Current docs \|/);
  assert.match(setup, /Installing a tool in an agent's settings is the owner's, never a task's/);
});

// v0.13.13: a project threat model (docs/SECURITY.md) carries the conditions of every promise; a verification recipe
// (.claude/skills/verify/SKILL.md) exercises what the checks cannot run, for the coordinator and the reviewer alike.
test('F: setup offers a threat model and a verification recipe; planning points to the threat model; both sides use the recipe', () => {
  const setup = read('skills/director-setup/SKILL.md');
  assert.match(setup, /\| Threat model \(v0\.13\.13\) \|/);
  assert.match(setup, /\| Verification recipe \(v0\.13\.13\) \|/);
  assert.match(setup, /### Threat model and verification recipe \(v0\.13\.13\)/);
  assert.match(setup, /The threat model is the owner's decision/);
  assert.match(
    read('skills/director-plan/SKILL.md'),
    /write "under docs\/SECURITY\.md" instead of repeating its conditions/
  );
  const review = prompt('review');
  assert.match(
    review,
    /the conditions the task, its criteria, reviewNotes or the project's threat model \(docs\/SECURITY\.md\) state/
  );
  assert.match(review, /5a\. If the project has a verification recipe \(the verify skill in its \.claude\/skills/);
  const skill = read('skills/director-review/SKILL.md');
  assert.match(skill, /the project's threat model \(`docs\/SECURITY\.md`, v0\.13\.13\)/);
  assert.match(skill, /5a\. \*\*Use the project's verification recipe \(v0\.13\.13\)\.\*\*/);
  for (const team of [true, false])
    assert.match(
      prompt('execute', team),
      /If the project has a verification recipe \(the verify skill in its \.claude\/skills, or one its instruction files name\), use it before you report done, as well as the checks/
    );
});
