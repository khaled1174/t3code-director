// v0.13.3 (A.6): records written by earlier versions, made by running those versions themselves, never by writing rows by hand.
//   node --experimental-strip-types tests/fixtures/v0.13.3/make-records.ts PKG_0.13.1 PKG_0.13.2 OUT_FOLDER
// PKG_0.13.1 and PKG_0.13.2 are copies of the packaged versions (their own src/, bin/ and tests/). Each case is made in a neutral temporary
// folder of its own and kept as OUT_FOLDER/<case>.tgz.b64 (the archive as base64 text; the whole folder: the record, and for delivery the project, its bare remote and the
// lab's GitHub state), with OUT_FOLDER/manifest.json naming the folder it was made in and the node that ran the notify program (a test moves
// the record to its own folder by replacing that path, and names its own node), and what was run. The cases (docs/PLAN-0.13.3.md, A.6):
//   short-<v>-waiting, short-<v>-sent  (v = 0.13.1, 0.13.2): a plan of two tasks, four runs needed and three left, made through the
//     version's own command line against a scripted T3 (tests/cli-lab.ts): T1 sent, collected, reviewed and failed (needs_fix), T2 ready.
//     Then the version's engine-led relay holds the next send: `tick --advance` (the shortage notice waiting), or `watch --lead engine
//     --ticks 1` with the owner's notify on (the notice handed to the notify program: sent).
//   stop-0.13.2-waiting, stop-0.13.2-sent: a pull-request plan of one task, delivered by 0.13.2's engine in the delivery lab
//     (tests/delivery-lab.ts of that version), its request retargeted to staging, read by 0.13.2's `deliver` (pr_base, the notice waiting);
//     then for `sent`, 0.13.2's `watch` with the owner's notify on.
import { spawnSync } from 'node:child_process';
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, realpathSync, existsSync, renameSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { FAKE_T3 } from '../../cli-lab.ts';

const [p41, p42, outArg] = process.argv.slice(2);
if (!p41 || !p42 || !outArg) { console.error('usage: make-records.ts PKG_0.13.1 PKG_0.13.2 OUT_FOLDER'); process.exit(2); }
const OUT = resolve(outArg); mkdirSync(OUT, { recursive: true });
const PKG: Record<string, string> = { '0.13.1': resolve(p41), '0.13.2': resolve(p42) };
for (const [v, p] of Object.entries(PKG)) { const got = JSON.parse(readFileSync(join(p, 'package.json'), 'utf8')).version; if (got !== v) throw new Error(`${p} is ${got}, not ${v}`); }
const manifest: any[] = [];
const run = (cmd: string, args: string[], env: Record<string, string | undefined>, cwd?: string) => {
  const r = spawnSync(cmd, args, { encoding: 'utf8', env: { ...process.env, ...env }, cwd, timeout: 120000 });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(' ')} -> ${r.status}\n${r.stdout}\n${r.stderr}`); return r.stdout;
};
const pack = (name: string, root: string, made: string[], extra: any = {}) => {
  run('tar', ['-czf', join(OUT, `${name}.tgz`), '-C', root, '.'], {});
  // The lead: kept as base64 text, 76 characters a line: a binary file does not travel in the text patch that upgrades an installed package.
  writeFileSync(join(OUT, `${name}.tgz.b64`), readFileSync(join(OUT, `${name}.tgz`)).toString('base64').replace(/(.{76})/g, '$1\n') + '\n'); rmSync(join(OUT, `${name}.tgz`));
  manifest.push({ case: name, root, node: process.execPath, made, ...extra }); rmSync(root, { recursive: true, force: true });
};
const tellScript = (root: string) => { const s = join(root, 'tell.cjs'), log = join(root, 'heard.jsonl');
  writeFileSync(s, `require('fs').appendFileSync(${JSON.stringify(log)}, JSON.stringify({text:process.env.DIRECTOR_NOTIFY_TEXT,title:process.env.DIRECTOR_NOTIFY_TITLE,kind:process.env.DIRECTOR_NOTIFY_KIND,task:process.env.DIRECTOR_NOTIFY_TASK})+'\\n')`); return s; };
const DIRECTION_FIRST = 'Since the last task: nothing.\nFocus: the task as approved\nWatch: the approved criteria.\nDone when: the approved checks pass.';
const DIRECTION_REVIEW = 'Judge: every criterion\nChallenge: what the tests could be missing.\nEvidence: The director attaches the results of the approved checks on this source hash below.';

// ------------------------------------------------------------------ a shortage, through the version's command line
function shortage(v: string, sent: boolean) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), `pd-fixture-short-`))), project = join(root, 'my-app'), mgr = join(root, 'manager-my-app'), t3 = join(root, 't3'), world = join(root, 'world.json');
  mkdirSync(project); writeFileSync(join(project, 'app.txt'), 'the product'); writeFileSync(t3, FAKE_T3, { mode: 0o755 });
  const th = (id: string, projectId: string, path: string, model: string) => ({ threadId: id, projectId, title: id, link: `t3-thread://v2/env-1/${id}`, status: 'completed', latestRunId: null, activeRunId: null, model, worktreePath: null, archived: false, pendingRequestCount: 0, blockedOnThreadWait: false, pendingBackgroundTasks: [], _path: path });
  writeFileSync(world, JSON.stringify({ messages: {}, threads: { M: th('M', 'p-manager', mgr, 'claude-opus-5-5'), W: th('W', 'p-app', project, 'claude-opus-5-5'), R: th('R', 'p-app', project, 'gpt-6.2-sol') } }));
  const env = { T3_BIN: t3, FAKE_T3_WORLD: world, DIRECTOR_NO_RELAY: '1' }, made: string[] = [], d = (...a: string[]) => { made.push(`./director ${a.join(' ')}`); return run(join(mgr, 'director'), a, env, mgr); };
  run(join(PKG[v], 'bin', 'director'), ['new', '--dir', mgr], env); made.push(`${v}/bin/director new --dir <manager>`);
  d('adopt', '--project', project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M');
  const check = { id: 'AC1', argv: ['node', '-e', 'process.exit(0)'] };
  const spec = { title: 'two tasks', maxRuns: 5, maxRepairs: 2, allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'], readiness: { summary: 'nothing needed', items: [] },
    tasks: [{ id: 'T1', goal: 'produce a correct result', dependsOn: [], criteria: ['AC1'], checks: [check] }, { id: 'T2', goal: 'produce a second result', dependsOn: [], criteria: ['AC1'], checks: [check] }] };
  const planFile = join(root, 'plan.json'); writeFileSync(planFile, JSON.stringify(spec));
  const hash = d('plan', '--file', planFile).trim(); d('approve', '--hash', hash, '--owner-said', 'approved');
  d('notify', '--on', '--command', JSON.stringify([process.execPath, tellScript(root)]), '--owner-said', 'tell me outside T3');
  const first = join(root, 'first.txt'), rev = join(root, 'review.txt'); writeFileSync(first, DIRECTION_FIRST); writeFileSync(rev, DIRECTION_REVIEW);
  d('dispatch', '--task', 'T1', '--direction-file', first); d('collect', '--task', 'T1');
  made.push('FAKE_T3_REVIEW_FAIL=… ./director verify --task T1 --direction-file <review>');
  run(join(mgr, 'director'), ['verify', '--task', 'T1', '--direction-file', rev], { ...env, FAKE_T3_REVIEW_FAIL: 'the result is wrong' }, mgr);
  d('collect', '--task', 'T1');
  if (sent) d('watch', '--lead', 'engine', '--ticks', '1', '--interval', '1'); else d('tick', '--advance');
  const state = join(mgr, 'instance', 'state.sqlite');
  pack(`short-${v}-${sent ? 'sent' : 'waiting'}`, root, made, { version: v, state: 'manager-my-app/instance/state.sqlite' });
}
// ------------------------------------------------------------------ a delivery stop, by 0.13.2's engine in its own delivery lab
async function stop(sent: boolean) {
  const v = '0.13.2', L: any = await import(join(PKG[v], 'tests', 'delivery-lab.ts')), root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-fixture-stop-')));
  rmSync(root, { recursive: true }); const x = L.labFixture(root), made: string[] = [];
  x.d.setOwnerNotify({ on: true, argv: [process.execPath, tellScript(root)] }, 'tell me outside T3'); made.push('setOwnerNotify (the owner\'s notify program)');
  x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' }))); made.push('a pull-request plan of T1, approved');
  await L.sendWork(x, 'T1', { 'T1.txt': 'T1' }); await x.d.tick(x.adapter, L.opts); await L.sendReview(x, 'T1', true); await x.d.tick(x.adapter, L.opts); made.push('T1 sent, reviewed, verified; the request #1 opened to main');
  L.setBase(x.root, 1, 'staging'); await x.d.deliver(); made.push('the request retargeted to staging; deliver (pr_base)');
  if (x.d.deliveryRecord().blocked?.cause !== 'pr_base') throw new Error('no pr_base stop');
  x.d.close();
  if (sent) {
    // 0.13.2's relay, its notify pass included, against a scripted T3 that shows this record's manager and sessions.
    const b = JSON.parse(String((new (await import('node:sqlite')).DatabaseSync(x.state, { readOnly: true })).prepare("SELECT value FROM records WHERE kind='binding' AND id='main'").get()!.value));
    const t3 = join(root, 't3'), world = join(root, 'world.json'); writeFileSync(t3, FAKE_T3, { mode: 0o755 });
    const th = (id: string, projectId: string, path: string) => ({ threadId: id, projectId, title: id, link: `t3-thread://v2/${b.environmentId}/${id}`, status: 'completed', latestRunId: null, activeRunId: null, model: 'approved-model', worktreePath: null, archived: false, pendingRequestCount: 0, blockedOnThreadWait: false, pendingBackgroundTasks: [], _path: path });
    writeFileSync(world, JSON.stringify({ messages: {}, threads: { [b.manager.threadId]: th(b.manager.threadId, b.manager.projectId, b.manager.workspace), ...Object.fromEntries(b.sessions.map((s: any) => [s.threadId, th(s.threadId, s.projectId, s.workspace)])) } }));
    run(process.execPath, ['--experimental-strip-types', '--no-warnings', join(PKG[v], 'src', 'cli.ts'), 'watch', '--ticks', '1', '--interval', '1', '--state', x.state], { T3_BIN: t3, FAKE_T3_WORLD: world, DIRECTOR_NO_RELAY: '1' });
    made.push('0.13.2 watch --ticks 1 (its notify pass)');
  }
  pack(`stop-${v}-${sent ? 'sent' : 'waiting'}`, root, made, { version: v, state: 'state.sqlite' });
}
for (const v of ['0.13.1', '0.13.2']) for (const sent of [false, true]) shortage(v, sent);
for (const sent of [false, true]) await stop(sent);
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 1) + '\n');
console.log(`made ${manifest.length} records in ${OUT}`);
