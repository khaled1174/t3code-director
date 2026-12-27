// Shared by the tests that began as an independent review's reproductions (0.16.0 and 0.17.0).
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { lstatSync, mkdirSync, readdirSync, readFileSync, readlinkSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { tellOwner } from '../src/tell.ts';
import { sendWork, sh } from './delivery-lab.ts';
import { MAIN3, TEAM, chat, collect, good, reviewFails, step, submit, world, type World } from './mandate-lab.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const cli = (x: World, ...args: string[]) => {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src/cli.ts'), ...args, '--state', x.d.file],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );
  return r.stdout + r.stderr;
};
export const within = async (f: (x: World) => Promise<any>, o: any = {}) => {
  const x = await world({ main: MAIN3, ...o });
  try {
    await f(x);
  } finally {
    x.cleanup();
  }
};
export const go = async (x: World, title: string, tasks: any[], stage: any = {}, over: any = {}) => {
  const id = x.d.mainPlan()!.stages.find(s => !s.closed)!.id,
    r = await submit(x, good(title, { stage: { id, closes: 'all of it', ...stage }, tasks, ...over }));
  assert.equal(x.d.get('control').approved, r.h, JSON.stringify(r.d));
  return r.h;
};
/** A plan the owner approves, and the mandate given after it. */
export const byOwner = async (x: World, tasks: any[], over: any = {}) => {
  x.d.setTeam(TEAM, 'the same');
  x.d.approve(x.d.setPlan(good('owner', { tasks, ...over })), chat);
};
export const file = (x: World, p: string) => join(x.project, p);
export const text = (x: World, p: string) => readFileSync(file(x, p), 'utf8');
export const put = (x: World, p: string, v: string | Buffer) => {
  mkdirSync(dirname(file(x, p)), { recursive: true });
  writeFileSync(file(x, p), v);
};
export const commitAll = (x: World, said: string) => {
  sh(x.project, 'add', '-A');
  sh(x.project, 'commit', '-q', '-m', said);
};
export const status = (x: World) => sh(x.project, 'status', '--porcelain');
export const relay = async (x: World) => {
  await x.d.tick(x.adapter, { collect: true, notify: 'decisions', whenIdle: true });
  tellOwner(x.d);
};
export const woken = (x: World) => x.adapter.sends.filter((s: any) => s.threadId === 'manager').length;
export const stages = (x: World) => x.d.mainPlan()!.stages.map((s: any) => s.closed?.via ?? null);
export const runs = (x: World) => x.d.all('exit-run');
export const aside = (x: World, id = 'T1') => x.d.deliveryRecord().aside?.[id];
export const blocked = (x: World) => x.d.deliveryRecord().blocked;
export const names = (x: World, commit: string) =>
  sh(x.project, 'diff', '--name-only', `${commit}^`, commit).split('\n').filter(Boolean);
export const nodeCheck = (id: string, ...a: string[]) => ({ id, argv: [process.execPath, ...a] });
export const mainWith = (checks: any[]) => ({
  ...MAIN3,
  stages: MAIN3.stages.map((s: any, i: number) => (i ? s : { ...s, exitChecks: checks }))
});
/** Every file as it is: kind, mode and content. */
export const snap = (root: string) => {
  const out: Record<string, string> = {},
    walk = (d: string) => {
      for (const e of readdirSync(join(root, d), { withFileTypes: true })) {
        const p = d ? `${d}/${e.name}` : e.name,
          at = join(root, p);
        if (p === '.git') continue;
        if (e.isDirectory()) walk(p);
        else
          out[p] = e.isSymbolicLink()
            ? `link ${readlinkSync(at)}`
            : `${lstatSync(at).mode & 0o111} ${readFileSync(at).toString('base64')}`;
      }
    };
  walk('');
  return out;
};
/** T1 uses up its repairs with a security finding; `last` is done in the project before its last work is reported. */
export const held = async (x: World, last: () => void, tasks: any[] = [step('T1', { files: ['**'] }), step('S1')]) => {
  await go(x, 'one', tasks);
  let before: Record<string, string> = {};
  for (let n = 1; n < 4; n++) {
    await sendWork(x, 'T1', { 'T1.txt': `try ${n}` });
    if (n === 3) {
      last();
      before = snap(x.project);
    }
    await collect(x);
    await reviewFails(x, 'T1', 'security');
    await collect(x);
  }
  assert.equal(x.d.task('T1').held, true, JSON.stringify(x.d.task('T1').detail));
  return before;
};
export const keep = async (x: World, id = 'L1') => {
  x.d.decideEntry(id, 'keep', 'خذها');
  await collect(x);
};
