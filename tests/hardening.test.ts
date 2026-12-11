import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { mkdirSync, writeFileSync, readFileSync, existsSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fixture, plan, approve } from './helpers.ts';
import { Director } from '../src/director.ts';
import { executeCheck, fingerprint, groupAlive } from '../src/evidence.ts';
import { CliAdapter } from '../src/t3.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
async function until(predicate: () => boolean, timeout = 4000) {
  const start = Date.now();
  while (!predicate()) {
    if (Date.now() - start > timeout) throw new Error('bounded test wait expired');
    await sleep(15);
  }
}
async function finishedWorker(f: ReturnType<typeof fixture>) {
  await f.d.dispatch('T1', 'worker', f.adapter);
  const a = f.d.status().attempts[0];
  f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
  await f.d.tick(f.adapter);
}

test('check completion also removes a TERM-resistant descendant after its parent exits', async () => {
  const f = fixture();
  try {
    const child = `process.on('SIGTERM',()=>{});setInterval(()=>{},50)`;
    const script = `const{spawn}=require('node:child_process');const{writeFileSync}=require('node:fs');const p=spawn(process.execPath,['-e',${JSON.stringify(child)}],{stdio:'inherit'});writeFileSync('pid',String(p.pid));p.unref();process.exit(0)`;
    // The limit is not what this test is about: 500 ms was sometimes less than a loaded machine needs to start Node (seen once by a reviewer
    // as a null exit code), so the check gets room and the test still only waits for the parent to exit.
    const result = await executeCheck(f.project, [process.execPath, '-e', script], 10000);
    assert.equal(result.quiescent, true);
    assert.equal(result.exitCode, 0);
    const pid = Number(readFileSync(join(f.project, 'pid'), 'utf8'));
    // A zombie is quiescent; a running descendant is not.
    let alive = false;
    try {
      alive =
        !spawnSync('ps', ['-o', 'stat=', '-p', String(pid)], { encoding: 'utf8' })
          .stdout.trim()
          .startsWith('Z') && spawnSync('ps', ['-p', String(pid)]).status === 0;
    } catch {}
    assert.equal(alive, false, 'owned descendant survived the supervisor');
  } finally {
    f.cleanup();
  }
});

test('crashing the relay leaves a bounded check, and restart blocks a writer until quiescent', async () => {
  const f = fixture();
  let group: number | undefined;
  let runner: ReturnType<typeof spawn> | undefined;
  try {
    mkdirSync(join(f.project, 'build'));
    const p: any = plan();
    p.tasks[0].checks = [
      {
        id: 'AC1',
        timeoutMs: 1400,
        argv: [
          process.execPath,
          '-e',
          "require('node:fs').writeFileSync('build/started','yes');setInterval(()=>{},100)"
        ]
      }
    ];
    f.d.approve(f.d.setPlan(p));
    await finishedWorker(f);
    runner = spawn(
      process.execPath,
      ['--experimental-strip-types', fileURLToPath(new URL('./check-runner.ts', import.meta.url)), f.d.file],
      { stdio: ['ignore', 'ignore', 'pipe'] }
    );
    let error = '';
    runner.stderr!.on('data', b => {
      error += b.toString();
    });
    try {
      await until(() => existsSync(join(f.project, 'build/started')));
    } catch {
      throw new Error('check runner failed to start: ' + error);
    }
    group = f.d.all('check-job').find(j => j.state === 'started')?.pid;
    assert.ok(group);
    const closed = new Promise(r => runner!.once('close', r));
    runner.kill('SIGKILL');
    await closed;
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').reason, 'check_process_unresolved');
    assert.equal(f.d.task('T1').quiescent, false);
    await assert.rejects(f.d.dispatch('T1', 'worker', f.adapter), /pending|quiescence/);
    await until(() => groupAlive(group!) === false);
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').state, 'awaiting_owner');
    assert.equal(f.d.task('T1').reason, 'check_interrupted');
    f.d.retry('T1');
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.equal(f.d.status().attempts.length, 1);
  } finally {
    if (runner?.exitCode === null) runner.kill('SIGKILL');
    if (group && groupAlive(group) === true) process.kill(-group, 'SIGKILL');
    f.cleanup();
  }
});

test('a missing check executable records environmental evidence without spending a repair', async () => {
  const f = fixture();
  try {
    const p = plan();
    p.tasks[0].checks[0].argv = [join(f.root, 'absent-executable')];
    f.d.approve(f.d.setPlan(p));
    await finishedWorker(f);
    const e = await f.d.runChecks('T1');
    assert.equal(e.passed, false);
    assert.equal(e.results[0].spawnError, 'ENOENT');
    assert.equal(f.d.task('T1').reason, 'check_environment');
    assert.equal(f.d.task('T1').repairs, 0);
    assert.ok(e.manifest.policy);
  } finally {
    f.cleanup();
  }
});

test('fingerprints detect execution mode and explicitly approved ignored build inputs', () => {
  const f = fixture();
  try {
    writeFileSync(join(f.project, 'tool'), 'echo test\n', { mode: 0o644 });
    const a = fingerprint(f.project);
    chmodSync(join(f.project, 'tool'), 0o755);
    assert.notEqual(fingerprint(f.project).hash, a.hash);
    mkdirSync(join(f.project, 'build'));
    writeFileSync(join(f.project, 'build', 'input'), 'first');
    const b = fingerprint(f.project, ['build/input']);
    writeFileSync(join(f.project, 'build', 'input'), 'changed');
    assert.notEqual(fingerprint(f.project, ['build/input']).hash, b.hash);
    assert.throws(() => fingerprint(f.project, ['../outside']), /include/);
    assert.throws(() => fingerprint(f.project, ['.env']), /include/);
  } finally {
    f.cleanup();
  }
});

test('invalid session registration cannot leave an approved worktree behind', () => {
  const f = fixture();
  try {
    const before = f.d.binding().workspaceRoots;
    assert.throws(
      () =>
        f.d.registerSession(
          { threadId: 'bad', projectId: 'p', workspace: f.management, role: 'alien' as any },
          { authorizeWorkspace: true }
        ),
      /role/
    );
    assert.deepEqual(f.d.binding().workspaceRoots, before);
    assert.equal(f.d.get('session', 'bad'), null);
  } finally {
    f.cleanup();
  }
});

test('failed live initialization leaves no database, so corrected initialization can succeed', () => {
  const f = fixture();
  try {
    const cli = fileURLToPath(new URL('../src/cli.ts', import.meta.url));
    const state = join(f.root, 'new-state.sqlite');
    const binding = join(f.root, 'binding.json');
    writeFileSync(binding, JSON.stringify({ ...f.d.binding(), sessions: f.d.all('session') }));
    const args = ['--experimental-strip-types', cli, 'init', '--state', state, '--binding', binding];
    const fail = spawnSync(process.execPath, args, {
      env: { ...process.env, T3_BIN: join(f.root, 'missing-t3') },
      encoding: 'utf8'
    });
    assert.equal(fail.status, 1);
    assert.equal(existsSync(state), false);
    const success = spawnSync(process.execPath, [...args, '--offline'], { encoding: 'utf8' });
    assert.equal(success.status, 0, success.stderr);
    const d = new Director(state, { readOnly: true });
    try {
      assert.equal(d.binding().projectId, 'p');
    } finally {
      d.close();
    }
  } finally {
    f.cleanup();
  }
});

test('changing manager preserves delivered events and reconciles unknown delivery at its original destination', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.eventOnce('done', { type: 'test' });
    await f.d.tick(f.adapter);
    assert.equal(f.d.get('inbox', 'done').notification, 'delivered');
    f.adapter.uncertain = true;
    f.d.eventOnce('uncertain', { type: 'test' });
    await f.d.tick(f.adapter);
    f.adapter.uncertain = false;
    f.d.setManager('manager-2');
    const original = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id =>
      id === 'manager-2' ? { ...(await original('manager')), threadId: id } : original(id);
    f.d.eventOnce('new', { type: 'test' });
    await f.d.tick(f.adapter);
    assert.equal(f.d.get('inbox', 'uncertain').notification, 'delivered');
    assert.equal(f.d.get('inbox', 'uncertain').notificationThreadId, 'manager');
    assert.equal(f.adapter.sends.filter(s => s.marker === '[DIRECTOR-EVENT:done]').length, 1);
    assert.equal(f.adapter.sends.find(s => s.marker === '[DIRECTOR-EVENT:new]')?.threadId, 'manager-2');
  } finally {
    f.cleanup();
  }
});

test('known provider or worker quota reset times survive in durable task state', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const reset = '2026-12-02T03:00:00+03:00';
    await f.d.dispatch('T1', 'worker', f.adapter);
    let a = f.d.status().attempts[0];
    f.adapter.observations.set(a.runId, {
      runId: a.runId,
      status: 'failed',
      hasLiveChildren: false,
      reason: 'quota',
      retryAt: reset
    });
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').retryAt, '2026-12-02T00:00:00.000Z');
    f.d.retry('T1');
    await f.d.dispatch('T1', 'worker', f.adapter);
    a = f.d.status().attempts[1];
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'blocked_external', reason: 'quota', retryAt: reset });
    await f.d.tick(f.adapter);
    assert.equal(f.d.task('T1').retryAt, '2026-12-02T00:00:00.000Z');
    assert.equal(f.d.task('T1').repairs, 0);
  } finally {
    f.cleanup();
  }
});

test('a dense dependency graph validates in linear graph work, rather than enumerating paths', () => {
  const f = fixture();
  try {
    const p = plan(60);
    p.tasks.forEach((t, i) => {
      t.dependsOn = p.tasks.slice(0, i).map(x => x.id);
    });
    const start = Date.now();
    f.d.setPlan(p);
    assert.ok(Date.now() - start < 1000);
  } finally {
    f.cleanup();
  }
});

test('an unavailable first executor does not hide another approved active session', async () => {
  const f = fixture();
  try {
    approve(f.d);
    f.d.registerSession({
      threadId: 'worker-2',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'approved-model'
    });
    const original = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id => (id === 'worker' ? { ...(await original(id)), status: 'running' } : original(id));
    await f.d.tick(f.adapter, { advance: true });
    assert.equal(f.d.status().attempts[0].threadId, 'worker-2');
  } finally {
    f.cleanup();
  }
});

test('null worktree metadata requires native project membership and an exact base, never a subdirectory', async () => {
  const f = fixture();
  try {
    const t = {
      threadId: 'worker',
      projectId: 'p',
      link: 'https://app.t3.codes/threads/env/worker',
      status: 'completed',
      worktreePath: null,
      pendingBackgroundTasks: []
    };
    const calls: string[][] = [];
    const a = new CliAdapter(f.d, {
      call: async args => {
        calls.push(args);
        if (args[1] === 'show') return { thread: t, messages: [] };
        if (args[3] === f.d.binding().root) return [t];
        throw new Error('No T3 Code project matches the requested project');
      }
    });
    assert.equal((await a.inspect('worker')).workspace, f.d.binding().root);
    assert.equal(calls.length, 3);
    const subdir = join(f.d.binding().root, 'nested');
    mkdirSync(subdir);
    await assert.rejects(
      a.readExpected('worker', { projectId: 'p', environmentId: 'env', workspace: subdir }),
      /former worktree/
    );
    const misleading = new CliAdapter(f.d, { call: async args => (args[1] === 'show' ? { thread: t } : [t]) });
    await assert.rejects(misleading.inspect('worker'), /subdirectory/);
  } finally {
    f.cleanup();
  }
});

test('an allowed replacement model still requires updating the selected session registration', async () => {
  const f = fixture();
  try {
    const p = plan();
    p.allowedModels.push('another-approved-model');
    f.d.approve(f.d.setPlan(p));
    const inspect = f.adapter.inspect.bind(f.adapter);
    f.adapter.inspect = async id => ({ ...(await inspect(id)), model: 'another-approved-model' });
    await assert.rejects(f.d.dispatch('T1', 'worker', f.adapter), /model changed/);
    assert.equal(f.adapter.sends.length, 0);
    f.d.registerSession({
      threadId: 'worker',
      projectId: 'p',
      workspace: f.project,
      role: 'executor',
      model: 'another-approved-model'
    });
    await f.d.dispatch('T1', 'worker', f.adapter);
    assert.equal(f.d.task('T1').state, 'running');
  } finally {
    f.cleanup();
  }
});

test('a pause after preparing the outbox but before calling transport is known not sent', async () => {
  const f = fixture();
  try {
    const p = plan();
    p.maxRuns = 1;
    f.d.approve(f.d.setPlan(p));
    f.d.spend('spend the one run'); // v0.13.1 (B3): one run for two needed: the owner's choice first
    const original = f.d.tx.bind(f.d);
    let paused = false;
    f.d.tx = function (fn: any): any {
      const result = original(fn);
      if (!paused && this.all('outbox').some((o: any) => o.state === 'prepared')) {
        paused = true;
        this.pause();
      }
      return result;
    };
    const attempt = await f.d.dispatch('T1', 'worker', f.adapter);
    assert.equal(attempt.outcome, 'not_sent');
    assert.equal(f.adapter.sends.length, 0);
    assert.equal(f.d.task('T1').state, 'ready');
    f.d.resume();
    await f.d.dispatch('T1', 'worker', f.adapter);
    assert.equal(f.d.task('T1').state, 'running');
    assert.equal(f.adapter.sends.length, 1);
  } finally {
    f.cleanup();
  }
});
