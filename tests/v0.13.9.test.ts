// v0.13.9: a relay that is killed is seen and said; its log shows each start and end; a hang-up does not end it; and a hook that changes
// what a delivery commit holds stops delivery even when it leaves the project clean.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { bin, lab } from './cli-lab.ts';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));
const until = async (what: () => boolean, ms = 15000) => {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    if (what()) return true;
    await sleep(200);
  }
  return what();
};
const alive = (pid: number) => {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const onFile = (l: any) => {
  try {
    return JSON.parse(readFileSync(join(l.mgr, 'instance', 'relay.json'), 'utf8')).pid as number;
  } catch {
    return null;
  }
};
const log = (l: any) => {
  try {
    return readFileSync(join(l.mgr, 'instance', 'relay.log'), 'utf8');
  } catch {
    return '';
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
function approved() {
  const l = lab();
  l.run(bin, 'new', '--dir', l.mgr);
  assert.equal(
    l.director('adopt', '--project', l.project, '--manager', 'M', '--executor', 'W', '--reviewer', 'R').status,
    0
  );
  writeFileSync(join(l.mgr, 'plans', 'p.json'), JSON.stringify(PLAN));
  const hash = l.director('plan', '--file', join(l.mgr, 'plans', 'p.json')).stdout.trim();
  assert.equal(l.live('approve', '--hash', hash, '--owner-said', 'approved').status, 0);
  return l;
}
const events = (l: any, type: string) =>
  JSON.parse(l.director('status', '--json').stdout).events.filter((e: any) => e.type === type);

test('A: a relay killed outright is said by the report, noted once by the next command and kept as an event, and replaced', async () => {
  const l = approved();
  let pid: number | null = null;
  try {
    assert.ok(await until(() => !!onFile(l) && alive(onFile(l)!)));
    pid = onFile(l)!;
    assert.ok(
      await until(() => new RegExp(`^relay ${pid} started \\S+ \\(Project Director v\\d`, 'm').test(log(l))),
      log(l)
    );
    process.kill(pid, 'SIGKILL');
    assert.ok(await until(() => !alive(pid!)));
    assert.equal(onFile(l), pid, 'a killed relay leaves its file');
    const report = l.live('report').stdout;
    assert.match(report, new RegExp(`المتابعة التلقائية: قُتلت دون توقف نظيف \\(العملية ${pid} التي بدأت `));
    assert.match(report, /لم يوقظ أحد المدير ولم تُرسل إشعارات المالك/);
    assert.equal(events(l, 'relay_died').length, 0, 'report reads only');
    const c = l.live('collect');
    assert.equal(c.status, 0, c.stderr);
    assert.match(
      c.stderr,
      new RegExp(`NOTE: the relay \\(pid ${pid}, started \\S+\\) was killed without a clean stop`)
    );
    assert.match(c.stderr, /wait inside your turn for a run in flight/);
    const died = events(l, 'relay_died');
    assert.equal(died.length, 1);
    assert.equal(died[0].pid, pid);
    const again = onFile(l);
    assert.ok(again && again !== pid && alive(again), 'a new relay runs');
    const old = pid;
    pid = again;
    assert.doesNotMatch(l.live('collect').stderr, /was killed/, 'said once');
    assert.equal(events(l, 'relay_died').length, 1, 'kept once');
    assert.doesNotMatch(log(l), new RegExp(`^relay ${old} stopped`, 'm'), 'a killed relay has a start and no end');
  } finally {
    if (pid && alive(pid)) process.kill(pid, 'SIGTERM');
    l.cleanup();
  }
});
test('B: a relay that gets SIGHUP keeps running and says so; a stop asked of it ends it with its reason in the log', async () => {
  const l = approved();
  let pid: number | null = null;
  try {
    assert.ok(await until(() => !!onFile(l) && alive(onFile(l)!)));
    pid = onFile(l)!;
    assert.ok(await until(() => log(l).includes(`relay ${pid} started`)));
    process.kill(pid, 'SIGHUP');
    assert.ok(await until(() => log(l).includes(`relay ${pid} got SIGHUP`)), log(l).slice(-2000));
    await sleep(1500);
    assert.ok(alive(pid), 'still running');
    assert.equal(onFile(l), pid);
    assert.match(l.live('watch', '--stop').stdout, /stopped/);
    assert.ok(await until(() => !alive(pid!)));
    assert.ok(await until(() => onFile(l) === null), 'a clean stop removes its file');
    assert.match(log(l), new RegExp(`^relay ${pid} stopped \\S+: a stop was asked \\(SIGTERM\\)$`, 'm'));
    assert.doesNotMatch(l.live('report').stdout, /قُتلت/);
    pid = null;
  } finally {
    if (pid && alive(pid)) process.kill(pid, 'SIGKILL');
    l.cleanup();
  }
});
// v0.13.10: the report names a T3 that is newer than every verified one and read as the newest.
test('C: the report says which newer T3 is read as which verified one, from the record', async () => {
  const l = approved();
  try {
    assert.doesNotMatch(l.live('report').stdout, /T3 Code: النسخة/);
    const { Director } = await import('../src/director.ts');
    const d = new Director(join(l.mgr, 'instance', 'state.sqlite'));
    d.event('t3_read_as', { version: '0.1.18', as: '0.1.17' });
    d.close();
    assert.match(
      l.live('report').stdout,
      /T3 Code: النسخة 0\.1\.18 أحدث من آخر نسخة تحقق منها المحرك، فتُقرأ كأنها 0\.1\.17 لأن مخرجاتها بالشكل نفسه/
    );
  } finally {
    const pid = onFile(l);
    if (pid && alive(pid)) process.kill(pid, 'SIGTERM');
    l.cleanup();
  }
});
