// v0.13.6: T3 Code 0.1.16 leaves `pendingBackgroundTasks` and `blockedOnThreadWait` out of `thread show --json` when there is none, where
// 0.1.13 always printed them. The engine reads T3's version and takes an absent field as none only on a version whose source proves it
// (docs/T3-0.1.16-COMPAT.md). The shapes are tests/fixtures/t3-0.1.16, derived from T3's source, not captured live.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, chmodSync } from 'node:fs';
import { join } from 'node:path';
import { CliAdapter, cliCall, parseT3Version, readAsNewest, t3ShapeLost, T3_NEWEST, T3_VERIFIED } from '../src/t3.ts';
import { judgeWriters, NotSent } from '../src/director.ts';
import { fixture, approve } from './helpers.ts';

const dir = join(import.meta.dirname, 'fixtures', 't3-0.1.16'),
  load = (name: string) => JSON.parse(readFileSync(join(dir, name), 'utf8')),
  VERSION = readFileSync(join(dir, 'version.txt'), 'utf8'),
  NEXT_RUN = 'run:thread:worker:ordinal:2';
/**
 * A `t3` that prints what 0.1.16's source says it prints. Only identity is rewritten to the test binding; every state field, and every
 * field left out, is the fixture's. `version` is what `t3 --version` prints, or the error it fails with.
 */
function t3(f: any, o: { version: string | Error; show: () => any; sent?: () => any }) {
  const b = f.d.binding(),
    log: string[][] = [];
  const adapter = new CliAdapter(f.d, {
    call: async (args, _input, options) => {
      log.push(args);
      if (args[0] === '--version') {
        assert.equal(options?.text, true, 'the version is read as text, not JSON');
        if (o.version instanceof Error) throw o.version;
        return o.version;
      }
      if (args[1] === 'list') {
        if (args[3] === b.root) return [{ ...load('09-thread-list.json')[0], threadId: 'worker', projectId: 'p' }];
        throw new Error('T3 CLI exit 1: No T3 Code project matches');
      }
      if (args[1] === 'send')
        return o.sent ? o.sent() : { ...load('07-send-started.json'), threadId: 'worker', runId: NEXT_RUN };
      const x = o.show(),
        n = Number(args[args.indexOf('--messages') + 1]);
      return {
        ...x,
        thread: {
          ...x.thread,
          threadId: args[2],
          projectId: 'p',
          link: `t3-thread://v2/env/${args[2]}`,
          model: 'approved-model'
        },
        messages: n ? x.messages.slice(-n) : []
      };
    }
  });
  return { adapter, log, versions: () => log.filter(a => a[0] === '--version').length };
}
const without = (x: any, ...keys: string[]) => ({
  ...x,
  thread: Object.fromEntries(Object.entries(x.thread).filter(([k]) => !keys.includes(k)))
});

test('the fixtures are 0.1.16 as its source prints them: the background fields left out when empty, present when not', () => {
  for (const name of ['01-coordinator-idle-new.json', '02-coordinator-completed.json', '05-coordinator-running.json']) {
    const t = load(name).thread;
    assert.ok(!('pendingBackgroundTasks' in t) && !('blockedOnThreadWait' in t), name);
    assert.equal(typeof t.pendingRequestCount, 'number', name);
  }
  assert.equal(load('03-coordinator-command-pending.json').thread.pendingBackgroundTasks.length, 1);
  assert.equal(load('03-coordinator-command-pending.json').thread.status, 'completed');
  assert.equal(load('06-manager-blocked-on-thread-wait.json').thread.blockedOnThreadWait, true);
  // The thread list still prints both, always.
  assert.deepEqual(
    [load('09-thread-list.json')[0].pendingBackgroundTasks, load('09-thread-list.json')[0].blockedOnThreadWait],
    [[], false]
  );
  assert.equal(T3_VERIFIED['0.1.16'].omitsEmpty, true);
  for (const v of ['0.1.13', '0.1.14', '0.1.15']) assert.equal(T3_VERIFIED[v].omitsEmpty, false, v);
});

test('the version read: `t3 v0.1.16` parsed; garbage, a non-zero exit and a missing binary are unknown; read once', async () => {
  assert.equal(parseT3Version(VERSION), '0.1.16');
  assert.equal(
    parseT3Version('\x1b[1mt3\x1b[0m \x1b[2mv\x1b[0m\x1b[1m0.1.16\x1b[0m\n'),
    '0.1.16',
    'the colours of a terminal'
  );
  assert.equal(parseT3Version('t3 v0.1.16-nightly.20261212.6106\n'), '0.1.16-nightly.20261212.6106');
  for (const garbage of [
    '',
    'hello',
    't3 version 0.1.16',
    't3 v0.1\n',
    't3 v0.1.16\nmore',
    '{"thread":{}}',
    null,
    {},
    16
  ])
    assert.equal(parseT3Version(garbage), null, JSON.stringify(garbage));
  const f = fixture();
  try {
    for (const [version, want] of [
      [VERSION, '0.1.16'],
      ['nonsense\n', null],
      [new Error('T3 CLI exit 2: unknown flag'), null]
    ] as const) {
      const w = t3(f, { version: version as any, show: () => load('01-coordinator-idle-new.json') });
      assert.equal(await w.adapter.t3Version(), want);
      await w.adapter.inspect('worker');
      await w.adapter.inspect('worker');
      if (want) assert.equal(w.versions(), 1, 'read once per process');
    }
    // A version that could not be read is not kept for ever: a long-lived relay asks again after a minute, and not before (v0.13.6, lead).
    let answer: string | Error = new Error('T3 CLI exit 1: busy');
    const later = t3(f, { version: VERSION, show: () => load('01-coordinator-idle-new.json') });
    later.adapter.call = (async (args: string[], input?: string, options?: any) => {
      if (args[0] === '--version') {
        later.log.push(args);
        if (answer instanceof Error) throw answer;
        return answer;
      }
      return (t3(f, { version: VERSION, show: () => load('01-coordinator-idle-new.json') }).adapter.call as any)(
        args,
        input,
        options
      );
    }) as any;
    assert.equal(await later.adapter.t3Version(), null);
    answer = VERSION;
    assert.equal(await later.adapter.t3Version(), null, 'within the minute: not asked again');
    assert.equal(later.versions(), 1);
    (later.adapter as any).t3.at -= 61000;
    assert.equal(await later.adapter.t3Version(), '0.1.16', 'after a minute: asked again');
    assert.equal(later.versions(), 2);
    // Through the real process boundary: a `t3` that is not there, one that exits non-zero, one that prints the version.
    assert.equal(await new CliAdapter(f.d, { binary: join(f.root, 'no-such-t3') }).t3Version(), null);
    const fake = (name: string, body: string) => {
      const p = join(f.root, name);
      writeFileSync(p, `#!/bin/sh\n${body}\n`);
      chmodSync(p, 0o755);
      return p;
    };
    assert.equal(await new CliAdapter(f.d, { binary: fake('t3-exit', 'echo "t3 v0.1.16"; exit 3') }).t3Version(), null);
    const printing = fake('t3-version', '[ "$1" = "--version" ] && [ "$#" = 1 ] && printf "t3 v0.1.16\\n"');
    assert.equal(await cliCall(printing)(['--version'], undefined, { text: true }), 't3 v0.1.16\n');
    assert.equal(await new CliAdapter(f.d, { binary: printing }).t3Version(), '0.1.16');
  } finally {
    f.cleanup();
  }
});

test('0.1.16, an idle coordinator with the field left out: dispatch proceeds (the case that failed on the owner Mac)', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const w = t3(f, { version: VERSION, show: () => load('01-coordinator-idle-new.json') });
    const live = await w.adapter.inspect('worker');
    assert.equal(live.hasLiveChildren, false);
    assert.equal(live.backgroundUnknown, undefined);
    // `./director dispatch --task T1`, no session named: the engine picks the idle executor.
    await f.d.dispatch('T1', null, w.adapter);
    const a = f.d.all('attempt')[0];
    assert.equal(a.runId, NEXT_RUN);
    assert.equal(a.threadId, 'worker');
    assert.equal(f.d.task('T1').state, 'running');
    assert.equal(w.log.filter(x => x[1] === 'send').length, 1);
  } finally {
    f.cleanup();
  }
});

test('0.1.16, the field present and not empty: working, refused as before', async () => {
  for (const name of ['03-coordinator-command-pending.json', '04-coordinator-subagent-pending.json']) {
    const f = fixture();
    try {
      approve(f.d);
      const w = t3(f, { version: VERSION, show: () => load(name) });
      assert.equal((await w.adapter.inspect('worker')).hasLiveChildren, true, name);
      await assert.rejects(
        f.d.dispatch('T1', 'worker', w.adapter),
        /^Error: session busy or descendants unknown$/,
        name
      );
      assert.equal(w.log.filter(x => x[1] === 'send').length, 0, 'nothing sent');
      assert.equal(w.versions(), 0, 'a present field needs no version');
      // After the run: the command keeps the session busy; the sub-agent holds it in `waiting`, which the record reads as delegated work.
      const o = await w.adapter.observe('worker', load(name).thread.latestRunId);
      assert.equal(o.status, name.startsWith('03') ? 'completed' : 'running', name);
      if (name.startsWith('03')) assert.equal(o.hasLiveChildren, true, name);
      assert.equal(judgeWriters({}, o, null).state, 'working', name);
    } finally {
      f.cleanup();
    }
  }
});

test('0.1.16, `blockedOnThreadWait` left out: read as false; printed true: true', async () => {
  const f = fixture();
  try {
    const run = load('05-coordinator-running.json').thread.activeRunId;
    const o = await t3(f, { version: VERSION, show: () => load('05-coordinator-running.json') }).adapter.observe(
      'worker',
      run
    );
    assert.equal(o.status, 'running');
    assert.equal(o.hasLiveChildren, false);
    // A turn over, held in `waiting` with no question open: the look that reports what T3 said.
    const held = load('05-coordinator-running.json');
    held.thread = { ...held.thread, status: 'waiting', activeRunId: null };
    const quiet = await t3(f, { version: VERSION, show: () => held }).adapter.observe('worker', run);
    assert.equal(quiet.reason, 'delegated_work');
    assert.equal(quiet.seen?.blockedOnThreadWait, false, 'T3 said nothing, and on 0.1.16 that is false');
    const blocked = await t3(f, {
      version: VERSION,
      show: () => load('06-manager-blocked-on-thread-wait.json')
    }).adapter.observe('worker', run);
    assert.equal(blocked.status, 'running', 'waiting on a thread is work, not a question');
    const w = t3(f, { version: VERSION, show: () => load('05-coordinator-running.json') }).adapter;
    assert.equal((await w.background(load('05-coordinator-running.json').thread)).blocked, false);
    assert.equal((await w.background(load('06-manager-blocked-on-thread-wait.json').thread)).blocked, true);
  } finally {
    f.cleanup();
  }
});

// v0.13.10: a version newer than every verified one is read as the newest when its output keeps the shape (tests at the end of this file);
// what is still refused: an older version not in the table, a version that cannot be read.
test('an older T3 version not in the table, or one that cannot be read, with the field left out: refused, the sentence names the version', async () => {
  for (const [version, said] of [
    [
      't3 v0.1.16-nightly.20261219.6200\n',
      /T3 0\.1\.16-nightly\.20261219\.6200 is older than this engine's newest verified version and not one it was verified with \(verified: 0\.1\.13, 0\.1\.14, 0\.1\.15, 0\.1\.16, 0\.1\.17\)/
    ],
    ['not a version', /the T3 version could not be read \(`t3 --version`\)/],
    [new Error('T3 CLI exit 1: boom'), /the T3 version could not be read/]
  ] as const) {
    const f = fixture();
    try {
      approve(f.d);
      const w = t3(f, { version: version as any, show: () => load('01-coordinator-idle-new.json') });
      const live = await w.adapter.inspect('worker');
      assert.equal(live.hasLiveChildren, null);
      await assert.rejects(f.d.dispatch('T1', 'worker', w.adapter), (e: any) => {
        assert.match(e.message, /^session busy or descendants unknown: /);
        assert.match(e.message, said);
        assert.match(e.message, /a stop for the owner \(update Project Director, or use a verified T3\)/);
        return true;
      });
      // With no session named, the reason reaches the manager whole through the list of sessions skipped.
      await assert.rejects(f.d.dispatch('T1', null, w.adapter), (e: any) => {
        assert.match(e.message, /^no eligible executor session: worker: session busy or descendants unknown: /);
        assert.match(e.message, said);
        assert.match(e.message, /never a reason to send outside the record or to wrap `t3`$/);
        return true;
      });
      assert.equal(w.log.filter(x => x[1] === 'send').length, 0, 'nothing sent');
      // The writers gate after a run says the same.
      const o = await w.adapter.observe('worker', load('02-coordinator-completed.json').thread.latestRunId);
      const done = await t3(f, {
        version: version as any,
        show: () => load('02-coordinator-completed.json')
      }).adapter.observe('worker', load('02-coordinator-completed.json').thread.latestRunId);
      assert.ok(o);
      assert.equal(done.status, 'completed');
      assert.equal(done.hasLiveChildren, null);
      const gate = judgeWriters({}, done, null);
      assert.equal(gate.state, 'unknown');
      assert.match(gate.why.join('\n'), said);
    } finally {
      f.cleanup();
    }
  }
});

test('a verified version that always prints the field (0.1.13) and leaves it out: unknown, as before, without the version sentence', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const w = t3(f, { version: 't3 v0.1.13\n', show: () => load('01-coordinator-idle-new.json') });
    assert.equal((await w.adapter.inspect('worker')).hasLiveChildren, null);
    await assert.rejects(f.d.dispatch('T1', 'worker', w.adapter), /^Error: session busy or descendants unknown$/);
    const done = await t3(f, {
      version: 't3 v0.1.13\n',
      show: () => load('02-coordinator-completed.json')
    }).adapter.observe('worker', load('02-coordinator-completed.json').thread.latestRunId);
    assert.deepEqual(judgeWriters({}, done, null).why, [
      'T3 did not say whether the coordinator session has background work pending'
    ]);
    // 0.1.16 after the same run: nothing pending, proven quiet.
    const now = await t3(f, { version: VERSION, show: () => load('02-coordinator-completed.json') }).adapter.observe(
      'worker',
      load('02-coordinator-completed.json').thread.latestRunId
    );
    assert.equal(now.result?.status, 'reported_done');
    assert.deepEqual(judgeWriters({}, now, null), { state: 'quiet', why: [] });
  } finally {
    f.cleanup();
  }
});

test('0.1.16 answers an open question with the message: no send into a session with a request open, and an "answered" receipt is not a run', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const asking = () => ({
      ...load('01-coordinator-idle-new.json'),
      thread: { ...load('01-coordinator-idle-new.json').thread, pendingRequestCount: 1 }
    });
    const w = t3(f, { version: VERSION, show: asking });
    await assert.rejects(
      f.d.dispatch('T1', 'worker', w.adapter),
      /session has 1 question\(s\) or approval\(s\) open in T3; they are answered there, in T3, before anything is sent to it/
    );
    assert.equal(w.log.filter(x => x[1] === 'send').length, 0, 'nothing sent');
    const r = t3(f, {
      version: VERSION,
      show: () => load('01-coordinator-idle-new.json'),
      sent: () => ({ ...load('08-send-answered.json'), threadId: 'worker' })
    });
    await assert.rejects(r.adapter.send('worker', '[m]\nwork', '[m]'), (e: any) => {
      assert.ok(!(e instanceof NotSent), 'it reached T3: not a provable not-sent');
      assert.match(e.message, /T3 took the dispatch as the answer to a question open in the session, not as a new run/);
      return true;
    });
  } finally {
    f.cleanup();
  }
});

test('a fake without the field that does not know `--version` (every earlier test) reads as before: unknown', async () => {
  const f = fixture();
  try {
    const t = without(load('03-coordinator-command-pending.json'), 'pendingBackgroundTasks');
    const a = new CliAdapter(f.d, {
      call: async args =>
        args[1] === 'list'
          ? args[3] === f.d.binding().root
            ? [{ threadId: 'worker', projectId: 'p' }]
            : Promise.reject(new Error('No T3 Code project matches'))
          : { ...t, thread: { ...t.thread, threadId: 'worker', projectId: 'p', link: 't3-thread://v2/env/worker' } }
    });
    const live = await a.inspect('worker');
    assert.equal(live.hasLiveChildren, null);
    assert.match(String(live.backgroundUnknown), /the T3 version could not be read/);
  } finally {
    f.cleanup();
  }
});

// v0.13.10: the project must not stop at every T3 update. A version newer than every verified one, whose thread detail still has every field
// the engine reads, is read as the newest verified one, said once in the record and in the report; one that lost a field stops as before.
test('v0.13.10: 0.1.17 is verified: an idle coordinator with the field left out is dispatched, and nothing is said about the version', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const w = t3(f, { version: 't3 v0.1.17\n', show: () => load('01-coordinator-idle-new.json') });
    assert.equal((await w.adapter.inspect('worker')).hasLiveChildren, false);
    await f.d.dispatch('T1', 'worker', w.adapter);
    assert.equal(w.log.filter(x => x[1] === 'send').length, 1);
    assert.equal(f.d.all('event').filter((e: any) => e.type === 't3_read_as').length, 0);
  } finally {
    f.cleanup();
  }
});
test('v0.13.10: a newer T3 with the same shape is read as 0.1.17: dispatched, kept once as t3_read_as; work it shows is still refused', async () => {
  for (const version of ['t3 v0.1.18\n', 't3 v0.2.0-nightly.20270101.1\n', 't3 v0.1.17-nightly.20261215.6253\n']) {
    const f = fixture();
    try {
      approve(f.d);
      const v = parseT3Version(version)!;
      const w = t3(f, { version, show: () => load('01-coordinator-idle-new.json') });
      assert.equal((await w.adapter.inspect('worker')).hasLiveChildren, false, version);
      await f.d.dispatch('T1', 'worker', w.adapter);
      assert.equal(w.log.filter(x => x[1] === 'send').length, 1, version);
      await w.adapter.inspect('worker');
      const seen = f.d.all('event').filter((e: any) => e.type === 't3_read_as');
      assert.deepEqual(
        seen.map((e: any) => [e.version, e.as]),
        [[v, '0.1.17']],
        'kept once'
      );
      // Work the newer T3 does print is read as work, exactly as before.
      const busy = t3(f, { version, show: () => load('03-coordinator-command-pending.json') });
      assert.equal((await busy.adapter.inspect('worker')).hasLiveChildren, true, version);
    } finally {
      f.cleanup();
    }
  }
});
test('v0.13.10: a newer T3 whose thread detail lost or changed a field the engine reads stops as before, naming the fields', async () => {
  const f = fixture();
  try {
    approve(f.d);
    const broken = () => {
      const x = without(load('01-coordinator-idle-new.json'), 'pendingRequestCount');
      return { ...x, thread: { ...x.thread, runCount: '0' } };
    };
    const w = t3(f, { version: 't3 v0.1.18\n', show: broken });
    const live = await w.adapter.inspect('worker');
    assert.equal(live.hasLiveChildren, null);
    await assert.rejects(f.d.dispatch('T1', 'worker', w.adapter), (e: any) => {
      assert.match(
        e.message,
        /T3 0\.1\.18 is newer than this engine's newest verified version, but its thread detail lost or changed what the engine reads \(runCount, pendingRequestCount\)/
      );
      assert.match(e.message, /a stop for the owner \(update Project Director, or use a verified T3\)/);
      return true;
    });
    assert.equal(w.log.filter(x => x[1] === 'send').length, 0, 'nothing sent');
    assert.equal(f.d.all('event').filter((e: any) => e.type === 't3_read_as').length, 0);
  } finally {
    f.cleanup();
  }
});
test('v0.13.10: the shape and the newest verified version, as the engine reads them', () => {
  assert.equal(T3_NEWEST, '0.1.17');
  assert.deepEqual(t3ShapeLost(load('01-coordinator-idle-new.json').thread), []);
  assert.deepEqual(t3ShapeLost(load('05-coordinator-running.json').thread), []);
  assert.equal(readAsNewest('0.1.18', load('01-coordinator-idle-new.json').thread), '0.1.17');
  assert.equal(
    readAsNewest('0.1.17', load('01-coordinator-idle-new.json').thread),
    null,
    'a verified version is read from the table'
  );
  assert.equal(readAsNewest('0.1.12', load('01-coordinator-idle-new.json').thread), null, 'older: never');
  assert.equal(readAsNewest(null, load('01-coordinator-idle-new.json').thread), null, 'unread: never');
});
