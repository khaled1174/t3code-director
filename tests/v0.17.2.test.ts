// v0.17.2: what the first night of the mandate on two larger projects met (28 and 29 December 2026). T3 stopped answering for three and a half
// hours and nobody was told; a main plan its owner had approved was too long for any plan under it to be decided; and work in a folder named
// `build` was missing from its own commit.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, existsSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { moveTo, setGitTrace } from '../src/delivery.ts';
import { OUTAGE_TELL_MS } from '../src/director.ts';
import { ARG_SHOWN } from '../src/mandate.ts';
import { tellOwner } from '../src/tell.ts';
import { ok, scratch, task } from './delivery-lab.ts';
import { cmd, heard, notifyOn, noticeWorld, relay } from './notice-lab.ts';
import { chat, deciders, good, MAIN3, step, submit, world, type World } from './mandate-lab.ts';

after(() => rmSync(scratch, { recursive: true, force: true }));
const within = async (f: (x: World) => Promise<any>, o: any = {}) => {
  const x = await world(o);
  try {
    await f(x);
  } finally {
    x.cleanup();
  }
};
const T3 = 'T3 command timed out; delivery may be unknown';
const events = (x: World, type: string) => x.d.all('event').filter((e: any) => e.type === type);
/** The owner's phone: every message, one line each. */
const phone = (x: World) => {
  const out = join(x.project, '..', `phone-${Math.random().toString(36).slice(2)}`);
  x.d.setOwnerNotify(
    {
      on: true,
      argv: [process.execPath, '-e', "require('fs').appendFileSync(process.argv[1], process.argv[2] + '\\n')", out]
    },
    'نبهني'
  );
  return () => (existsSync(out) ? readFileSync(out, 'utf8').trim().split('\n').filter(Boolean) : []);
};

test('1: T3 that stays silent is told to the owner once, and once more when it is back', () =>
  within(async x => {
    const said = phone(x),
      cycle = (min: number) => {
        x.clock.t += min * 60000;
        x.d.relayStuck(T3);
        tellOwner(x.d);
      };
    cycle(0);
    cycle(2);
    assert.deepEqual(said(), [], 'a short silence is no news');
    cycle(OUTAGE_TELL_MS / 60000 - 2);
    assert.equal(said().length, 1);
    assert.match(said()[0], /T3 لا يجيب/);
    for (let i = 0; i < 120; i++) cycle(1.7);
    assert.equal(said().length, 1, 'once for one outage');
    assert.equal(events(x, 'relay_error').length, 1, 'and one line in the record, not one a cycle');
    x.d.relayWorks();
    tellOwner(x.d);
    assert.equal(said().length, 2);
    assert.match(said()[1], /رجع الاتصال بعد 209 دقيقة/);
    assert.equal(events(x, 'relay_recovered')[0].tries, 123);
    x.d.relayWorks();
    tellOwner(x.d);
    assert.equal(said().length, 2);
    // The next outage is another one.
    cycle(60);
    cycle(OUTAGE_TELL_MS / 60000);
    assert.equal(said().length, 3);
    // The manager, who is behind T3 too, is not sent any of it.
    assert.ok(
      x.d
        .all('inbox')
        .filter((e: any) => /^relay_/.test(e.type))
        .every((e: any) => e.notification === 'suppressed')
    );
  }));

test('2: a silence that ends in time is told to nobody', () =>
  within(async x => {
    const said = phone(x);
    x.d.relayStuck(T3);
    x.clock.t += 60000;
    x.d.relayStuck(T3);
    x.d.relayWorks();
    tellOwner(x.d);
    assert.deepEqual(said(), []);
    assert.equal(events(x, 'relay_recovered').length, 1);
  }));

/** A task with one more check, and the criterion it proves. */
const more = (check: any) =>
  step('T1', { criteria: ['AC1', check.id], checks: [...step('T1').checks, { timeoutMs: 1000, ...check }] });
const program = (n: number, tag: string) => `# ${tag}\n${'x = 1\n'.repeat(Math.ceil(n / 6))}`;
const big = (tag: string) => ({ id: `proof ${tag}`, argv: ['python3', '-c', program(60000, tag)] });

test('3: programs written out in the exit checks do not stop the plans under them', () =>
  within(
    async x => {
      const whole = big('one'),
        r = await submit(
          x,
          good('the runner', {
            tasks: [more({ ...whole, id: 'the same proof' })]
          })
        );
      assert.equal(r.d.outcome, 'go');
      const asked = deciders(x).at(-1).prompt as string;
      assert.ok(asked.length < 60000, `${asked.length} characters`);
      assert.match(asked, /the director shows the beginning only: \d+ characters in all, SHA-256 [0-9a-f]{64}/);
      assert.match(asked, /"sameAs":"exit check proof one of stage S1, which the owner approved with the main plan"/);
      // What runs is the whole of it.
      assert.equal(x.d.get('plan').spec.tasks[0].checks.at(-1).argv[2], whole.argv[2]);
    },
    {
      main: {
        ...MAIN3,
        stages: MAIN3.stages.map((s: any, i: number) => ({ ...s, exitChecks: [big(['one', 'two', 'three'][i])] }))
      }
    }
  ));

test("4: a program that is the plan's own is shown whole, and too long a plan names it", () =>
  within(async x => {
    const own = (n: number) =>
      good(`own ${n}`, {
        tasks: [more({ id: 'own', argv: ['python3', '-c', program(n, 'own')] })]
      });
    await submit(x, own(ARG_SHOWN * 4));
    assert.ok(
      (deciders(x).at(-1).prompt as string).includes(JSON.stringify(program(ARG_SHOWN * 4, 'own')).slice(1, -1))
    );
  }));

test('5: new work in a folder the engine takes for a built one is refused when the plan is made', () =>
  within(
    async x => {
      writeFileSync(join(x.project, '.git/info/exclude'), 'build\n');
      const plan = (files: string[]) =>
        good(`into ${files[0]}`, { tasks: [step('T1', { files }), task('T2', ['T1'])] });
      const before = x.d.get('plan').hash;
      assert.throws(
        () => x.d.setPlan(plan(['sidecar/build/worker.mjs', '.gitignore'])),
        /plan refused: T1 is to write sidecar\/build\/worker\.mjs .*Give the source folder another name/s
      );
      assert.equal(x.d.get('plan').hash, before, 'nothing was recorded');
      x.d.setPlan(plan(['sidecar/builder/worker.mjs']));
      // One Git does not ignore, or that is on the branch, is work like any other.
      writeFileSync(join(x.project, '.git/info/exclude'), '');
      x.d.setPlan(plan(['tools/build/run.mjs']));
      ok(x.project, 'status', '--porcelain');
    },
    { grant: false }
  ));

test('6: the real relay, against a T3 that fails and then answers: one message each, and the report says it meanwhile', () =>
  within(
    async x => {
      x.d.approve(x.d.setPlan(good('in flight')), chat);
      await x.d.dispatch('T1', null, x.adapter);
      notifyOn(x);
      const told = () => heard(x).flatMap(h => (/^relay_/.test(h.kind) ? [h.kind] : []));
      const { t3 } = noticeWorld(x),
        works = readFileSync(t3, 'utf8');
      writeFileSync(t3, '#!/bin/sh\nexit 1\n');
      let r = relay(x, { ticks: 2 });
      assert.equal(r.status, 0, r.stderr);
      assert.equal(events(x, 'relay_error').length, 1, r.stderr);
      assert.deepEqual(told(), [], 'it has only begun');
      const o = x.d.get('outage', 'main');
      x.d.tx(() => x.d.put('outage', 'main', { ...o, at: new Date(Date.now() - 3600000).toISOString() }));
      relay(x, { ticks: 3 });
      assert.deepEqual(told(), ['relay_stuck']);
      assert.match(cmd(x, 'report').stdout, /المتابع لا يقدر يعمل منذ/);
      writeFileSync(t3, works);
      relay(x, { ticks: 2 });
      assert.deepEqual(told(), ['relay_stuck', 'relay_back']);
      assert.doesNotMatch(cmd(x, 'report').stdout, /المتابع لا يقدر يعمل منذ/);
    },
    { grant: false }
  ));

test('7: on a disk that changes the change time of a file that is only read, work still moves, and a real change still stops it', () =>
  within(
    async x => {
      const at = (f: string) => join(x.project, f);
      writeFileSync(at('page.md'), 'one\n');
      ok(x.project, 'add', 'page.md');
      ok(x.project, 'commit', '-q', '-m', 'one');
      writeFileSync(at('page.md'), 'two\n');
      ok(x.project, 'commit', '-q', '-am', 'two');
      // The share, played: right before Git moves the files, the change time of each is another one, and nothing else.
      const share = (also = () => {}) =>
        setGitTrace(argv => {
          if (!argv.includes('read-tree')) return;
          Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 1100); // Git compares whole seconds
          const was = statSync(at('page.md'));
          chmodSync(at('page.md'), was.mode);
          assert.ok(statSync(at('page.md')).ctimeMs > was.ctimeMs, 'the change time moved');
          also();
        });
      try {
        share();
        const r = moveTo(x.project, 'HEAD~1');
        assert.ok(r.ok, r.err);
        assert.equal(readFileSync(at('page.md'), 'utf8'), 'one\n');
        ok(x.project, 'reset', '-q', '--hard');
        share(() => writeFileSync(at('page.md'), 'mine, written just now\n'));
        assert.equal(moveTo(x.project, 'HEAD~1').ok, false);
        assert.equal(readFileSync(at('page.md'), 'utf8'), 'mine, written just now\n');
      } finally {
        setGitTrace(null);
      }
    },
    { grant: false }
  ));
