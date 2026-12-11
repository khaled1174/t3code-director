// Renders the prompt of every kind of send, from one fixture plan, with the engine of the package given as the first argument, into the
// folder given as the second. Run with this package for the "after" texts and with the untouched 0.10.2 package for the "before" texts:
//   node --experimental-strip-types --no-warnings docs/evidence/v0.11.0/render-prompts.ts <package> <out-folder> <prefix>
// Paths, ids, hashes and times are replaced with fixed placeholders so the two sets can be read side by side. Not a test: nothing is asserted.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [pkg, out, prefix] = process.argv.slice(2);
if (!pkg || !out || !prefix) throw new Error('usage: render-prompts.ts <package> <out-folder> <prefix>');
const E: any = await import(join(realpathSync(pkg), 'src', 'director.ts'));
const forms = !!E.DIRECTION_FORMS; // 0.11.0 holds the forms; 0.10.2 takes the same words as free text

class Platform {
  sends: any[] = []; obs = new Map<string, any>(); project: string; manager: string;
  constructor(project: string, manager: string) { this.project = project; this.manager = manager; }
  async inspect(id: string) { return { threadId: id, projectId: id === 'manager' ? 'm' : 'p', environmentId: 'env', workspace: id === 'manager' ? this.manager : this.project, status: 'completed', model: id === 'review' ? 'review-model' : 'work-model', archived: false, hasLiveChildren: false }; }
  async send(threadId: string, prompt: string, marker: string) { const runId = 'run-' + (this.sends.length + 1); this.sends.push({ threadId, prompt, marker, runId }); this.obs.set(runId, { runId, status: 'running', hasLiveChildren: false }); return { runId, threadId }; }
  async observe(_t: string, runId: string) { const o = this.obs.get(runId); return o ? { history: 'complete', ...o } : { runId, status: 'unknown', hasLiveChildren: null }; }
  async reconcile(threadId: string, marker: string) { const s = this.sends.find(x => x.threadId === threadId && x.marker === marker); return s ? { runId: s.runId, threadId } : null; }
  async absence() { return 'absent'; }
}
const PLAN = (over: any = {}) => ({
  title: 'csv tool: standard input', maxRepairs: 2, allowedModels: ['work-model', 'review-model'], protectedPaths: ['tests'],
  reviewNotes: 'Local single-user CLI. Judge the approved behaviour; read the named files directly.',
  readiness: { summary: 'nothing needed', items: [] },
  tasks: [{ id: 'T1', goal: 'Standard input is an explicit CSV source: "-" before the end-of-options marker reads stdin; "-- -" still reads a file named "-".',
    files: ['bin/tool.js', 'README.md', 'tests/cli-stdin.test.js'], allowProtected: ['tests/cli-stdin.test.js'],
    criteria: ['The same CSV bytes and options give the same status, stdout and stderr from a file and from stdin', 'README documents "-" and "-- -"'],
    checks: [{ id: 'The same CSV bytes and options give the same status, stdout and stderr from a file and from stdin', argv: [process.execPath, '-e', "console.log('ok 8 - eight file/stdin pairs agree');console.log('# tests 8');console.log('# pass 8');console.log('# fail 0')"] }],
    guidance: 'Use only tests/cli-stdin.test.js locally; the full suite is the last task\'s check. Leave the T1 tests as they are.',
    rule: 'The same content and options give the same result from a file or from stdin; "-- -" stays a file name.', eventually: 'none' }],
  ...over,
});
const WORDS: Record<string, string[]> = {
  first: ['T0 is verified; its usage line and tests are the baseline.', 'one read-and-process path for both sources.', '"-" as a --column value and "-- -" keep their meaning.', 'the approved check passes, with the eight pairs compared.'],
  repair: ['the stdin pair with --json differs from the file pair: stderr is empty for stdin.', 'it read stdin in a second code path that skips the error formatting.', 'route stdin through the same reader as files; remove the second path.', 'the help handling and the eight-pair test file.'],
  review: ['the README text on piped input against the code path.', 'would the pairs pass if the wrong source were read?', 'The director attaches the results of the approved checks on this source hash below; use them for the criteria they cover.'],
  answer: ['may the tool read stdin when no file argument is given at all?', 'no; only the explicit "-" reads stdin, as the goal says.', 'the plan, T1\'s goal.'],
};
const direction = (kind: string) => forms ? E.DIRECTION_FORMS[kind].map((l: string, i: number) => `${l}: ${WORDS[kind][i]}`).join('\n') : WORDS[kind].join(' ');

async function world(over: any = {}, git = false) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-render-'))), project = join(root, 'project'), manager = join(root, 'manager');
  mkdirSync(project); mkdirSync(manager); mkdirSync(join(project, 'tests'));
  writeFileSync(join(project, 'README.md'), 'tool\n'); writeFileSync(join(project, 'tests', 'cli.test.js'), '// tests\n');
  if (git) { const g = (...a: string[]) => execFileSync('git', a, { cwd: project, stdio: 'ignore' }); g('init', '-q', '-b', 'main'); g('config', 'user.name', 'Owner'); g('config', 'user.email', 'owner@example.invalid'); g('add', '-A'); g('commit', '-q', '-m', 'init'); }
  const d = new E.Director(join(root, 'state.sqlite')), p = new Platform(project, manager);
  d.bind({ environmentId: 'env', projectId: 'p', root: project, manager: { threadId: 'manager', projectId: 'm', workspace: manager },
    sessions: [{ threadId: 'worker', projectId: 'p', workspace: project, role: 'executor', model: 'work-model' }, { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer', model: 'review-model' }] });
  d.setHome(root); d.approve(d.setPlan(PLAN(over)));
  return { d, p, root, project, done: async (r: any) => { const a = d.all('attempt').at(-1); p.obs.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false, history: 'complete', result: { taskId: a.taskId, attemptId: a.id, ...r } }); await d.tick(p, { collect: true, notify: 'none' }); },
    close() { d.close(); rmSync(root, { recursive: true, force: true }); } };
}
const fixed = (s: string, root: string) => s.split(root).join('/work').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '00000000-0000-0000-0000-000000000000')
  .replace(/[0-9a-f]{64}/g, '<sha256>').replace(/ms=\d+/g, 'ms=<n>').split(process.execPath).join('node');
const cases: [string, () => Promise<{ prompt: string; root: string; close: () => void }>][] = [
  ['execute-worker', async () => { const w = await world(); await w.d.dispatch('T1', null, w.p); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['execute-worker-direction', async () => { const w = await world(); await w.d.dispatch('T1', null, w.p, { direction: direction('first') }); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['execute-worker-delivery', async () => { const w = await world({ delivery: { mode: 'branch' } }, true); await w.d.dispatch('T1', null, w.p); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['execute-coordinator', async () => { const w = await world(); w.d.setTeam({ subagents: { text: 'one Claude sub-agent at high effort', target: { model: 'sub-model', options: { effort: 'high' } } } }, 'one sub-agent'); await w.d.dispatch('T1', null, w.p); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['repair-after-failed-checks', async () => {
    const w = await world({ tasks: [{ ...PLAN().tasks[0], checks: [{ id: PLAN().tasks[0].criteria[0], argv: [process.execPath, '-e', "console.log('not ok 3 - stdin with --json');console.error('expected stderr, got nothing');process.exit(1)"] }] }] });
    await w.d.dispatch('T1', null, w.p); await w.done({ status: 'reported_done', summary: 'added stdin', files: [] }); await w.d.dispatch('T1', null, w.p, { direction: direction('repair') }); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['review', async () => { const w = await world(); await w.d.dispatch('T1', null, w.p); await w.done({ status: 'reported_done', summary: 'added stdin', files: [] }); await w.d.dispatchReview('T1', null, w.p, { direction: direction('review') }); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['review-no-checks', async () => { const w = await world({ tasks: [{ ...PLAN().tasks[0], checks: [] }] }); await w.d.dispatch('T1', null, w.p); await w.done({ status: 'reported_done', summary: 'added stdin', files: [] }); await w.d.dispatchReview('T1', null, w.p); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['execute-previous-report-unreadable', async () => {
    const w = await world(); await w.d.dispatch('T1', null, w.p); const a = w.d.all('attempt').at(-1); w.p.obs.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false, history: 'complete', unreadableReport: true });
    await w.d.tick(w.p, { collect: true, notify: 'none' }); w.d.retry('T1'); await w.d.dispatch('T1', null, w.p); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
  ['answer-after-question', async () => {
    const w = await world(); await w.d.dispatch('T1', null, w.p); await w.done({ status: 'blocked_external', reason: 'May the tool read stdin when no file argument is given at all?' }); w.d.retry('T1');
    await w.d.dispatch('T1', null, w.p, { direction: direction('answer') }); return { prompt: w.p.sends.at(-1).prompt, root: w.root, close: () => w.close() }; }],
];
mkdirSync(out, { recursive: true });
for (const [name, make] of cases) { const r = await make(); try { writeFileSync(join(out, `${prefix}-${name}.txt`), fixed(r.prompt, r.root) + '\n'); } finally { r.close(); } }
console.log(`${cases.length} prompts written to ${out} (${forms ? 'with the forms' : 'free-text directions'})`);
