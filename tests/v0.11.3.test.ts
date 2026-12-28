// v0.11.3 (docs/PLAN-0.11.3.md, docs/DESIGN-0.11.3.md): the fixes from the independent review of 0.11.2. F1 the upgrade check reads
// after its wait and can hold the managers' records while the package is replaced; F2 every check is named in the reviewer's section and
// nothing is left out without a line that says so; F3 a failed update of the pull request's description is tried again; F5 refresh keeps
// a skill the manager changed; D3 and D5 the guide's cycle and AGENTS.md read against the engine. Each test failed on an untouched 0.11.2
// for the reason the plan gives (docs/evidence/v0.11.3/0N-red-*.log).
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn, spawnSync, type ChildProcess } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DatabaseSync } from 'node:sqlite';
import { Director, BODY_RETRY_MS } from '../src/director.ts';
import { lab } from './cli-lab.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..'),
  CHECK = join(ROOT, 'docs', 'install', 'preinstall-check.mjs'),
  BIN = join(ROOT, 'bin', 'director');
const text = (p: string) => readFileSync(join(ROOT, p), 'utf8');

// ------------------------------------------------------------------ F1: the upgrade check
/** A bare manager folder (./director and a record made by this engine), as the install script sees one. */
function bareManager(dir: string, name = 'm') {
  const m = join(dir, name),
    state = join(m, 'instance', 'state.sqlite');
  mkdirSync(join(m, 'instance'), { recursive: true });
  writeFileSync(join(m, 'director'), '#!/bin/sh\n');
  new Director(state).close();
  return { m, state };
}
/** A manager made by the real command line, bound to a project, with an approved plan of two tasks (T1, then T2). */
function cliManager() {
  const l = lab();
  assert.equal(l.run(BIN, 'new', '--dir', l.mgr).status, 0);
  assert.equal(
    l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
    0
  );
  const file = join(l.mgr, 'plans', 'p.json');
  writeFileSync(
    file,
    JSON.stringify({
      title: 'two',
      readiness: { summary: 'nothing needed', items: [] },
      allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
      tasks: [
        { id: 'T1', goal: 'g', criteria: ['c'], checks: [] },
        { id: 'T2', goal: 'h', dependsOn: ['T1'], criteria: ['c'], checks: [] }
      ]
    })
  );
  assert.equal(
    l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
    0
  );
  return { l, state: join(l.mgr, 'instance', 'state.sqlite') };
}
const leaseRows = (state: string) => {
  const db = new DatabaseSync(state, { readOnly: true });
  try {
    return db.prepare('SELECT pid,token FROM lease').all() as any[];
  } finally {
    db.close();
  }
};
const attemptCount = (state: string) => {
  const db = new DatabaseSync(state, { readOnly: true });
  try {
    return (db.prepare("SELECT COUNT(*) AS n FROM records WHERE kind='attempt'").get() as any).n;
  } finally {
    db.close();
  }
};
/** Every holder a test started: none outlives this file, even when a test fails while one still holds. */
const holders: ChildProcess[] = [];
after(() => {
  for (const p of holders) if (p.exitCode === null && p.signalCode === null) p.kill('SIGKILL');
});
/** Starts `--hold` on the folders; resolves when it has printed a line starting with HELD, or when it has exited. */
function holder(
  dirs: string[],
  env: Record<string, string> = {}
): Promise<{ p: ChildProcess; out: () => string; held: boolean; exit: Promise<number | null> }> {
  const p = spawn(process.execPath, ['--no-warnings', CHECK, '--hold', ...dirs], {
    stdio: ['pipe', 'pipe', 'pipe'],
    env: { ...process.env, PD_LEASE_WAIT_MS: '400', ...env }
  });
  holders.push(p);
  let out = '';
  const exit = new Promise<number | null>(r => p.on('exit', code => r(code)));
  return new Promise(r => {
    p.stdout!.on('data', (b: Buffer) => {
      out += b;
      if (/^HELD /m.test(out)) r({ p, out: () => out, held: true, exit });
    });
    p.stderr!.on('data', (b: Buffer) => {
      out += b;
    });
    exit.then(() => r({ p, out: () => out, held: /^HELD /m.test(out), exit }));
  });
}

// F1 part 1: an attempt that begins while the check waits for the holder to let go is seen, because the rows are read after the wait.
test('F1: the check reads the holder and the rows together after its wait: an attempt recorded while it waited is counted and refuses the install', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0113-'))),
    { m, state } = bareManager(dir);
  try {
    // A command holds the record (a dispatch waiting on T3); when told, it records its running attempt and lets go, in one transaction.
    const cmd = spawn(
      process.execPath,
      [
        '--no-warnings',
        '-e',
        `const {DatabaseSync}=require('node:sqlite');const db=new DatabaseSync(${JSON.stringify(state)});db.exec('PRAGMA busy_timeout=2000');
      db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid,'dispatch');console.log('held');
      process.stdin.once('data',()=>{db.exec('BEGIN IMMEDIATE');db.prepare("INSERT INTO records(kind,id,value) VALUES('attempt','A1',?)").run(JSON.stringify({id:'A1',kind:'execute',taskId:'T1',state:'running'}));
        db.exec("DELETE FROM lease WHERE token='dispatch'");db.exec('COMMIT');db.close();console.log('released');process.exit(0);});`
      ],
      { stdio: ['pipe', 'pipe', 'inherit'] }
    );
    holders.push(cmd);
    await new Promise<void>(r =>
      cmd.stdout!.on('data', (b: Buffer) => {
        if (String(b).includes('held')) r();
      })
    );
    const check = spawn(process.execPath, ['--no-warnings', CHECK, m], {
      env: { ...process.env, PD_LEASE_WAIT_MS: '8000' }
    });
    holders.push(check);
    let out = '';
    check.stdout!.on('data', (b: Buffer) => {
      out += b;
    });
    const status = new Promise<number | null>(r => check.on('exit', c => r(c)));
    // The check has started and is waiting on the holder; the work begins now.
    await new Promise(r => setTimeout(r, 1200));
    cmd.stdin!.write('go\n');
    const code = await status;
    assert.equal(code, 1, `the check must refuse: ${out}`);
    assert.match(out, /unsettled attempts 1/);
    assert.match(out, /attempt A1 \(execute of T1\) is running/);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// F1 part 2: while the holder is alive, the engine refuses to start work in that manager; once it is stopped, the same command runs.
test('F1: --hold holds every named record: a command that starts work says instance busy and records nothing; after SIGTERM the same command runs', async () => {
  const a = cliManager(),
    b = cliManager();
  try {
    const h = await holder([a.l.mgr, b.l.mgr]);
    assert.ok(h.held, h.out());
    assert.equal(
      h
        .out()
        .split('\n')
        .filter(x => x.startsWith('HELD ')).length,
      1,
      'exactly one HELD line'
    );
    for (const x of [a, b])
      assert.deepEqual(
        leaseRows(x.state).map(r => r.pid),
        [h.p.pid],
        'the row names the holder'
      );
    // The engine itself, with a short wait (the command line waits 15 seconds before it says the same thing).
    for (const x of [a, b]) {
      const d = new Director(x.state);
      d.leaseWaitMs = 300;
      try {
        await assert.rejects(d.dispatch('T1', null, {} as any), /instance busy/);
      } finally {
        d.close();
      }
      assert.equal(attemptCount(x.state), 0, 'no attempt recorded while held');
    }
    h.p.kill('SIGTERM');
    assert.equal(await h.exit, 0, h.out());
    for (const x of [a, b]) assert.deepEqual(leaseRows(x.state), [], 'its own rows are gone');
    // The real command line, after the holder is stopped: not refused, and the attempt is on record.
    const r = a.l.director('dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /instance busy/);
    assert.equal(attemptCount(a.state), 1);
  } finally {
    a.l.cleanup();
    b.l.cleanup();
  }
});

// F1 part 2: the holder lets go when its input closes (the install script's pipe closes when the script ends in any way) and on SIGINT.
test('F1: --hold lets go when its stdin closes and on SIGINT', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0113-'))),
    { m, state } = bareManager(dir);
  try {
    let h = await holder([m]);
    assert.ok(h.held, h.out());
    h.p.stdin!.end();
    assert.equal(await h.exit, 0);
    assert.deepEqual(leaseRows(state), []);
    h = await holder([m]);
    assert.ok(h.held, h.out());
    h.p.kill('SIGINT');
    assert.equal(await h.exit, 0);
    assert.deepEqual(leaseRows(state), []);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// v0.12.0 (the lead): the holder used to print HELD and only then install its signal handlers, so a signal sent in answer to that line could
// end it before the release (seen as this file's SIGINT test failing two times in ten on a loaded machine). The handlers come first now.
test('F1: the holder installs its ways to let go before it prints HELD, and survives a signal sent the moment the line is read', async () => {
  const src = readFileSync(CHECK, 'utf8'),
    held = src.indexOf('writeSync(1, `HELD ');
  assert.ok(held > 0);
  for (const w of ['process.on(s, finish)', "process.stdin.on('end', finish)"])
    assert.ok(src.indexOf(w) > 0 && src.indexOf(w) < held, `${w} comes before the HELD line`);
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0113-'))),
    { m, state } = bareManager(dir);
  try {
    for (let i = 0; i < 8; i++) {
      const h = await holder([m]);
      assert.ok(h.held, h.out());
      h.p.kill(i % 2 ? 'SIGTERM' : 'SIGINT');
      assert.equal(await h.exit, 0, `round ${i}`);
      assert.deepEqual(leaseRows(state), [], `round ${i}`);
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// F1 part 2: all or nothing. One of two managers cannot be held: neither is held, and the reason is said.
test('F1: --hold refuses and holds nothing when one of two managers has a running attempt, a live holder, or a live relay', async () => {
  const cases: [string, (state: string, m: string) => void, RegExp][] = [
    [
      'a running attempt',
      s => {
        const db = new DatabaseSync(s);
        db.prepare("INSERT INTO records(kind,id,value) VALUES('attempt','A9',?)").run(
          JSON.stringify({ id: 'A9', kind: 'execute', taskId: 'T1', state: 'running' })
        );
        db.close();
      },
      /attempt A9 \(execute of T1\) is running/
    ],
    [
      'a live holder',
      s => {
        const db = new DatabaseSync(s);
        db.prepare('INSERT INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid, 'someone');
        db.close();
      },
      /holds this manager's record/
    ],
    [
      'a live relay',
      (_s, m) => writeFileSync(join(m, 'instance', 'relay.json'), JSON.stringify({ pid: process.pid })),
      /its relay is running/
    ]
  ];
  for (const [name, make, said] of cases) {
    const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0113-'))),
      one = bareManager(dir, 'one'),
      two = bareManager(dir, 'two');
    try {
      make(two.state, two.m);
      const before = leaseRows(two.state),
        h = await holder([one.m, two.m]);
      assert.equal(h.held, false, `${name}: ${h.out()}`);
      assert.equal(await h.exit, 1, `${name}: ${h.out()}`);
      assert.match(h.out(), said, name);
      assert.match(h.out(), /^NOT HELD/m, name);
      assert.deepEqual(leaseRows(one.state), [], `${name}: the first manager was let go`);
      assert.deepEqual(leaseRows(two.state), before, `${name}: the second is as it was`);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

// F1 part 2: a record without a lease table is refused, and the check creates nothing in it.
test('F1: --hold refuses a record without a lease table and creates nothing', async () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0113-'))),
    m = join(dir, 'old'),
    state = join(m, 'instance', 'state.sqlite');
  try {
    mkdirSync(join(m, 'instance'), { recursive: true });
    writeFileSync(join(m, 'director'), '#!/bin/sh\n');
    const db = new DatabaseSync(state);
    db.exec('CREATE TABLE records(kind TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,id))');
    db.close();
    const h = await holder([m]);
    assert.equal(h.held, false);
    assert.equal(await h.exit, 3, h.out());
    assert.match(h.out(), /has no lease table/);
    const after = new DatabaseSync(state, { readOnly: true });
    try {
      assert.deepEqual(
        after
          .prepare("SELECT name FROM sqlite_master WHERE type='table'")
          .all()
          .map((r: any) => r.name),
        ['records']
      );
    } finally {
      after.close();
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

// F1 part 2: a holder killed outright leaves a row naming a dead process, which the engine ignores: no manager is left locked.
test('F1: a holder killed with SIGKILL leaves a row the engine ignores: the next command is not refused', async () => {
  const { l, state } = cliManager();
  try {
    const h = await holder([l.mgr]);
    assert.ok(h.held, h.out());
    h.p.kill('SIGKILL');
    await h.exit;
    assert.equal(leaseRows(state).length, 1, "the dead holder's row is still there");
    const r = l.director('dispatch', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    assert.doesNotMatch(r.stderr, /instance busy/);
    assert.equal(attemptCount(state), 1);
  } finally {
    l.cleanup();
  }
});

// F1: the install script holds the records after the relays are stopped and lets go only after the package is patched and compared,
// before the managers are refreshed; every way out after the hold began ends the holder.
test('F1: the install script: relays stopped, hold, backup, patch, compare, release, refresh; the holder ends on every exit', () => {
  const sh = text('docs/install/install-0.17.1.sh');
  assert.match(sh, /^TARGET="0\.17\.1"$/m);
  for (const old of [
    'install-0.13.12.sh',
    'install-0.13.13.sh',
    'install-0.13.14.sh',
    'install-0.13.15.sh',
    'install-0.13.11.sh',
    'install-0.13.10.sh',
    'install-0.13.9.sh',
    'install-0.13.8.sh',
    'install-0.13.7.sh',
    'install-0.13.6.sh',
    'install-0.13.5.sh',
    'install-0.13.4.sh',
    'install-0.13.3.sh',
    'install-0.13.2.sh',
    'install-0.13.1.sh',
    'install-0.13.0.sh',
    'install-0.11.2.sh',
    'install-0.11.3.sh',
    'install-0.12.2.sh',
    'install-0.12.3.sh',
    'install-0.12.4.sh',
    'install-0.12.5.sh'
  ])
    assert.ok(!existsSync(join(ROOT, 'docs', 'install', old)), `${old} replaced, not kept beside it`);
  const at = (s: string, from = 0) => {
    const i = sh.indexOf(s, from);
    assert.ok(i > 0, `the script has: ${s}`);
    return i;
  };
  const steps = [
    at('if ! stop_watch "$M" "$PID"'), // v0.13.3 (C.2, test-changes.md): the stop is the package's own cli by path, in stop_watch
    at('preinstall-check.mjs" --hold "$@"'),
    at('tar -czf "$BACKUP"'),
    at('(cd "$PKG" && patch -p1 -E < "$PATCH"'),
    at('diff -r "$PKG/src" "$S/src"'),
    at('release_hold', at('== 6.')),
    at('"$PKG/src/cli.ts" refresh --state "$M/instance/state.sqlite"', at('== 6.'))
  ];
  assert.ok(
    steps.every((x, i) => i === 0 || x > steps[i - 1]),
    `in order: ${steps.join(', ')}`
  );
  assert.doesNotMatch(sh, /--relay-must-be-stopped/, 'the hold replaces the last read-only check');
  // The trap is set before the holder starts; every stop and Ctrl-C ends in exit, which runs it.
  assert.ok(at("trap 'unmark_upgrading; release_hold' EXIT") < at('--hold "$@"'));
  assert.match(sh, /^trap '[^']*exit 130' INT TERM HUP$/m);
  const fn = sh.slice(at('release_hold() {'), at('\n}\n', at('release_hold() {')));
  assert.match(fn, /kill -TERM "\$HOLDPID"/);
  assert.match(fn, /exec 3>&-/);
  assert.match(fn, /wait "\$HOLDPID"/);
  // The holder's input is the script's own descriptor 3: if the script is killed outright, the pipe closes and the holder lets go.
  assert.match(sh, /--hold "\$@" < "\$HOLDFIFO" > "\$HOLDOUT" 2>&1 &\n {2}HOLDPID=\$!\n {2}exec 3> "\$HOLDFIFO"/);
  assert.match(sh, /until grep -q '\^HELD ' "\$HOLDOUT"/);
  assert.match(sh, /\[ "\$N" -le 240 \]/);
  // No command the script runs while it holds keeps the pipe open after the script is gone: the wait and step 5 close descriptor 3 for them.
  assert.match(sh, /\n {2}done 3>&-\n/);
  const five = sh.slice(at('== 5.'), at('== 6.'));
  assert.match(five, /^\{\n/m);
  assert.match(five, /\n\} 3>&-\n/);
  // From the hold to step 6 the script lets go only on its way to a stop: nothing releases the records before the package is patched and
  // compared (the lead's mutant: a release right after the HELD line passed every other assertion here).
  const heldPart = sh.slice(at('--hold "$@"'), at('== 6.')),
    lets: string[] = heldPart.match(/release_hold[^\n]{0,8}/g) ?? [];
  assert.ok(
    lets.length >= 1 && lets.every(l => l.startsWith('release_hold; stop')),
    `while held, release_hold only before a stop: ${JSON.stringify(lets)}`
  );
  // The package is patched only while the holder is alive.
  assert.ok(
    at('! kill -0 "$HOLDPID"', at('== 5.')) < at('(cd "$PKG" && patch -p1 -E < "$PATCH"'),
    'the holder is confirmed alive before the patch'
  );
  // bash 3.2 and BSD userland.
  for (const bad of [
    /\bmapfile\b/,
    /\breadarray\b/,
    /wait -n/,
    /declare -A/,
    /\bcoproc\b/,
    /sed -i/,
    /readlink -f/,
    /\$\{[A-Za-z_]+,,\}/,
    /\$\{[A-Za-z_]+\^\^\}/
  ])
    assert.doesNotMatch(sh, bad, String(bad));
  assert.equal(spawnSync('bash', ['-n', join(ROOT, 'docs', 'install', 'install-0.17.1.sh')]).status, 0, 'bash -n');
  assert.match(sh, /nothing to check, no relay to stop and nothing to hold/);
});

// ------------------------------------------------------------------ F2: every check result in the reviewer's section
/** The parts of a check-results section: the list (id -> its entry), the ids left out for room, and the sections shown (id -> text). */
function readReport(s: string) {
  const lines = s.split('\n'),
    list = new Map<string, string>(),
    left = new Set<string>(),
    shown = new Map<string, string>(),
    order: string[] = [];
  const m = /^Checks run \((\d+)\): (.*)$/.exec(lines[0]);
  assert.ok(m, 'the first line lists the checks');
  for (const e of m[2].split('; ')) {
    const id = /^\[([^\]]+)\] /.exec(e)?.[1];
    assert.ok(id, `an entry of the list: ${e}`);
    list.set(id, e);
  }
  const l =
    /^Output left out for room \((\d+)\): (.*)\. The director's record holds it; to see it, run the check's argv from the task contract\.$/m.exec(
      s
    );
  if (l) for (const id of l[2].split(', ')) left.add(id);
  for (const sec of s.split('\n---\n')) {
    const h = /^\[([^\]]+)\] argv=/m.exec(sec);
    if (h) {
      shown.set(h[1], sec.slice(h.index));
      order.push(h[1]);
    }
  }
  return { count: Number(m[1]), list, left, shown, order, leftLine: !!l };
}
const checks = (n: number, over: (i: number) => any = () => ({})) =>
  Array.from({ length: n }, (_, i) => ({
    id: 'AC' + (i + 1),
    argv: ['node', '-e', 'run()'],
    exitCode: 0,
    timedOut: false,
    ms: 40 + i,
    stdout: `check ${i + 1} `.padEnd(600, 'o') + `\nEND${i + 1}`,
    stderr: '',
    ...over(i)
  }));
const failedCheck = (r: any) => r.exitCode !== 0 || r.timedOut || !!r.spawnError;

// F2: with 75 checks no check disappears without a line saying so; the list names every check with its exit status.
test('F2: 75 checks: every check is named with its exit and time, and each either has its output or is named as left out for room', async () => {
  const D = await import('../src/director.ts'),
    results = checks(75),
    r = readReport(D.checkResultsReport(results));
  assert.equal(r.count, 75);
  assert.equal(r.list.size, 75, 'the list is whole');
  for (const c of results) {
    assert.match(
      r.list.get(c.id) ?? '',
      new RegExp(`^\\[${c.id}\\] exit=0 ms=${c.ms}$`),
      `${c.id} named with its exit and time`
    );
    assert.ok(r.shown.has(c.id) !== r.left.has(c.id), `${c.id}: its output, or named as left out (exactly one)`);
  }
  assert.ok(r.leftLine, 'the left-out line is there');
  assert.ok(r.shown.size >= 10, `some output is still shown: ${r.shown.size}`);
});

// F2: a failing check among many passing ones is shown first, with its output, whatever its place in the plan.
test('F2: a failing check among 75 passing ones has its output, first', async () => {
  const D = await import('../src/director.ts'),
    results = checks(76, i => (i === 60 ? { exitCode: 1, stderr: 'AssertionError: expected 3 to equal 4' } : {})),
    r = readReport(D.checkResultsReport(results));
  assert.equal(r.order[0], 'AC61', 'the failed check is the first section');
  assert.match(r.shown.get('AC61')!, /AssertionError: expected 3 to equal 4/);
  assert.match(r.shown.get('AC61')!, /END61/);
  assert.match(r.list.get('AC61')!, /exit=1/);
  assert.ok(!r.left.has('AC61'));
  // A timeout and a check that could not start come before the passing ones too.
  const mixed = checks(80, i =>
      i === 70
        ? { exitCode: null, timedOut: true }
        : i === 75
          ? { exitCode: null, spawnError: 'ENOENT', stdout: '' }
          : {}
    ),
    m = readReport(D.checkResultsReport(mixed));
  assert.deepEqual(m.order.slice(0, 2), ['AC71', 'AC76']);
  assert.match(m.list.get('AC71')!, /TIMEOUT/);
  assert.match(m.list.get('AC76')!, /spawn=ENOENT/);
  assert.match(m.shown.get('AC76')!, /\(no output\)/);
});

// F2: the property over 1 to 200 checks with ids of varying length and mixed results (a fixed seed, so every run is the same).
test('F2 property: 1 to 200 checks: every id with its exit status; every id has its output or is named as left out; failures first; bounded', async () => {
  const D = await import('../src/director.ts'),
    fc = (await import('fast-check')).default;
  const idChar = fc.constantFrom(...'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789_.-'.split(''));
  const one = fc.record({
    id: fc.string({ unit: idChar, minLength: 1, maxLength: 40 }),
    kind: fc.constantFrom('pass', 'pass', 'pass', 'fail', 'timeout', 'spawn'),
    out: fc.nat(3000),
    err: fc.nat(1200),
    ms: fc.nat(100000)
  });
  fc.assert(
    fc.property(fc.uniqueArray(one, { minLength: 1, maxLength: 200, selector: c => c.id }), gen => {
      const results = gen.map(g => ({
        id: g.id,
        argv: ['node', '--test', `tests/${g.id}.test.js`],
        ms: g.ms,
        exitCode: g.kind === 'pass' ? 0 : g.kind === 'fail' ? 1 : null,
        timedOut: g.kind === 'timeout',
        ...(g.kind === 'spawn' ? { spawnError: 'ENOENT' } : {}),
        stdout: 'o'.repeat(g.out) + (g.out ? `|END-${g.id}` : ''),
        stderr: g.kind === 'spawn' ? '' : 'e'.repeat(g.err)
      }));
      const s = D.checkResultsReport(results),
        r = readReport(s);
      assert.equal(r.count, results.length);
      assert.equal(r.list.size, results.length);
      for (const c of results) {
        assert.match(
          r.list.get(c.id) ?? '',
          new RegExp(`^\\[${c.id.replace(/[.]/g, '\\.')}\\] exit=${c.exitCode}${c.timedOut ? ' TIMEOUT' : ''}`),
          `${c.id} with its exit status`
        );
        assert.ok(r.shown.has(c.id) !== r.left.has(c.id), `${c.id}: shown or named as left out, exactly one`);
        const sec = r.shown.get(c.id);
        // What is shown is the end of the output; when it is not all of it, the section says so.
        if (sec && c.stdout && !sec.includes(`|END-${c.id}`))
          assert.fail(`${c.id}: the end of its output is not shown`);
        if (sec && c.stdout.length + c.stderr.length > 1500)
          assert.match(
            sec.split('\n')[0],
            /\(output: its last \d+ of \d+ characters\)/,
            `${c.id}: says its output is not whole`
          );
      }
      assert.equal(r.leftLine, r.left.size > 0);
      // Failures first: no passing check is shown while a failed one is left out, and no passing section comes before a failed one.
      const kinds = r.order.map(id => failedCheck(results.find(c => c.id === id)));
      assert.ok(
        kinds.every((f, i) => i === 0 || !f || kinds[i - 1]),
        'failed sections come first'
      );
      if (results.some(c => failedCheck(c) && r.left.has(c.id)))
        assert.ok(
          !r.order.some(id => !failedCheck(results.find(c => c.id === id))),
          'a passing check shown while a failed one is left out'
        );
      // Bounded: the sections stay within 6000 characters; the list and the left-out line are added to it.
      const sections = s.length - s.split('\n')[0].length - (r.leftLine ? s.split('\n')[1].length + 1 : 0) - 1;
      assert.ok(sections <= 6000, `sections ${sections}`);
    }),
    { seed: 113, numRuns: 150, endOnFailure: true }
  );
});

// ------------------------------------------------------------------ F3: a refused update of the pull request's description
const lab3 = () => import('./delivery-lab.ts');
/** One task through its execute and review sends, collected by the tick after each. */
async function settle(L: any, x: any, id: string) {
  await L.sendWork(x, id, { [`${id}.txt`]: id });
  await x.d.tick(x.adapter, L.opts);
  await L.sendReview(x, id, true);
  await x.d.tick(x.adapter, L.opts);
}
const reportOf = (state: string) =>
  spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'report', '--state', state],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );

// F3: the edit is refused once; delivery of the code is not held; status and report say the description is behind and for which commit;
// deliver then updates the description of the same pull request, and the line goes.
test('F3: a refused description update is told, not recorded as done: deliver updates the same pull request afterwards, and only one exists', async () => {
  const L = await lab3(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    assert.equal(L.prs(x.root).length, 1, 'the pull request was opened');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 1);
    await settle(L, x, 'T2');
    const head = x.git('rev-parse', 'HEAD');
    let st = x.d.deliveryStatus();
    assert.equal(st.blocked, null, 'the code is delivered all the same');
    assert.equal(st.pushed, true);
    // v0.12.2: prBodyBehind also gives how many tries of this text were refused and when a delivery step tries again.
    assert.deepEqual(st.prBodyBehind, {
      head,
      describes: st.prBodyBehind?.describes,
      editFailed: true,
      tries: 1,
      nextTry: st.prBodyBehind?.nextTry
    });
    assert.notEqual(st.prBodyBehind.describes, head);
    assert.ok(Date.parse(st.prBodyBehind.nextTry) > 0);
    assert.doesNotMatch(L.prs(x.root)[0].body, /### T2/, 'the far side still has the old description');
    x.d.close();
    let rep = reportOf(x.state);
    assert.equal(rep.status, 0, rep.stderr);
    assert.ok(rep.stdout.includes(`وصف طلب الدمج لم يُحدَّث للتثبيت ${head.slice(0, 12)} (فشل gh pr edit)`), rep.stdout);
    x.d = new Director(x.state);
    // The service is back: deliver updates the description of the same pull request.
    st = await x.d.deliver();
    assert.equal(st.prBodyBehind, undefined, 'no longer behind');
    assert.equal(L.prs(x.root).length, 1, 'still one pull request');
    assert.equal(L.prs(x.root)[0].body, x.d.prBody(), 'its description is the final report');
    assert.match(L.prs(x.root)[0].body, /### T2/);
    assert.equal(L.ghCalls(x.root).filter(c => c[1] === 'create').length, 1, 'one gh pr create in all');
    x.d.close();
    rep = reportOf(x.state);
    assert.doesNotMatch(rep.stdout, /وصف طلب الدمج/);
    x.d = new Director(x.state);
  } finally {
    x.cleanup();
  }
});

// F3: while the service keeps refusing, each `deliver` tries again, and the failure is told once for this head, not once per try.
test('F3: one failure event per head, however many times the edit is tried and refused', async () => {
  const L = await lab3(),
    x = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 99);
    await settle(L, x, 'T2');
    for (let i = 0; i < 3; i++) {
      await x.d.tick(x.adapter, L.opts);
      await x.d.deliver();
    }
    const edits = L.ghCalls(x.root).filter(c => c[1] === 'edit').length,
      told = x.d.all('event').filter((e: any) => e.type === 'delivery_pr_body_not_updated');
    assert.equal(edits, 4, `the first try, then one per deliver; the ticks in between ask nothing: ${edits}`);
    assert.equal(told.length, 1, 'told once');
    assert.equal(told[0].head, x.git('rev-parse', 'HEAD'));
    assert.equal(x.d.deliveryStatus().prBodyBehind?.editFailed, true);
  } finally {
    x.cleanup();
  }
});

// F3 (the lead, second verification): a relay runs a delivery step every few seconds. A service that keeps refusing is asked again by a
// step only after the retry interval, and at once by deliver; when it answers, the description is updated without anyone asking.
test('F3: a refused description update is not tried at every delivery step: again after the interval, at once by deliver', async () => {
  const L = await lab3(),
    x = L.labFixture();
  try {
    let t = Date.parse('2026-12-07T10:00:00Z');
    x.d.now = () => t;
    x.d.approve(x.d.setPlan(L.spec('one task, then one more', [L.task('T1')], { mode: 'pr', base: 'main' })));
    await settle(L, x, 'T1');
    x.d.approve(x.d.prepareAmendment({ tasks: [L.task('T2', ['T1'])] }));
    L.refuseEdits(x.root, 2);
    await settle(L, x, 'T2');
    const edits = () => L.ghCalls(x.root).filter((c: any) => c[1] === 'edit').length,
      first = edits();
    assert.equal(x.d.deliveryStatus().prBodyBehind?.editFailed, true, 'the first try was refused');
    for (let i = 0; i < 5; i++) {
      t += 5000;
      await x.d.tick(x.adapter, L.opts);
    }
    assert.equal(edits(), first, 'five relay looks inside the interval: the service was not asked again');
    t += BODY_RETRY_MS - 25000 - 1;
    await x.d.tick(x.adapter, L.opts);
    assert.equal(edits(), first, 'one millisecond short of the interval: not yet');
    t += 1;
    await x.d.tick(x.adapter, L.opts);
    assert.equal(edits(), first + 1, 'at the interval: one more try (refused again)');
    assert.equal(x.d.deliveryStatus().prBodyBehind?.editFailed, true);
    await x.d.tick(x.adapter, L.opts);
    assert.equal(edits(), first + 1, 'the interval is counted from the last try');
    t += BODY_RETRY_MS;
    await x.d.tick(x.adapter, L.opts);
    assert.equal(edits(), first + 2, 'the service answers now');
    assert.equal(
      x.d.deliveryStatus().prBodyBehind,
      undefined,
      'updated by a delivery step, with no command from anyone'
    );
    assert.equal(L.prs(x.root)[0].body, x.d.prBody());
    assert.equal(L.prs(x.root).length, 1);
    const pr = x.d.deliveryRecord().pr;
    assert.equal(pr.bodyFailedFor, undefined);
    assert.equal(pr.bodyTriedAt, undefined);
    assert.equal(x.d.all('event').filter((e: any) => e.type === 'delivery_pr_body_not_updated').length, 1, 'told once');
  } finally {
    x.cleanup();
  }
});

// ------------------------------------------------------------------ F5: refresh keeps a skill the manager changed
test('F5: refresh keeps a changed SKILL.md byte for byte as SKILL.md.before-refresh and adds nothing beside an unchanged one', () => {
  const l = lab();
  try {
    assert.equal(l.run(BIN, 'new', '--dir', l.mgr).status, 0);
    const skill = (n: string) => join(l.mgr, '.claude', 'skills', n, 'SKILL.md'),
      mine = Buffer.from(
        readFileSync(skill('director-run'), 'utf8') + "\n## The manager's own note\nأبقِ هذا السطر.\n\u0000\r\n"
      );
    writeFileSync(skill('director-run'), mine);
    const r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.deepEqual(readFileSync(skill('director-run') + '.before-refresh'), mine, 'kept byte for byte');
    assert.equal(
      readFileSync(skill('director-run'), 'utf8'),
      text('skills/director-run/SKILL.md'),
      'the new one is in place'
    );
    for (const n of ['director-plan', 'director-setup', 'director-verify'])
      assert.ok(!existsSync(skill(n) + '.before-refresh'), `${n}: unchanged, no extra file`);
  } finally {
    l.cleanup();
  }
});

// ------------------------------------------------------------------ D3: the guide's cycle, run as written
// The guide's example of the manager loop is run line by line on a real manager folder: its directions pass the engine's form check.
test("D3: the guide's manager loop runs as written: each direction file it fills is accepted by the engine", () => {
  const guide = text('docs/GUIDE.md'),
    at = guide.indexOf('## The manager loop'),
    block = /```sh\n([\s\S]*?)```/.exec(guide.slice(at))![1];
  assert.doesNotMatch(block, /--direction "/, 'no inline direction in the example');
  const l = lab();
  try {
    assert.equal(l.run(BIN, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'two',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['AC1'], checks: [{ id: 'AC1', argv: [process.execPath, '-e', '0'] }] },
          { id: 'T2', goal: 'h', dependsOn: ['T1'], criteria: ['AC1'], checks: [] }
        ]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    const env = { ...process.env, T3_BIN: join(l.root, 't3'), FAKE_T3_WORLD: l.world, DIRECTOR_NO_RELAY: '1' },
      lines = block.split('\n');
    let ran = 0,
      files = 0;
    for (let i = 0; i < lines.length; i++) {
      const here = /^cat > (\S+) <<'EOF'$/.exec(lines[i]);
      if (here) {
        const end = lines.indexOf('EOF', i);
        writeFileSync(join(l.mgr, here[1]), lines.slice(i + 1, end).join('\n') + '\n');
        i = end;
        files++;
        continue;
      }
      if (!lines[i].startsWith('./director ')) continue;
      const args = lines[i].replace(/#.*$/, '').trim().split(/\s+/).slice(1),
        r = spawnSync(join(l.mgr, 'director'), args, { encoding: 'utf8', env, cwd: l.mgr });
      ran++;
      assert.equal(r.status, 0, `${lines[i]}\n${r.stderr}`);
    }
    assert.equal(files, 3);
    assert.equal(ran, 5);
    const d = new Director(join(l.mgr, 'instance', 'state.sqlite'), { readOnly: true });
    try {
      assert.equal(d.task('T1').state, 'verified_done');
      assert.equal(
        d.all('attempt').filter((a: any) => a.taskId === 'T2').length,
        1,
        "T2 was sent with the guide's direction"
      );
    } finally {
      d.close();
    }
  } finally {
    l.cleanup();
  }
});

// ------------------------------------------------------------------ D5: AGENTS.md says where the marker and the contract are, as rendered
test('D5: AGENTS.md says where the marker and the contract are, and a rendered prompt has them there', async () => {
  const D = await import('../src/director.ts'),
    agents = text('AGENTS.md');
  assert.doesNotMatch(agents, /line 3/);
  const said =
    /keep the marker on the first line of every dispatch and the contract JSON alone on the line after `<task>`/.exec(
      agents
    );
  assert.ok(said, 'the instruction is there');
  for (const kind of ['execute', 'review'] as const) {
    const contract = { taskId: 'T1', attemptId: 'A1', kind, criteria: ['AC1'] },
      p = D.renderPrompt({
        marker: '[DIRECTOR:A1]',
        kind,
        team: false,
        repairing: false,
        delivery: false,
        unreadable: false,
        contract,
        format: { taskId: 'T1' }
      }).split('\n');
    assert.equal(p[0], '[DIRECTOR:A1]', `${kind}: the marker on the first line`);
    const i = p.indexOf('<task>');
    assert.ok(i > 0);
    assert.deepEqual(JSON.parse(p[i + 1]), contract, `${kind}: the contract alone on the line after <task>`);
    assert.equal(p[i + 2], '</task>');
  }
});
