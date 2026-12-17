// v0.2.0 end to end through the real CLI and a scripted `t3`: a clean manager folder adopts a project from what T3 reports,
// then leads a two-task plan with its own directions. Nothing is written into the target project, and a copied folder is refused.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  mkdirSync,
  writeFileSync,
  readFileSync,
  readdirSync,
  existsSync,
  statSync,
  rmSync,
  realpathSync,
  cpSync,
  chmodSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { environmentOf } from '../src/t3.ts';

import { bin, lab } from './cli-lab.ts';
import { promptContract, promptDirection, DIRECTION } from './helpers.ts';
const files = (dir: string) => readdirSync(dir, { recursive: true }).map(String).sort();

test('environment id is read from every link shape T3 has been seen to use', () => {
  assert.equal(environmentOf('https://app.example/threads/env-1/abc', 'abc'), 'env-1');
  assert.equal(environmentOf('t3code://threads/env-1/abc', 'abc'), 'env-1');
  assert.equal(environmentOf('t3-thread://v2/13019e83-f17c/abc', 'abc'), '13019e83-f17c');
  assert.equal(environmentOf('[Greeting](t3-thread://v2/env-1/abc)', 'abc'), 'env-1');
  assert.equal(environmentOf('t3-thread://v2/env-1/other', 'abc'), null);
  assert.equal(environmentOf(undefined, 'abc'), null);
});

test('a clean manager folder adopts a project from T3 and leads a plan to the end; the project folder is never written', () => {
  const l = lab();
  try {
    let r = l.run(bin, 'new', '--dir', l.mgr);
    assert.equal(r.status, 0, r.stderr);
    for (const f of [
      'AGENTS.md',
      'CLAUDE.md',
      'README.md',
      'director',
      '.gitignore',
      '.claude/skills/director-plan/SKILL.md',
      '.claude/skills/director-run/SKILL.md',
      '.claude/skills/director-verify/SKILL.md'
    ])
      assert.ok(existsSync(join(l.mgr, f)), f);
    assert.ok(statSync(join(l.mgr, 'director')).mode & 0o100, 'the pinned command is executable');
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 1, 'a manager folder starts clean');
    assert.equal(
      l.director('status', '--state', '/tmp/elsewhere.sqlite').status,
      2,
      'the pinned command cannot be pointed at another record'
    );
    const before = files(l.project);

    r = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'X');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /another project/);
    r = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R');
    assert.equal(r.status, 0, r.stderr);
    const adopted = JSON.parse(r.stdout);
    assert.equal(adopted.projectId, 'p-app');
    assert.deepEqual(
      adopted.sessions.map((s: any) => [s.thread, s.role, s.model]),
      [
        ['W', 'executor', 'claude-opus-5-5'],
        ['R', 'reviewer', 'gpt-6.2-sol']
      ]
    );
    assert.doesNotMatch(r.stderr, /WARNING/);
    assert.equal(
      l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
      1,
      'one project per manager'
    );

    const ok = { id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] };
    writeFileSync(
      join(l.mgr, 'plans', 'p.json'),
      JSON.stringify({
        title: 'two steps',
        readiness: { summary: 'nothing needed', items: [] },
        tasks: [
          { id: 'T1', goal: 'first step', criteria: ['AC1'], checks: [ok] },
          { id: 'T2', goal: 'second step', dependsOn: ['T1'], criteria: ['AC1'], checks: [ok] }
        ]
      })
    );
    r = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json'));
    assert.equal(r.status, 0, r.stderr);
    assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'approved').status, 0);

    r = l.director('dispatch', '--task', 'T2', '--direction', 'skip ahead');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /dependency not verified/);
    r = l.director('dispatch', '--task', 'T1', '--direction', DIRECTION.first('Start with the smallest change.'));
    assert.equal(r.status, 0, r.stderr);
    let sent = JSON.parse(r.stdout);
    assert.equal(sent.session, 'W');
    assert.match(sent.runId, /^run:thread:W:ordinal:1$/);
    assert.match(sent.next, /t3_thread_wait runId=run:thread:W:ordinal:1/);
    const prompt = l.read().messages.W[0].text;
    assert.match(prompt.split('\n')[0], /^\[DIRECTOR:/);
    assert.equal(promptDirection(prompt), DIRECTION.first('Start with the smallest change.'));

    r = l.director('collect', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    let brief = JSON.parse(r.stdout);
    assert.equal(brief.task.state, 'reported_done');
    assert.equal(brief.checks.passed, true);
    assert.equal(brief.execution.summary, 'did T1 as directed');
    assert.match(brief.next, /verify --task T1/);
    r = l.director('verify', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).session, 'R');
    brief = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(brief.task.state, 'verified_done');
    assert.equal(brief.review.status, 'pass');
    assert.match(brief.next, /dispatch --task T2/);

    writeFileSync(join(l.mgr, 'plans', 't2.md'), DIRECTION.first('T1 is in. Build on it; keep app.txt as it is.'));
    assert.equal(l.director('dispatch', '--task', 'T2', '--direction-file', join(l.mgr, 'plans', 't2.md')).status, 0);
    l.director('collect');
    assert.equal(l.director('verify', '--task', 'T2').status, 0);
    brief = JSON.parse(l.director('collect').stdout);
    assert.equal(brief.task.id, 'T2');
    assert.equal(brief.task.state, 'verified_done');
    assert.match(brief.next, /plan is complete/);
    const report = l.director('report').stdout;
    assert.match(report, /2\/2/);
    assert.match(report, /T2: verified_done/);

    assert.deepEqual(files(l.project), before, 'the target project folder is exactly as it was');
    assert.equal(
      (l.read().messages.M ?? []).length,
      0,
      'a manager waiting in its own turn is not sent wake-up messages'
    );
    assert.equal(
      l.read().messages.W.length + l.read().messages.R.length,
      8,
      'four runs, each one prompt and one answer'
    );
  } finally {
    l.cleanup();
  }
});

test('a copied manager folder is refused; a second project gets its own manager with its own record', () => {
  const l = lab();
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    let r = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R2');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stderr, /WARNING: a reviewer runs the same model/);
    const copy = join(l.root, 'manager-copy');
    cpSync(l.mgr, copy, { recursive: true });
    r = l.run(join(copy, 'director'), 'report');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /copied manager folder is not a new manager/);
    assert.equal(l.run(join(copy, 'director'), 'rehome').status, 1, 'moving a record needs a reason');
    assert.equal(l.run(join(copy, 'director'), 'rehome', '--reason', 'moved to another disk').status, 0);
    assert.equal(l.run(join(copy, 'director'), 'report').status, 0);
    const second = join(l.root, 'manager-other');
    assert.equal(l.run(bin, 'new', '--dir', second).status, 0);
    r = l.run(join(second, 'director'), 'report');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /no record yet; adopt a project first/);
    assert.ok(!existsSync(join(second, 'instance', 'state.sqlite')), 'clean context: nothing carried over');
  } finally {
    l.cleanup();
  }
});

// ---- v0.2.1: the four cases of the independent review of v0.2.0, through the real CLI and the scripted `t3`.
function adopted() {
  const l = lab();
  l.run(bin, 'new', '--dir', l.mgr);
  let r = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R');
  assert.equal(r.status, 0, r.stderr);
  writeFileSync(
    join(l.mgr, 'plans', 'p.json'),
    JSON.stringify({
      title: 'one step',
      readiness: { summary: 'nothing needed', items: [] },
      tasks: [
        {
          id: 'T1',
          goal: 'the step',
          criteria: ['AC1'],
          checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
        }
      ]
    })
  );
  r = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json'));
  assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'approved').status, 0);
  return l;
}
test('a delivered task whose receipt was lost cannot be declared "not delivered" once the thread outgrew one read, and is not sent twice', () => {
  const l = adopted();
  try {
    let r = l.faulty({ FAKE_T3_LOSE_RECEIPT: '1' }, 'dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).state, 'unknown');
    assert.equal(l.read().messages.W.filter((m: any) => m.role === 'user').length, 1, 'T3 did accept the task');
    // The executor worked on it at length: the prompt is now beyond what one read of the thread returns.
    l.write(w => {
      for (let i = 0; i < 500; i++)
        w.messages.W.push({ role: 'assistant', runId: 'run:thread:W:ordinal:1', text: 'working ' + i });
      w.threads.W.status = 'completed';
    });
    r = l.director('resolve', '--task', 'T1', '--as', 'not-delivered', '--reason', 'I do not see it');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /cannot prove/);
    r = l.director('dispatch', '--task', 'T1');
    assert.notEqual(r.status, 0, 'the same task is not sent again while its delivery is unsettled');
    assert.equal(l.read().messages.W.filter((m: any) => m.role === 'user').length, 1);
    assert.match(l.director('report').stdout, /T1: delivery_unknown/);
    r = l.director(
      'resolve',
      '--task',
      'T1',
      '--as',
      'not-delivered',
      '--reason',
      'read the whole thread in T3',
      '--unverified'
    );
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /YOUR DECISION, not verified by T3/);
  } finally {
    l.cleanup();
  }
});
test('"not delivered" is accepted as proven when no run has started in the thread since the send', () => {
  const l = adopted();
  try {
    l.write(w => {
      w.threads.W.runCount = 3;
      w.threads.W.latestRunId = 'run:thread:W:ordinal:3';
      for (let i = 0; i < 500; i++)
        (w.messages.W ??= []).push({ role: 'assistant', runId: 'run:thread:W:ordinal:3', text: 'older work ' + i });
    });
    let r = l.faulty({ FAKE_T3_REFUSE_SEND: '1' }, 'dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).state, 'unknown');
    // The send failed in a way that does not say whether T3 took it. The thread has a long history, but its run count has not moved.
    assert.match(l.director('report').stdout, /T1: delivery_unknown/);
    r = l.director('resolve', '--task', 'T1', '--as', 'not-delivered', '--reason', 'T3 was down');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /\(verified by T3\)/);
    assert.equal(l.director('dispatch', '--task', 'T1').status, 0, 'and the task can be sent');
    assert.equal(l.read().messages.W.filter((m: any) => m.role === 'user').length, 1);
  } finally {
    l.cleanup();
  }
});
test('a run that T3 leaves in status "error" does not stay running: the manager is told and the task has an exit', () => {
  const l = adopted();
  try {
    let r = l.faulty({ FAKE_T3_STATUS: 'error' }, 'dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    r = l.director('collect', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    const report = l.director('report').stdout;
    assert.doesNotMatch(report, /T1: running/);
    assert.match(report, /T1: .*\n\s+← retry --task T1/);
    assert.equal(l.director('retry', '--task', 'T1').status, 0);
    assert.equal(l.director('dispatch', '--task', 'T1').status, 0);
  } finally {
    l.cleanup();
  }
});
test('the manager session can be replaced by another session of the management project, and by nothing else', () => {
  const l = adopted();
  try {
    let r = l.director('manager', '--thread', 'M2');
    assert.equal(r.status, 0, r.stderr);
    assert.match(r.stdout, /Manager destination changed/);
    for (const other of ['X', 'W', 'R'])
      assert.equal(
        l.director('manager', '--thread', other).status,
        1,
        `${other} is not a session of the management project`
      );
    assert.equal(l.director('dispatch', '--task', 'T1').status, 0, 'the plan carries on under the new manager session');
  } finally {
    l.cleanup();
  }
});

// ---- v0.2.2: the three cases of the independent review of v0.2.1, through the real CLI and the scripted `t3`.
const events = (l: any, reason: string) =>
  (l.read().messages.M ?? []).filter(
    (m: any) => m.role === 'user' && m.text.startsWith('[DIRECTOR-EVENT:') && m.text.includes(`"reason":"${reason}"`)
  ).length;
test('an executor that stops to ask the owner: the waiting manager is told to go to the owner, and the plan carries on after the answer', () => {
  const l = adopted();
  try {
    let r = l.faulty({ FAKE_T3_QUESTION: '1' }, 'dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      [l.read().threads.W.status, l.read().threads.W.activeRunId, l.read().threads.W.pendingRequestCount],
      ['running', 'run:thread:W:ordinal:1', 1],
      'as T3 0.1.13 shows an open question: running, active, one pending request'
    );
    // The manager's own loop: its wait timed out and it asks what to do. The answer must not be "wait again".
    const asked = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(asked.stillRunning, undefined);
    assert.deepEqual(
      [asked.needsOwner.reason, asked.needsOwner.session, asked.needsOwner.taskId],
      ['input_required', 'W', 'T1']
    );
    assert.match(asked.next, /tell the owner now/);
    assert.equal((l.read().messages.M ?? []).length, 0, 'a manager that asked is answered directly, not messaged');
    const report = l.director('report').stdout;
    assert.doesNotMatch(report, /T1: running/);
    assert.match(report, /T1: blocked_external[^\n]*input_required/);
    assert.match(report, /ينتظر إجابتك/);
    assert.equal(
      l.read().messages.W.filter((m: any) => m.role === 'user').length,
      1,
      'the task is not sent again while it waits'
    );
    // The owner answers in T3 and the executor finishes.
    const c = promptContract(l.read().messages.W[0].text);
    l.write(w => {
      w.threads.W.status = 'completed';
      w.threads.W.activeRunId = null;
      w.threads.W.pendingRequestCount = 0;
      w.messages.W.push({
        role: 'assistant',
        runId: 'run:thread:W:ordinal:1',
        text: JSON.stringify({
          taskId: c.taskId,
          attemptId: c.attemptId,
          status: 'reported_done',
          summary: 'done after the answer'
        })
      });
    });
    const brief = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(brief.task.state, 'reported_done');
    assert.equal(brief.checks.passed, true);
    assert.equal(l.director('verify', '--task', 'T1').status, 0);
    assert.equal(JSON.parse(l.director('collect', '--task', 'T1').stdout).task.state, 'verified_done');
  } finally {
    l.cleanup();
  }
});
test('an executor that stops to ask the owner while the manager has ended its turn: the relay sends the manager one message', () => {
  const l = adopted();
  try {
    assert.equal(l.faulty({ FAKE_T3_QUESTION: '1' }, 'dispatch', '--task', 'T1').status, 0);
    for (let i = 0; i < 3; i++) assert.equal(l.director('tick', '--collect', '--notify', 'decisions').status, 0);
    assert.equal(events(l, 'input_required'), 1, 'one message to the manager, not one per poll');
    assert.match(
      l.read().messages.M.find((m: any) => m.text.includes('input_required')).text,
      /"taskId":"T1"/,
      'and it names the task'
    );
    assert.equal(l.read().messages.W.filter((m: any) => m.role === 'user').length, 1);
  } finally {
    l.cleanup();
  }
});
test('a session whose id T3 percent-encodes in its link is adopted and used; the same id in another environment is still refused', () => {
  const l = lab();
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    let r = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'mcp:E2', '--reviewer', 'R');
    assert.equal(r.status, 1, 'another environment is not accepted');
    assert.match(r.stderr, /environment/);
    r = l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'mcp:W9', '--reviewer', 'R');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(
      JSON.parse(r.stdout).sessions.map((s: any) => s.thread),
      ['mcp:W9', 'R']
    );
    writeFileSync(
      join(l.mgr, 'plans', 'p.json'),
      JSON.stringify({
        title: 'one step',
        readiness: { summary: 'nothing needed', items: [] },
        tasks: [
          {
            id: 'T1',
            goal: 'the step',
            criteria: ['AC1'],
            checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
          }
        ]
      })
    );
    r = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json'));
    assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'approved').status, 0);
    r = l.director('dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).session, 'mcp:W9');
    assert.equal(JSON.parse(l.director('collect', '--task', 'T1').stdout).task.state, 'reported_done');
  } finally {
    l.cleanup();
  }
});
test('a delivered task with a lost receipt and a prompt more than 100 messages back is collected without the owner', () => {
  const l = adopted();
  try {
    let r = l.faulty({ FAKE_T3_LOSE_RECEIPT: '1' }, 'dispatch', '--task', 'T1');
    assert.equal(JSON.parse(r.stdout).state, 'unknown');
    // The executor did the work and reported; between its prompt and its answer are 150 progress messages.
    l.write(w => {
      const answer = w.messages.W.pop();
      for (let i = 0; i < 150; i++)
        w.messages.W.push({ role: 'assistant', runId: 'run:thread:W:ordinal:1', text: 'working ' + i });
      w.messages.W.push(answer);
    });
    r = l.director('collect', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    const brief = JSON.parse(r.stdout);
    assert.equal(brief.task.state, 'reported_done', 'the run was found and its result collected');
    assert.equal(brief.execution.summary, 'did T1 as directed');
    assert.equal(l.read().messages.W.filter((m: any) => m.role === 'user').length, 1);
    assert.doesNotMatch(l.director('report').stdout, /delivery_unknown/);
  } finally {
    l.cleanup();
  }
});

// ---- v0.3.0: starting a project is one message to the manager. It finds the sessions, takes the owner's approval in the chat,
// and nobody keeps a terminal open for the relay.
const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (what: () => boolean, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (what()) return true;
    await sleep(200);
  }
  return what();
};
const relayOf = (l: any) => {
  try {
    const r = JSON.parse(readFileSync(join(l.mgr, 'instance', 'relay.json'), 'utf8'));
    process.kill(r.pid, 0);
    return r.pid as number;
  } catch {
    return null;
  }
};
const PLAN = {
  title: 'one step',
  readiness: { summary: 'nothing needed', items: [] },
  tasks: [
    {
      id: 'T1',
      goal: 'the step',
      criteria: ['AC1'],
      checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
    }
  ]
};

test('the manager finds its own session; a launch reference is named for what it is', () => {
  const l = lab();
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    let r = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /has 2 sessions; pass --manager with your own thread id \(M, M2\)/);
    l.write(w => {
      delete w.threads.M2;
    });
    r = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'mcp:launch:46368f1a');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /launch reference, not a thread id/);
    assert.match(r.stderr, /List the project's threads/);
    r = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(JSON.parse(r.stdout).manager, 'M');
  } finally {
    l.cleanup();
  }
});
test('a folder that is not yet a T3 project says what is missing instead of asking for ids', () => {
  const l = lab();
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    l.write(w => {
      delete w.threads.M;
      delete w.threads.M2;
    });
    const r = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /make this folder a T3 project and open a session in it/);
  } finally {
    l.cleanup();
  }
});
test("approval is given in the chat: the manager records the owner's words, and cannot approve without them", () => {
  const l = lab();
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    assert.equal(
      l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
      0
    );
    writeFileSync(join(l.mgr, 'plans', 'p.json'), JSON.stringify(PLAN));
    const hash = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
    let r = l.director('approve', '--hash', hash);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /when they approve in the chat, run this with --owner-said/);
    assert.equal(l.director('dispatch', '--task', 'T1').status, 1, 'nothing moves before approval');
    r = l.director('approve', '--hash', hash, '--owner-said', 'موافق، ابدأ');
    assert.equal(r.status, 0, r.stderr);
    const ev = JSON.parse(l.director('status', '--json').stdout).events.find((e: any) => e.type === 'plan_approved');
    assert.equal(ev.via, 'chat');
    assert.equal(ev.ownerSaid, 'موافق، ابدأ');
    assert.equal(ev.hash, hash);
    assert.equal(l.director('dispatch', '--task', 'T1').status, 0);
  } finally {
    l.cleanup();
  }
});
test('the relay starts by itself, wakes only a sleeping manager, and exits when the plan is done', async () => {
  const l = lab();
  let pid: number | null = null;
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    assert.equal(
      l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
      0
    );
    writeFileSync(join(l.mgr, 'plans', 'p.json'), JSON.stringify(PLAN));
    const hash = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
    assert.equal(relayOf(l), null, 'no relay before there is an approved plan');
    assert.equal(l.live('approve', '--hash', hash, '--owner-said', 'approved').status, 0);
    pid = relayOf(l);
    assert.ok(pid, 'approval started the relay; the owner did nothing');
    assert.match(l.live('report').stdout, /المتابعة التلقائية: تعمل/);
    const manual = l.live('watch', '--ticks', '1');
    assert.equal(manual.status, 1);
    assert.match(manual.stderr, /already running/);
    assert.equal(l.live('dispatch', '--task', 'T1').status, 0);
    assert.equal(relayOf(l), pid, 'a second relay is never started');
    // The manager is in its own turn (T3 shows it running): the evidence is gathered, but no message is queued behind that turn.
    l.write(w => {
      w.threads.M.status = 'running';
      w.threads.M.activeRunId = 'run:thread:M:ordinal:1';
    });
    assert.ok(
      await until(() => /T1: reported_done/.test(l.director('report').stdout)),
      'the relay gathered the result and ran the checks'
    );
    await sleep(2500);
    assert.equal((l.read().messages.M ?? []).length, 0, 'a busy manager is not messaged');
    // The manager ends its turn without collecting: now it is woken, once.
    l.write(w => {
      w.threads.M.status = 'completed';
      w.threads.M.activeRunId = null;
    });
    assert.ok(
      await until(() => (l.read().messages.M ?? []).some((m: any) => m.text.includes('"type":"evidence_ready"'))),
      'a sleeping manager is woken'
    );
    await sleep(2500);
    assert.equal((l.read().messages.M ?? []).filter((m: any) => m.role === 'user').length, 1);
    assert.equal(l.live('verify', '--task', 'T1').status, 0);
    assert.ok(
      await until(() => /تقدم الخطة المثبت: 1\/1/.test(l.director('report').stdout)),
      'the relay collected the verdict'
    );
    assert.ok(await until(() => relayOf(l) === null, 90000), 'the relay exits by itself when the plan is done');
    pid = null;
    assert.doesNotMatch(l.live('report').stdout, /المتابعة التلقائية/);
  } finally {
    if (pid)
      try {
        process.kill(pid, 'SIGTERM');
      } catch {}
    l.cleanup();
  }
});
test("the relay comes back with the manager's next command if it died, and can be stopped", async () => {
  const l = lab();
  let pid: number | null = null;
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    assert.equal(
      l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
      0
    );
    writeFileSync(join(l.mgr, 'plans', 'p.json'), JSON.stringify(PLAN));
    const hash = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
    assert.equal(l.live('approve', '--hash', hash, '--owner-said', 'approved').status, 0);
    pid = relayOf(l);
    assert.ok(pid);
    process.kill(pid!, 'SIGKILL');
    assert.ok(await until(() => relayOf(l) === null));
    // v0.13.9: a relay killed outright leaves its file, and the report says it was killed, not stopped.
    assert.match(l.live('report').stdout, /المتابعة التلقائية: قُتلت دون توقف نظيف/);
    assert.equal(l.live('collect').status, 0);
    const again = relayOf(l);
    assert.ok(again && again !== pid, 'the next command restarted it');
    pid = again;
    assert.match(l.live('watch', '--stop').stdout, /stopped/);
    assert.ok(await until(() => relayOf(l) === null));
    pid = null;
  } finally {
    if (pid)
      try {
        process.kill(pid, 'SIGTERM');
      } catch {}
    l.cleanup();
  }
});
test('refresh brings an existing manager folder up to date without touching its record or plans', () => {
  const l = lab();
  try {
    l.run(bin, 'new', '--dir', l.mgr);
    assert.equal(
      l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
      0
    );
    writeFileSync(join(l.mgr, 'plans', 'p.json'), JSON.stringify(PLAN));
    writeFileSync(join(l.mgr, 'AGENTS.md'), 'instructions from an older version');
    const before = l.director('status', '--json').stdout,
      r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'),
      readFileSync(join(dirname(bin), '..', 'templates', 'manager', 'AGENTS.md'), 'utf8')
    );
    assert.equal(readFileSync(join(l.mgr, 'AGENTS.md.before-refresh'), 'utf8'), 'instructions from an older version');
    assert.equal(l.director('status', '--json').stdout, before);
    assert.ok(existsSync(join(l.mgr, 'plans', 'p.json')));
  } finally {
    l.cleanup();
  }
});

// ---- v0.4.0: who works is the owner's decision, recorded in their words and changeable at any time (docs/RELATIONSHIPS.md).
const TARGET = '{"driverKind":"codex","model":"gpt-6.2-sol","options":{"effort":"high"}}';
const PLAN2 = {
  title: 'two steps',
  readiness: { summary: 'nothing needed', items: [] },
  tasks: ['T1', 'T2'].map((id, i) => ({
    id,
    goal: 'step ' + id,
    dependsOn: i ? ['T1'] : [],
    criteria: ['AC1'],
    checks: [{ id: 'AC1', argv: [process.execPath, '-e', 'process.exit(0)'] }]
  }))
};
const contractOf = (l: any, thread: string) =>
  promptContract(
    l
      .read()
      .messages[thread].filter((m: any) => m.role === 'user')
      .at(-1).text
  );
test("team: shown to anyone, changed only with the owner's words; a second session is added from T3 by thread and role", () => {
  const l = adopted();
  try {
    assert.deepEqual(JSON.parse(l.director('team').stdout).team, { tasks: {} });
    let r = l.director('team', '--subagents', 'Codex gpt-6.2-sol, high effort, two at once', '--target', TARGET);
    assert.equal(r.status, 1);
    assert.match(r.stderr, /owner's decision: pass the owner's words/);
    r = l.director('team', '--subagents', 'Codex', '--target', '{not json', '--owner-said', 'x');
    assert.equal(r.status, 1);
    assert.match(r.stderr, /--target must be JSON/);
    r = l.director(
      'team',
      '--coordinator',
      'Claude Opus 5.5, high',
      '--reviewer',
      'Claude Opus 5.5, high',
      '--subagents',
      'Codex gpt-6.2-sol, high effort, two at once',
      '--target',
      TARGET,
      '--owner-said',
      'المنسق أوبس والوكلاء كوديكس بجهد عالي'
    );
    assert.equal(r.status, 0, r.stderr);
    const out = JSON.parse(r.stdout);
    assert.deepEqual(out.team.subagents.target, JSON.parse(TARGET));
    assert.match(out.applies, /from the next send/);
    const report = l.director('report').stdout;
    assert.match(
      report,
      /الفريق \(قرار المالك\): الوكلاء الفرعيون: Codex gpt-6\.2-sol, high effort, two at once؛ المنسّق: Claude Opus 5\.5, high/
    );
    assert.equal(
      JSON.parse(l.director('status', '--json').stdout).events.find((e: any) => e.type === 'team_changed').ownerSaid,
      'المنسق أوبس والوكلاء كوديكس بجهد عالي'
    );
    // Another coordinator, chosen for one task: registered from what T3 reports, no hand-written record.
    l.write(w => {
      w.threads.W2 = {
        ...w.threads.W,
        threadId: 'W2',
        title: 'W2',
        link: 't3-thread://v2/env-1/W2',
        model: 'gpt-6.2-sol'
      };
    });
    assert.equal(
      l.director('session-add', '--thread', 'X', '--role', 'executor').status,
      1,
      'a session of another project is refused'
    );
    assert.equal(l.director('session-add', '--thread', 'W2', '--role', 'boss').status, 1);
    r = l.director('session-add', '--thread', 'W2', '--role', 'executor');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(JSON.parse(r.stdout), {
      registered: 'W2',
      role: 'executor',
      model: 'gpt-6.2-sol',
      folder: l.project
    });
    r = l.director('team', '--task', 'T1', '--session', 'W2', '--owner-said', 'T1 على منسق كوديكس');
    assert.equal(r.status, 0, r.stderr);
    assert.match(l.director('report').stdout, /   T1: جلسة: W2/);
    r = l.director('dispatch', '--task', 'T1');
    assert.equal(JSON.parse(r.stdout).session, 'W2');
    assert.deepEqual(contractOf(l, 'W2').team, {
      how: 'Codex gpt-6.2-sol, high effort, two at once',
      target: JSON.parse(TARGET)
    });
    r = l.director('team', '--task', 'T1', '--clear', 'session', '--owner-said', 'رجّعها');
    assert.deepEqual(JSON.parse(r.stdout).team.tasks, {});
  } finally {
    l.cleanup();
  }
});
test('the whole journey: one message to start, the owner picks the team, a sub-agent asks, the team changes mid-plan, the plan completes', () => {
  const l = lab();
  try {
    // Start: a manager folder, one session in it. No ids are typed by anyone.
    l.run(bin, 'new', '--dir', l.mgr);
    l.write(w => {
      delete w.threads.M2;
    });
    let r = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(
      l.director(
        'team',
        '--coordinator',
        'Claude Opus 5.5, high effort',
        '--reviewer',
        'Claude Opus 5.5, high effort',
        '--subagents',
        'Codex gpt-6.2-sol at high effort, two at once',
        '--target',
        TARGET,
        '--owner-said',
        'أوبس ينسّق، وكوديكس ينفّذ بجهد عالي'
      ).status,
      0
    );
    writeFileSync(join(l.mgr, 'plans', 'p.json'), JSON.stringify(PLAN2));
    const hash = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
    assert.equal(l.director('approve', '--hash', hash, '--owner-said', 'موافق').status, 0);
    // T1: the coordinator hands the work to a sub-agent session, and that sub-agent stops to ask the owner.
    r = l.faulty(
      { FAKE_T3_DELEGATING: '1' },
      'dispatch',
      '--task',
      'T1',
      '--direction',
      DIRECTION.first('start with the parser')
    );
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(contractOf(l, 'W').team, {
      how: 'Codex gpt-6.2-sol at high effort, two at once',
      target: JSON.parse(TARGET)
    });
    assert.match(l.read().messages.W[0].text, /You are this project's coordinator/);
    const asked = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(asked.needsOwner.reason, 'input_required');
    assert.deepEqual(asked.needsOwner.detail, ['sub-agent session mcp:kid (tests writer) is waiting for the owner']);
    assert.match(asked.next, /tell the owner now/);
    assert.match(
      l.director('report').stdout,
      /T1: blocked_external — input_required \(sub-agent session mcp:kid \(tests writer\) is waiting for the owner\)/
    );
    assert.equal(
      l.read().messages.W.filter((m: any) => m.role === 'user').length,
      1,
      'nothing is sent again while it waits'
    );
    // The owner answers in the sub-agent's session; it finishes, and the coordinator reports.
    const c = contractOf(l, 'W');
    l.write(w => {
      Object.assign(w.threads['mcp:kid'], { status: 'completed', activeRunId: null, pendingRequestCount: 0 });
      Object.assign(w.threads.W, { status: 'completed', activeRunId: null, blockedOnThreadWait: false });
      w.messages.W.push({
        role: 'assistant',
        runId: 'run:thread:W:ordinal:1',
        text: JSON.stringify({
          taskId: c.taskId,
          attemptId: c.attemptId,
          status: 'reported_done',
          summary: 'Sub-agent tests writer (Codex gpt-6.2-sol, high) wrote the parser; I ran the checks.',
          subagents: ['mcp:kid']
        })
      });
    });
    assert.equal(JSON.parse(l.director('collect', '--task', 'T1').stdout).task.state, 'reported_done');
    assert.equal(l.director('verify', '--task', 'T1').status, 0);
    assert.equal(JSON.parse(l.director('collect', '--task', 'T1').stdout).task.state, 'verified_done');
    // Mid-plan the owner changes who does T2. The plan and its approval are not touched.
    r = l.director(
      'team',
      '--task',
      'T2',
      '--subagents',
      'Claude Opus 5.5 at max effort, one at a time',
      '--target',
      '{"providerInstanceId":"claudeAgent","model":"claude-opus-5-5","options":{"effort":"max"}}',
      '--owner-said',
      'المهمة الثانية على أوبس بأقصى جهد'
    );
    assert.equal(r.status, 0, r.stderr);
    r = l.director('dispatch', '--task', 'T2');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(contractOf(l, 'W').team.how, 'Claude Opus 5.5 at max effort, one at a time');
    assert.equal(contractOf(l, 'W').team.target.options.effort, 'max');
    assert.equal(JSON.parse(l.director('collect', '--task', 'T2').stdout).task.state, 'reported_done');
    assert.equal(l.director('verify', '--task', 'T2').status, 0);
    l.director('collect', '--task', 'T2');
    const end = l.director('report').stdout;
    assert.match(end, /تقدم الخطة المثبت: 2\/2/);
    assert.match(end, /   T2: وكلاء فرعيون: Claude Opus 5\.5 at max effort/);
    const st = JSON.parse(l.director('status', '--json').stdout);
    assert.equal(st.control.approved, hash);
    assert.equal(
      st.events.filter((e: any) => e.type === 'plan_approved').length,
      1,
      'one approval for the whole journey'
    );
    assert.deepEqual(
      st.events.filter((e: any) => e.type === 'team_changed').map((e: any) => [e.scope, e.ownerSaid]),
      [
        ['plan', 'أوبس ينسّق، وكوديكس ينفّذ بجهد عالي'],
        ['T2', 'المهمة الثانية على أوبس بأقصى جهد']
      ]
    );
    assert.deepEqual(
      st.attempts.filter((a: any) => a.kind === 'execute').map((a: any) => a.team.how),
      ['Codex gpt-6.2-sol at high effort, two at once', 'Claude Opus 5.5 at max effort, one at a time']
    );
    assert.deepEqual(
      readdirSync(l.project).sort(),
      ['app.txt'],
      'nothing was written into the project by the manager side'
    );
  } finally {
    l.cleanup();
  }
});
