// Renders five sends from one fixture plan whose tasks name skills, with the engine of the package given as the first argument, into the
// folder given as the second. Run with this package for the "after" texts and with the untouched 0.12.0 package for the "before" texts:
//   node --experimental-strip-types --no-warnings docs/evidence/v0.12.1/render-prompts.ts <package> <out-folder> <prefix>
// The same steps run on both: three skills are written in prompts/skills/ of the manager folder (the folder of the record); T1 names one,
// T3 names three. T1 is verified by its checks alone and T2 by a review, each offering a note, so T3's sends also carry a project map.
// After approval the file of one skill is edited, so the "after" texts show that the approved text is what is sent. 0.12.0 accepts the
// `skills` field as an unknown one and sends nothing of it. Paths, ids, hashes and times are replaced with fixed placeholders so the two
// sets can be read side by side. Not a test: nothing is asserted.
import { mkdtempSync, mkdirSync, writeFileSync, rmSync, realpathSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const [pkg, out, prefix] = process.argv.slice(2);
if (!pkg || !out || !prefix) throw new Error('usage: render-prompts.ts <package> <out-folder> <prefix>');
const E: any = await import(join(realpathSync(pkg), 'src', 'director.ts'));

class Platform {
  sends: any[] = []; obs = new Map<string, any>(); project: string; manager: string;
  constructor(project: string, manager: string) { this.project = project; this.manager = manager; }
  async inspect(id: string) { return { threadId: id, projectId: id === 'manager' ? 'm' : 'p', environmentId: 'env', workspace: id === 'manager' ? this.manager : this.project, status: 'completed', model: id === 'review' ? 'review-model' : 'work-model', archived: false, hasLiveChildren: false }; }
  async send(threadId: string, prompt: string, marker: string) { const runId = 'run-' + (this.sends.length + 1); this.sends.push({ threadId, prompt, marker, runId }); this.obs.set(runId, { runId, status: 'running', hasLiveChildren: false }); return { runId, threadId }; }
  async observe(_t: string, runId: string) { const o = this.obs.get(runId); return o ? { history: 'complete', ...o } : { runId, status: 'unknown', hasLiveChildren: null }; }
  async reconcile(threadId: string, marker: string) { const s = this.sends.find(x => x.threadId === threadId && x.marker === marker); return s ? { runId: s.runId, threadId } : null; }
  async absence() { return 'absent'; }
}
const SKILLS: Record<string, string> = {
  'option-row': ['# option-row', 'Use when: a task adds or changes a command-line option of the tool.', 'Steps:', '1. Add one row to the options table in bin/tool.js; nothing else parses options.',
    '2. Add the option to the --help text, then copy that text into the usage section of README.md.', '3. Add one case for the option to the test file of the command it changes.',
    'Watch: an option read before the table is parsed; a usage section in README.md that no longer matches --help word for word.', 'Done when: --help and README.md say the same, and the task\'s checks pass.', ''].join('\n'),
  'input-pairs': ['# input-pairs', 'Use when: a task changes how the tool reads its input.', 'Steps:', '1. For each behaviour, write the same input once as a file and once on standard input.',
    '2. Add the pair to the table in tests/cli-stdin.test.js; the test compares exit status, stdout and stderr of both.', 'Watch: a pair that passes because both sides read the same wrong source.', 'Done when: every pair matches, including the empty input.', ''].join('\n'),
  'small-diff': ['# small-diff', 'Use when: any task of this project.', 'Steps:', 'Change only the files the task names; leave formatting of untouched lines as it is.', 'Watch: an editor that rewraps a whole file.', 'Done when: the diff touches the named files only.', ''].join('\n'),
};
const ok = (id: string) => ({ id, argv: [process.execPath, '-e', "console.log('# tests 8');console.log('# pass 8');console.log('# fail 0')"] });
const PLAN = {
  title: 'csv tool: standard input', maxRepairs: 2, allowedModels: ['work-model', 'review-model'], readiness: { summary: 'nothing needed', items: [] },
  tasks: [
    { id: 'T1', goal: 'The options table in bin/tool.js gains --delimiter.', criteria: ['AC1'], checks: [ok('AC1')], review: 'checks', rule: 'none', eventually: 'none', skills: ['option-row'] },
    { id: 'T2', goal: 'README.md documents --delimiter.', dependsOn: ['T1'], criteria: ['AC1'], checks: [ok('AC1')], rule: 'none', eventually: 'none' },
    { id: 'T3', goal: 'Standard input is an explicit CSV source: "-" reads stdin; tests/cli-stdin.test.js covers it.', dependsOn: ['T2'], criteria: ['AC1'], checks: [ok('AC1')], rule: 'none', eventually: 'none',
      guidance: 'Run only tests/cli-stdin.test.js locally; the full suite is the director\'s.', skills: ['input-pairs', 'option-row', 'small-diff'] }],
};
const NOTES = {
  tool: { about: 'bin/tool.js', note: 'bin/tool.js parses every option first and reads the input only after; a new option is one row in its options table.' },
  readme: { about: 'README.md', note: 'README.md is the only user documentation; its usage section repeats the --help text word for word.' },
  tests: { about: 'tests/cli-stdin.test.js', note: 'tests/cli-stdin.test.js compares file and stdin pairs; a new case is one more pair in its table.' },
};
const start = 'Since the last task: nothing; this is the first task.\nFocus: the --delimiter row.\nWatch: README.md must still match --help.\nDone when: the approved check passes.';
const first = 'Since the last task: T2 is verified.\nFocus: one read path for files and stdin.\nWatch: "-- -" stays a file name.\nDone when: the approved check passes.';
const repair = 'Still wrong: stdin with --json prints nothing on stderr.\nWhy the last attempt missed: stdin took a second code path.\nChange: route stdin through the file reader.\nKeep: the eight-pair test file.';

async function world() {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'pd-render-'))), project = join(root, 'project'), manager = join(root, 'manager');
  for (const d of [project, manager, join(project, 'bin'), join(project, 'tests'), join(root, 'prompts', 'skills')]) mkdirSync(d, { recursive: true });
  writeFileSync(join(project, 'README.md'), 'tool\n'); writeFileSync(join(project, 'bin', 'tool.js'), '// tool\n'); writeFileSync(join(project, 'tests', 'cli-stdin.test.js'), '// pairs\n');
  for (const [n, t] of Object.entries(SKILLS)) writeFileSync(join(root, 'prompts', 'skills', `${n}.md`), t);
  const d = new E.Director(join(root, 'state.sqlite')), p = new Platform(project, manager);
  let clock = Date.parse('2026-12-08T09:00:00Z'); d.now = () => (clock += 1000);
  d.bind({ environmentId: 'env', projectId: 'p', root: project, manager: { threadId: 'manager', projectId: 'm', workspace: manager },
    sessions: [{ threadId: 'worker', projectId: 'p', workspace: project, role: 'executor', model: 'work-model' }, { threadId: 'review', projectId: 'p', workspace: project, role: 'reviewer', model: 'review-model' }] });
  d.setHome(root); d.approve(d.setPlan(PLAN));
  // Edited after approval: the "after" sends carry the text the owner approved, not this one.
  writeFileSync(join(root, 'prompts', 'skills', 'option-row.md'), SKILLS['option-row'].replace('Steps:', 'Steps:\n0. EDITED AFTER APPROVAL: this line is never sent.'));
  const done = async (r: any) => { const a = d.all('attempt').at(-1); p.obs.set(a.runId, { runId: a.runId, status: 'completed', hasLiveChildren: false, history: 'complete', result: { taskId: a.taskId, attemptId: a.id, ...r } }); await d.tick(p, { collect: true, notify: 'none' }); };
  const verdict = async (pass: boolean) => { const a = d.all('attempt').at(-1), l = a.prompt.split('\n'), c = JSON.parse(l[l.indexOf('<task>') + 1]);
    await done({ status: pass ? 'pass' : 'fail', sourceHash: c.sourceHash, criteria: { AC1: pass }, findings: pass ? [] : [{ severity: 'blocking', criterion: 'AC1', claim: 'stdin with --json prints nothing on stderr', evidence: 'bin/tool.js', challenge: 'ran it with an empty file' }] }); };
  return { d, p, root, project, done, verdict, last: () => p.sends.at(-1).prompt as string, close() { d.close(); rmSync(root, { recursive: true, force: true }); } };
}
/** T1 and T2 verified with their notes; README.md edited since; T3 not sent yet. */
async function upToT3(o: { team?: boolean } = {}) {
  const w = await world();
  await w.d.dispatch('T1', null, w.p, { direction: start }); await w.done({ status: 'reported_done', summary: 'added --delimiter', files: ['bin/tool.js'], learned: [NOTES.tool] });
  await w.d.dispatch('T2', null, w.p, { direction: start }); await w.done({ status: 'reported_done', summary: 'documented it', files: ['README.md'], learned: [NOTES.readme] });
  await w.d.dispatchReview('T2', null, w.p); await w.verdict(true);
  writeFileSync(join(w.project, 'README.md'), 'tool, edited by the owner\n');
  if (o.team) w.d.setTeam({ subagents: { text: 'one Claude sub-agent at high effort', target: { model: 'sub-model', options: { effort: 'high' } } } }, 'one sub-agent');
  return w;
}
const fixed = (s: string, root: string) => s.split(root).join('/work').replace(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g, '00000000-0000-0000-0000-000000000000')
  .replace(/[0-9a-f]{64}/g, '<sha256>').replace(/ms=\d+/g, 'ms=<n>').split(process.execPath).join('node');
const cases: [string, () => Promise<any>][] = [
  ['execute-one-skill', async () => { const w = await world(); await w.d.dispatch('T1', null, w.p, { direction: start }); return w; }],
  ['execute-three-skills-and-map', async () => { const w = await upToT3(); await w.d.dispatch('T3', null, w.p, { direction: first }); return w; }],
  ['execute-coordinator-three-skills', async () => { const w = await upToT3({ team: true }); await w.d.dispatch('T3', null, w.p, { direction: first }); return w; }],
  ['review-task-with-skills', async () => { const w = await upToT3(); await w.d.dispatch('T3', null, w.p, { direction: first });
    await w.done({ status: 'reported_done', summary: 'stdin reads through the file reader', files: ['bin/tool.js', 'tests/cli-stdin.test.js'], learned: [NOTES.tests] });
    await w.d.dispatchReview('T3', null, w.p); return w; }],
  ['repair-with-skills', async () => { const w = await upToT3(); await w.d.dispatch('T3', null, w.p, { direction: first });
    await w.done({ status: 'reported_done', summary: 'stdin reads through the file reader', files: ['bin/tool.js'], learned: [NOTES.tests] });
    await w.d.dispatchReview('T3', null, w.p); await w.verdict(false); await w.d.dispatch('T3', null, w.p, { direction: repair }); return w; }],
];
mkdirSync(out, { recursive: true });
for (const [name, make] of cases) { const w = await make(); try { writeFileSync(join(out, `${prefix}-${name}.txt`), fixed(w.last(), w.root) + '\n'); } finally { w.close(); } }
console.log(`${cases.length} prompts written to ${out}`);
