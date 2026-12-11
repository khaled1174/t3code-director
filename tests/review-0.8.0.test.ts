// v0.8.1: two findings of the seventh external review (of 0.8.0), the two the owner chose to fix ("صلح ٥ و ٣ فقط"). Each test fails on
// untouched 0.8.0 (docs/evidence/review-fixes/review-0.8.0-red.log).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, plan, DIRECTION } from './helpers.ts';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const executes = (f: any) => f.adapter.sends.filter((s: any) => s.threadId !== 'manager');

test('3: a command that waited for the record acts only on the plan it was given for', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'plan A' }));
    f.d.leaseWaitMs = 5000;
    // Another process holds the record (this test's own pid is alive, so the lease counts as held).
    f.d.db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, 'someone-else');
    const waiting = f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.first('direction written for plan A') });
    const got: { v: any } = { v: null },
      outcome = (): any => got.v;
    waiting.then(
      () => {
        got.v = 'sent';
      },
      (e: any) => {
        got.v = e;
      }
    );
    await new Promise(r => setTimeout(r, 300));
    assert.equal(outcome(), null, 'still waiting for the record');
    // Meanwhile the owner closes plan A and approves plan B, which also has a T1.
    f.d.abandon('plan A is over');
    f.d.approve(f.d.setPlan({ ...plan(1), title: 'plan B' }));
    f.d.db.prepare('DELETE FROM lease WHERE id=1').run();
    await new Promise(r => setTimeout(r, 600));
    assert.ok(outcome() instanceof Error, 'the command is refused, not carried out on plan B');
    assert.match(outcome().message, /the plan in the record changed while this command waited/);
    assert.equal(executes(f).length, 0, 'nothing reached the executor');
    assert.equal(f.d.task('T1').state, 'ready');
    assert.equal(
      (f.d.db.prepare('SELECT COUNT(*) n FROM lease').get() as any).n,
      0,
      'and the record was not left held'
    );
    // Given again for the plan that is there now, it goes through with its own direction.
    await f.d.dispatch('T1', null, f.adapter, { direction: DIRECTION.first('direction written for plan B') });
    assert.equal(executes(f).length, 1);
    assert.match(executes(f)[0].prompt, /direction written for plan B/);
    assert.doesNotMatch(executes(f)[0].prompt, /plan A/);
  } finally {
    f.cleanup();
  }
  // The same plan throughout: waiting changes nothing.
  const g = fixture();
  try {
    g.d.approve(g.d.setPlan(plan(1)));
    g.d.leaseWaitMs = 5000;
    g.d.db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, 'someone-else');
    const waiting = g.d.dispatch('T1', null, g.adapter, { direction: DIRECTION.first('the one direction') });
    await new Promise(r => setTimeout(r, 300));
    g.d.db.prepare('DELETE FROM lease WHERE id=1').run();
    await waiting;
    assert.equal(executes(g).length, 1);
    assert.match(executes(g)[0].prompt, /the one direction/);
  } finally {
    g.cleanup();
  }
});

test('5: the next step the tool prints agrees with CONSTRAINTS.md point 10: what the plan answers is not put to the owner as his question', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'waiting',
      hasLiveChildren: false,
      reason: 'input_required',
      asking: ['worker'],
      questions: [{ session: 'worker' }]
    } as any);
    await f.d.tick(f.adapter, { notify: 'none' });
    const next = f.d.brief('T1').next as string;
    assert.match(next, /Look at the plan first \(CONSTRAINTS\.md, point 10\)/);
    assert.match(next, /If the plan already answers it, give the owner that answer together with the session/);
    assert.match(next, /If the plan does not answer it, it is the owner's question/);
    assert.doesNotMatch(next, /ask the owner one concrete question/, 'not the flat "ask the owner" of 0.8.0');
    // Any other stop: a worker's question the plan answers is the manager's; the owner gets one concrete question.
    f.d.saveTask({ ...f.d.task('T1'), state: 'blocked_external', reason: 'which separator does the CSV use?' });
    assert.match(
      f.d.brief('T1').next,
      /A worker's question that the plan answers is yours to answer \(CONSTRAINTS\.md, point 10\)/
    );
  } finally {
    f.cleanup();
  }
  // The command line's own next step (collect) and the manager's instructions say the same.
  const cli = readFileSync(join(root, 'src', 'cli.ts'), 'utf8'),
    agents = readFileSync(join(root, 'templates', 'manager', 'AGENTS.md'), 'utf8'),
    rules = readFileSync(join(root, 'templates', 'manager', 'CONSTRAINTS.md'), 'utf8');
  assert.match(
    cli,
    /If the plan already answers the question \(CONSTRAINTS\.md, point 10\), give the owner that answer with the session/
  );
  assert.match(
    readFileSync(join(root, 'templates', 'manager', 'guides', 'stops.md'), 'utf8'),
    /If the plan already answers the question, give them that answer with the session/
  );
  assert.match(agents, /guides\/stops\.md/); // v0.13.0: its guide
  assert.match(
    rules,
    /10\. A question from a worker comes to you first\. Answer it from the plan\./,
    "the owner's file is not changed by this release"
  );
});
