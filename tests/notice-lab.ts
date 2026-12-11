// v0.13.3 (A.5, "the receiver is the oracle"): what the owner's notify program received. A record made in this process (tests/helpers.ts
// fixture, or tests/delivery-lab.ts labFixture) is handed to the real command line: `watch` runs its cycles and its notify pass against a
// scripted T3 that shows the record's own manager and sessions (tests/cli-lab.ts FAKE_T3), and the owner's notify program is a small script
// that appends every message it is given to a log. The tests read that log first (how many messages, which text), then the record.
import { spawnSync } from 'node:child_process';
import { writeFileSync, readFileSync, existsSync, chmodSync, realpathSync } from 'node:fs';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FAKE_T3 } from './cli-lab.ts';
import { Director } from '../src/director.ts';

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
export const CLI = join(ROOT, 'src', 'cli.ts');
/** A record's folder: `root` holds state.sqlite (the fixture of tests/helpers.ts and tests/delivery-lab.ts both keep it there). */
type Rec = { d: Director; root: string; state?: string };
const stateOf = (f: Rec) => f.state ?? join(f.root, 'state.sqlite');
/**
 * The scripted T3 for this record: its manager and its sessions as the binding names them, each in its folder, idle. Written once per
 * record folder (t3 and world.json beside the record). A notice to the manager is accepted and kept in the world's messages.
 */
export function noticeWorld(f: Rec): { t3: string; world: string } {
  const t3 = join(f.root, 't3'),
    world = join(f.root, 'world.json');
  if (!existsSync(t3)) {
    writeFileSync(t3, FAKE_T3);
    chmodSync(t3, 0o755);
  }
  if (!existsSync(world)) {
    const b = f.d.binding(),
      thread = (id: string, projectId: string, path: string, model: string) => ({
        threadId: id,
        projectId,
        title: id,
        link: `t3-thread://v2/${b.environmentId}/${id}`,
        status: 'completed',
        latestRunId: null,
        activeRunId: null,
        model,
        worktreePath: null,
        archived: false,
        pendingRequestCount: 0,
        blockedOnThreadWait: false,
        pendingBackgroundTasks: [],
        _path: realpathSync(path)
      });
    const threads: any = {
      [b.manager.threadId]: thread(b.manager.threadId, b.manager.projectId, b.manager.workspace, 'approved-model')
    };
    for (const s of f.d.all('session'))
      threads[s.threadId] = thread(s.threadId, s.projectId, s.workspace, s.model ?? 'approved-model');
    writeFileSync(world, JSON.stringify({ messages: {}, threads }));
  }
  return { t3, world };
}
/** The owner's notify program: appends {text, title, kind, task} per message to `heard.jsonl` beside the record. */
export function teller(f: Rec): string[] {
  const log = join(f.root, 'heard.jsonl'),
    script = join(f.root, 'tell.cjs');
  if (!existsSync(script))
    writeFileSync(
      script,
      `require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify({text:process.env.DIRECTOR_NOTIFY_TEXT,title:process.env.DIRECTOR_NOTIFY_TITLE,kind:process.env.DIRECTOR_NOTIFY_KIND,task:process.env.DIRECTOR_NOTIFY_TASK})+'\\n')`
    );
  return [process.execPath, script];
}
/** Notifying switched on with the owner's words, the program above. */
export function notifyOn(f: Rec) {
  f.d.setOwnerNotify({ on: true, argv: teller(f) }, 'tell me outside T3');
}
/** What the owner's notify program received, in order. */
export function heard(f: Rec): { text: string; title: string; kind: string; task: string }[] {
  const log = join(f.root, 'heard.jsonl');
  return existsSync(log)
    ? readFileSync(log, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map(l => JSON.parse(l))
    : [];
}
/** The messages received that speak of a delivery stop, and of a shortage of runs (by their text, as the owner reads them). */
export const STOPPED = /^التسليم متوقف/,
  SHORT = /^الخطة واقفة: الباقي من التشغيلات/;
export const heardStops = (f: Rec) => heard(f).filter(m => STOPPED.test(m.text));
export const heardShort = (f: Rec) => heard(f).filter(m => SHORT.test(m.text));
/**
 * The real relay, `watch`, for `ticks` cycles one second apart, under the lead given, with the record closed in this process meanwhile.
 * `env` is added (the delivery lab's Git and gh settings are already in this process's environment). Returns the command's result.
 */
export function relay(
  f: Rec,
  o: { lead?: 'manager' | 'engine'; ticks?: number; env?: Record<string, string>; cli?: string } = {}
) {
  const { t3, world } = noticeWorld(f);
  f.d.close();
  try {
    return spawnSync(
      process.execPath,
      [
        '--experimental-strip-types',
        '--no-warnings',
        o.cli ?? CLI,
        'watch',
        '--ticks',
        String(o.ticks ?? 2),
        '--interval',
        '1',
        '--lead',
        o.lead ?? 'manager',
        '--state',
        stateOf(f)
      ],
      {
        encoding: 'utf8',
        timeout: 120000,
        env: { ...process.env, T3_BIN: t3, FAKE_T3_WORLD: world, DIRECTOR_NO_RELAY: '1', ...(o.env ?? {}) }
      }
    );
  } finally {
    f.d = new Director(stateOf(f));
  }
}
/** One command of the command line on this record (the record closed meanwhile). */
export function cmd(f: Rec, ...args: string[]) {
  const { t3, world } = noticeWorld(f);
  f.d.close();
  try {
    return spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', CLI, ...args, '--state', stateOf(f)],
      {
        encoding: 'utf8',
        timeout: 120000,
        env: { ...process.env, T3_BIN: t3, FAKE_T3_WORLD: world, DIRECTOR_NO_RELAY: '1' }
      }
    );
  } finally {
    f.d = new Director(stateOf(f));
  }
}
