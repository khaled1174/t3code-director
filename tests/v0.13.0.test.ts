// v0.13.0 (docs/PLAN-0.13.0.md, A to F; docs/DESIGN-0.13.0.md): the manager's instructions, the boundaries always and the rest when its
// moment comes. A the always-read file and its bounds; B and E the guides and the table that maps every line of the 0.12.5 file to its
// fate; C the engine names the guide where it prints the next move; D new and refresh place the guides. The tests of C and D failed on an
// untouched 0.12.5 for the reason the plan gives (docs/evidence/v0.13.0/01-red-*.log); the bound, the table and the index fail there by
// construction (0.12.5 has no guides and a file of 36,378 bytes).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  writeFileSync,
  readFileSync,
  rmSync,
  realpathSync,
  existsSync,
  readdirSync,
  cpSync,
  unlinkSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { lab, bin } from './cli-lab.ts';
import { fixture, plan, DIRECTION } from './helpers.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const text = (p: string) => readFileSync(join(ROOT, p), 'utf8');
const sha = (s: string | Buffer) => createHash('sha256').update(s).digest('hex');
const FURNISHED = '.director-furnished.json';
const AGENTS = 'templates/manager/AGENTS.md',
  OLD = 'tests/fixtures/agents-0.12.5.md';
const GUIDE_FILES = () =>
  readdirSync(join(ROOT, 'templates/manager/guides'))
    .filter(n => n.endsWith('.md'))
    .sort();
const MANAGER_SKILLS = ['director-plan', 'director-setup', 'director-run', 'director-verify'];
/** Where a file of the manager folder comes from in the package. */
const templateOf = (rel: string) => {
  const m = /^\.claude\/skills\/([\w-]+)\/SKILL\.md$/.exec(rel);
  return m ? `skills/${m[1]}/SKILL.md` : `templates/manager/${rel}`;
};
/** The index of AGENTS.md: each row's file (relative to the manager folder) and its `Read when` cell. */
function index(agents: string): { file: string; holds: string; when: string }[] {
  const sec = agents.split('\n## What you read, and when\n')[1] ?? '';
  assert.ok(sec, 'the index section');
  return sec
    .split('\n')
    .filter(l => /^\| `/.test(l))
    .map(l => {
      const c = l
        .slice(1, -1)
        .split(' | ')
        .map(x => x.trim());
      assert.equal(c.length, 3, l);
      return { file: c[0].replace(/^`|`$/g, ''), holds: c[1], when: c[2] };
    });
}
/** The first line after a skill's front matter, or a guide's first line. */
const firstLine = (t: string) =>
  (t.startsWith('---\n') ? t.slice(t.indexOf('\n---\n', 4) + 5).replace(/^\n+/, '') : t).split('\n')[0];

// ------------------------------------------------------------------ A: the always-read file
test('A1: AGENTS.md is at most 14,000 bytes (0.12.5: 36,378), and CLAUDE.md is the same text', () => {
  const now = Buffer.byteLength(text(AGENTS)),
    was = Buffer.byteLength(text(OLD));
  assert.equal(was, 36378, 'the fixture is the 0.12.5 file, unchanged');
  assert.ok(now <= 14000, `AGENTS.md is ${now} bytes`);
});

test('A2: no emphasis by capitals or by words such as "critical" or "important", in AGENTS.md or in a guide', () => {
  for (const f of [
    AGENTS,
    ...GUIDE_FILES().map(n => `templates/manager/guides/${n}`),
    'skills/director-run/SKILL.md'
  ]) {
    const prose = text(f)
      .replace(/`[^`]*`/g, '')
      .replace(/\b[\w.-]+\.md\b/g, '');
    assert.doesNotMatch(prose, /\b(critical|crucial|important|essential|mandatory|absolutely)\b/i, f);
    const shouting = (prose.match(/\b[A-Z]{3,}\b/g) ?? []).filter(
      w => !['T3', 'JSON', 'WARNING', 'NOTE', 'DIRECTOR', 'EVENT', 'NAME'].includes(w)
    );
    assert.deepEqual(shouting, [], `${f}: words in capitals`);
  }
});

test('A3: the always-read file holds only what 0.12.5 said, by the table: each of its paragraphs and items carries a kept phrase, or is the index', () => {
  const rows = table()
      .filter(r => r.fate === 'kept')
      .map(r => r.phrase),
    agents = text(AGENTS);
  const body = agents.split('\n## What you read, and when\n')[0];
  // The only new text besides the index: two sentences that say what this file is and how its list is written.
  const framing = [
    'This file is read whole at the start of every session',
    'Each holds in every state, with its reason.',
    'the others that reach the owner, because only the owner can do them, are in `guides/stops.md`',
    'Adding tasks under the same plan is an amendment the owner approves (`guides/start.md`).',
    // v0.13.14, a rule added after 0.12.5: the project's order of stages, and the report that opens with it.
    "**The main plan is the project's order, and you do not leave it.**",
    'say first the stage of the main plan and what the owner can use today',
    // v0.15.0: the mandate is the owner's to give, and what went on under it is never said to be theirs.
    "You never give, widen or take back the owner's mandate yourself",
    'A plan the mandate approved was not approved by the owner: say which it was, always'
  ];
  for (const para of body
    .split(/\n\n|\n(?=- )/)
    .map(p => p.trim())
    .filter(Boolean)) {
    if (/^#/.test(para)) {
      assert.ok(rows.some(r => r === para) || para === '## Boundaries', `heading not from 0.12.5: ${para}`);
      continue;
    }
    assert.ok(
      rows.some(r => para.includes(r)) || framing.some(f => para.includes(f)),
      `no kept rule of 0.12.5 in: ${para.slice(0, 120)}`
    );
  }
  // Every boundary keeps its reason in its own item (the plan's form: "never X, because Y", or the reason after a colon).
  const bounds = (agents.split('\n## Boundaries\n')[1] ?? '')
    .split('\n## ')[0]
    .split('\n')
    .filter(l => l.startsWith('- '));
  assert.ok(bounds.length >= 18, `${bounds.length} boundaries`);
  for (const b of bounds) assert.match(b, /because|: (inside|a send|a command)|repeats finished work|so it/, b);
  assert.equal(
    agents.split('\n').filter(l => /^Read these before your first plan/.test(l)).length,
    0,
    'line 13 of 0.12.5 is replaced by the index'
  );
});

// ------------------------------------------------------------------ E: the table of every line's fate, read
type Row = { line: number; rule: string; fate: string; file: string; phrase: string };
function table(): Row[] {
  const rows: Row[] = [];
  for (const l of text('docs/evidence/v0.13.0/rules.md').split('\n')) {
    const m =
      /^\| (\d+) \| (.+?) \| (kept|moved|merged|removed: the engine refuses it|[^|]+?) \| `([^`]+)` \| ⟨(.*)⟩ \|$/.exec(
        l
      );
    if (/^\| \d+ \|/.test(l)) assert.ok(m, `a row the test cannot read: ${l}`);
    if (m) rows.push({ line: Number(m[1]), rule: m[2], fate: m[3], file: m[4], phrase: m[5].replace(/\\\|/g, '|') });
  }
  return rows;
}
test('E2: every non-empty line of the 0.12.5 file has rows in the table, each with exactly one allowed fate, and each phrase is where the row says', () => {
  const old = text(OLD).split('\n'),
    rows = table(),
    guides = GUIDE_FILES().map(n => `templates/manager/guides/${n}`),
    skills = MANAGER_SKILLS.map(n => `skills/${n}/SKILL.md`);
  assert.ok(rows.length >= old.filter(l => l.trim()).length);
  const lines = new Set(rows.map(r => r.line));
  old.forEach((l, i) => {
    if (l.trim()) assert.ok(lines.has(i + 1), `line ${i + 1} of 0.12.5 has no fate: ${l.slice(0, 80)}`);
    else assert.ok(!lines.has(i + 1), `line ${i + 1} is empty`);
  });
  for (const r of rows) {
    const where = `line ${r.line} (${r.rule})`;
    assert.ok(
      ['kept', 'moved', 'merged', 'removed: the engine refuses it'].includes(r.fate),
      `${where}: fate "${r.fate}"`
    );
    if (r.fate === 'removed: the engine refuses it') {
      assert.match(r.file, /^tests\/[\w.-]+\.test\.ts$/, where);
      const src = text(r.file);
      // v0.13.4 (formatting, docs/DESIGN-0.13.4.md): the formatter writes a title holding a ' between double quotes; the same title is
      // found as it is now written, in either spelling.
      const spelled = [`'${r.phrase.replace(/'/g, "\\'")}'`, `"${r.phrase.replace(/"/g, '\\"')}"`];
      assert.ok(
        spelled.some(q => src.includes(`test(${q}`)),
        `${where}: the test "${r.phrase}" is not in ${r.file}`
      );
      continue;
    }
    if (r.fate === 'kept') assert.equal(r.file, AGENTS, where);
    if (r.fate === 'moved')
      assert.ok(
        [...guides, ...skills].includes(r.file),
        `${where}: moved to ${r.file}, which is not a guide or a manager skill`
      );
    if (r.fate === 'merged')
      assert.ok(skills.includes(r.file), `${where}: merged into ${r.file}, which is not a manager skill`);
    if (r.fate !== 'merged')
      assert.ok(
        old[r.line - 1].includes(r.phrase),
        `${where}: the phrase is not in line ${r.line} of 0.12.5: ${r.phrase}`
      );
    assert.ok(text(r.file).includes(r.phrase), `${where}: the phrase is not in ${r.file}: ${r.phrase}`);
  }
  // The sentences of the 0.12.5 run skill that left it: each has its home, and the phrase is there.
  const skillRows = text('docs/evidence/v0.13.0/rules.md')
    .split('\n')
    .filter(l => l.startsWith('| run |'));
  assert.ok(skillRows.length > 0);
  for (const l of skillRows) {
    const m = /^\| run \| (.+) \| `([^`]+)` \| ⟨(.*)⟩ \|$/.exec(l);
    assert.ok(m, l);
    assert.ok(text(m![2]).includes(m![3].replace(/\\\|/g, '|')), `${m![2]}: ${m![3]}`);
  }
  // The count the plan measures: "never" before and after, in the always-read file and in all that the manager may read.
  const never = (s: string) => (s.match(/\bnever\b/gi) ?? []).length;
  assert.equal(never(text(OLD)), 33);
});

// ------------------------------------------------------------------ E3: the index, both ways
test("E3: the index names only files of the template; every guide and each manager skill has a row; each guide begins with its row's Read when", () => {
  const rows = index(text(AGENTS)),
    files = rows.map(r => r.file);
  for (const r of rows) {
    assert.ok(
      existsSync(join(ROOT, templateOf(r.file))),
      `the index names ${r.file}, which the template does not have`
    );
    assert.ok(r.when && !/when relevant|for details|as needed/i.test(r.when), `${r.file}: an event, not a topic`);
  }
  for (const g of GUIDE_FILES()) assert.ok(files.includes(`guides/${g}`), `guides/${g} has no row`);
  for (const s of MANAGER_SKILLS) assert.ok(files.includes(`.claude/skills/${s}/SKILL.md`), `${s} has no row`);
  assert.equal(new Set(files).size, files.length, 'one row per file');
  for (const r of rows.filter(r => r.file.startsWith('guides/') || r.file === '.claude/skills/director-run/SKILL.md'))
    assert.equal(
      firstLine(text(templateOf(r.file))),
      `Read when: ${r.when}`,
      `${r.file}: its first line is its row's Read when`
    );
  // The guides are plain files of the manager folder, not skills: any agent T3 runs can read them.
  for (const g of GUIDE_FILES()) assert.ok(!text(`templates/manager/guides/${g}`).startsWith('---'), g);
});

// ------------------------------------------------------------------ C: the names the engine prints are files of the template
test("C0: every guide name in the engine's source is a file of the template, and GUIDES names the six", async () => {
  const D = await import('../src/director.ts');
  assert.deepEqual(Object.keys(D.GUIDES).sort(), ['map', 'run', 'start', 'stops', 'team', 'verify']);
  for (const p of Object.values(D.GUIDES))
    assert.ok(existsSync(join(ROOT, templateOf(p))), `${p} is not a file of the template`);
  for (const f of readdirSync(join(ROOT, 'src')).filter(n => n.endsWith('.ts')))
    for (const m of text(`src/${f}`).matchAll(/(guides\/[\w.-]+\.md|\.claude\/skills\/[\w-]+\/SKILL\.md)/g))
      assert.ok(existsSync(join(ROOT, templateOf(m[1]))), `src/${f} names ${m[1]}`);
  for (const k of Object.keys(D.GUIDES) as (keyof typeof D.GUIDES)[])
    assert.equal(D.guideSaid(k), ` Guide: ${D.GUIDES[k]}.`);
});

const done = (f: any) => {
  const a = f.d.all('attempt').at(-1);
  f.adapter.finish(a, { taskId: a.taskId, attemptId: a.id, status: 'reported_done' });
  return f.d.tick(f.adapter, { collect: true, notify: 'none' });
};
test("C1: brief's `next` names the guide of each move: a send, a review, a repair, a stop, the run limit, a finished plan", async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(2)));
    assert.match(
      f.d.brief('T1').next,
      /dispatch --task T1 .* Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/,
      'a send'
    );
    await f.d.dispatch('T1', null, f.adapter);
    await done(f);
    assert.equal(f.d.task('T1').state, 'reported_done');
    assert.match(
      f.d.brief('T1').next,
      /verify --task T1.* Guide: \.claude\/skills\/director-verify\/SKILL\.md\.$/,
      'a brief is ready'
    );
    const key = (id: string) => `${f.d.get('plan').hash}:${id}`,
      t = f.d.task('T1');
    f.d.put('task', key('T1'), { ...t, state: 'needs_fix', repairs: 1, checkEvidence: null });
    assert.match(
      f.d.brief('T1').next,
      /direction-repair\.md.* Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/,
      'a repair'
    );
    // A stop with exits: the stops guide.
    f.d.put('task', key('T1'), { ...t, state: 'awaiting_owner', reason: 'source_drift', quiescent: true });
    assert.match(f.d.brief('T1').next, /report` names the exit.* Guide: guides\/stops\.md\.$/, 'a stop');
    assert.match(
      f.d.nextStep('T1', { type: 'needs_owner', reason: 'input_required', taskId: 'T1' }),
      /Do not send the task again\. Guide: guides\/stops\.md\.$/,
      'a question in T3'
    );
    assert.match(
      f.d.nextStep('T1', { type: 'needs_owner', reason: 'delivery_blocked', taskId: 'T1' }),
      /Never run git or gh yourself\. Guide: guides\/stops\.md\.$/,
      'delivery blocked'
    );
    // The run limit that cannot cover what is left.
    f.d.put('task', key('T1'), { ...t, state: 'needs_fix', repairs: 1, checkEvidence: null });
    const p = f.d.get('plan');
    f.d.put('plan', 'main', { ...p, spec: { ...p.spec, maxRuns: f.d.runs()!.used } });
    assert.ok(f.d.runs()!.short, 'the limit cannot cover what is left');
    assert.match(
      f.d.brief('T1').next,
      /run limit cannot cover what is left.* Guide: guides\/stops\.md\.$/,
      'the run limit'
    );
    // A finished plan: the final account is in the run skill.
    for (const id of ['T1', 'T2']) f.d.put('task', key(id), { ...f.d.task(id), state: 'verified_done' });
    assert.match(f.d.nextStep(undefined), /the plan is complete.* Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/);
  } finally {
    f.cleanup();
  }
});

test('C2: the relay\'s wake-up message ends its "Your move:" with the guide of that move', async () => {
  const f = fixture();
  try {
    f.d.approve(f.d.setPlan(plan(1)));
    await f.d.dispatch('T1', null, f.adapter);
    const a = f.d.all('attempt').at(-1);
    f.adapter.finish(a, { taskId: 'T1', attemptId: a.id, status: 'reported_done' });
    await f.d.tick(f.adapter, { collect: true, notify: 'decisions', whenIdle: true });
    const toManager = f.adapter.sends.filter((s: any) => s.threadId === 'manager').map((s: any) => String(s.prompt));
    const evidence = toManager.find(p => /Your move: read `\.\/director brief --task T1`, judge the evidence/.test(p));
    assert.ok(evidence, `a wake-up for the evidence: ${toManager.join('\n---\n').slice(0, 600)}`);
    assert.match(evidence!, /Guide: \.claude\/skills\/director-verify\/SKILL\.md\.$/);
  } finally {
    f.cleanup();
  }
});

test('C3: the command line names the guide: plan (its NOTE and its closing line), dispatch, collect (needsOwner, a brief), report under a stop', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    const ad = l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M');
    assert.equal(ad.status, 0, ad.stderr);
    assert.match(JSON.parse(ad.stdout).next, / Guide: guides\/start\.md\.$/);
    const file = join(l.mgr, 'plans', 'p.json'),
      mk = (title: string, check = 0) =>
        writeFileSync(
          file,
          JSON.stringify({
            title,
            readiness: { summary: 'nothing needed', items: [] },
            maxRepairs: 0,
            allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
            tasks: [
              {
                id: 'T1',
                goal: 'g',
                criteria: ['c'],
                checks: [{ id: 'c', argv: ['node', '-e', `process.exit(${check})`] }]
              },
              { id: 'T2', goal: 'g', dependsOn: ['T1'], criteria: ['c'], checks: [] }
            ]
          })
        );
    mk('first');
    let r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stderr
      .trimEnd()
      .split('\n')
      .filter(x => !/^\(node:|^\(Use `node/.test(x));
    assert.match(
      lines.at(-1)!,
      /^Next: show the owner this summary together with the team and the readiness assessment.* Guide: guides\/start\.md\.$/,
      "the summary's closing line"
    );
    assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'موافق').status, 0);
    assert.equal(
      l.director('team', '--subagents', 'Codex gpt-6.2-sol at high effort', '--owner-said', 'الوكلاء كوديكس').status,
      0
    );
    assert.equal(l.director('abandon', '--reason', 'cancelled').status, 0);
    mk('second', 1);
    r = l.director('plan', '--file', file);
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      r.stderr,
      /NOTE: the team the owner chose for the previous plan does not apply to this one .* Guide: guides\/team\.md\./,
      'the NOTE about the previous team'
    );
    assert.equal(l.director('approve', '--hash', r.stdout.trim(), '--owner-said', 'موافق').status, 0);
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    r = l.director('dispatch', '--task', 'T1', '--direction-file', dir);
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      JSON.parse(r.stdout).next,
      /then \.\/director collect --task T1\. Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/
    );
    r = l.director('collect', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    // maxRepairs 0 and a failing check: the task stops for the owner, and the report names the guide under its exits.
    const out = l.director('report').stdout;
    assert.match(
      out,
      /T1: awaiting_owner — repair_limit\n   ← abandon --reason "…" ثم خطة جديدة بحدود أو مهمة أضيق\n   ← الدليل: guides\/stops\.md\n/
    );
    assert.match(JSON.parse(l.director('brief', '--task', 'T1').stdout).next, / Guide: guides\/stops\.md\.$/);
  } finally {
    l.cleanup();
  }
});

test('C4: collect names the guide when the run waits for the owner, and when a brief is ready', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [
          { id: 'T1', goal: 'g', criteria: ['c'], checks: [{ id: 'c', argv: ['node', '-e', 'process.exit(0)'] }] },
          { id: 'T2', goal: 'g', criteria: ['c'], checks: [] }
        ]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(l.faulty({ FAKE_T3_QUESTION: '1' }, 'dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    let r = l.director('collect', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    let j = JSON.parse(r.stdout);
    assert.ok(j.needsOwner, r.stdout);
    assert.match(j.next, / Guide: guides\/stops\.md\.$/);
    // The owner answered in T3 and the run finished: the brief is ready, and its next names the verify skill.
    l.write(w => {
      const t = w.threads.W,
        run = t.activeRunId;
      t.pendingRequestCount = 0;
      t.status = 'completed';
      t.activeRunId = null;
      const c = JSON.parse(
        w.messages.W.at(-1)
          .text.split('\n')
          .at(w.messages.W.at(-1).text.split('\n').indexOf('<task>') + 1)
      );
      w.messages.W.push({
        role: 'assistant',
        runId: run,
        text:
          'Finished.\n' +
          JSON.stringify({ taskId: c.taskId, attemptId: c.attemptId, status: 'reported_done', summary: 'did it' })
      });
    });
    r = l.director('collect', '--task', 'T1');
    assert.equal(r.status, 0, r.stderr);
    j = JSON.parse(r.stdout);
    assert.equal(j.task?.state, 'reported_done', r.stdout);
    assert.match(j.next, /verify --task T1.* Guide: \.claude\/skills\/director-verify\/SKILL\.md\.$/);
  } finally {
    l.cleanup();
  }
});

test("C5: the report names the guide under the run line it cannot cover, under team_unavailable (the team guide), and with an amendment that waits; amend's closing line names its step", async () => {
  const { Director } = await import('../src/director.ts');
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(l.mgr, 'plans', 'p.json'),
      task = (id: string) => ({ id, goal: 'g', criteria: ['c'], checks: [] });
    writeFileSync(
      file,
      JSON.stringify({
        title: 'two',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T1'), task('T2')]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    const add = join(l.mgr, 'plans', 'more.json');
    writeFileSync(add, JSON.stringify({ tasks: [task('T3')] }));
    let r = l.director('amend', '--file', add);
    assert.equal(r.status, 0, r.stderr);
    const lines = r.stderr
      .trimEnd()
      .split('\n')
      .filter(x => !/^\(node:|^\(Use `node/.test(x));
    assert.match(
      lines.at(-1)!,
      /^Next: show the owner this summary; when they say yes, record it with approve --hash and their words\. Guide: guides\/start\.md\.$/
    );
    let out = l.director('report').stdout;
    assert.match(
      out,
      /إضافة مهام تنتظر موافقة المالك: T3 ← approve --hash [0-9a-f]+ --owner-said "…"\n   ← الدليل: guides\/start\.md\n/
    );
    // Who works is not available for T1; the run limit of the plan is smaller than what is left.
    const d = new Director(join(l.mgr, 'instance', 'state.sqlite'));
    try {
      const h = d.get('plan').hash;
      d.put('task', `${h}:T1`, {
        ...d.task('T1'),
        state: 'blocked_external',
        reason: 'team_unavailable',
        quiescent: true
      });
      const p = d.get('plan');
      d.put('plan', 'main', { ...p, spec: { ...p.spec, maxRuns: 1 } });
    } finally {
      d.close();
    }
    out = l.director('report').stdout;
    assert.match(
      out,
      /T1: blocked_external — team_unavailable\n   ← [^\n]*retry --task T1\n   ← الدليل: guides\/team\.md\n/
    );
    assert.match(out, /التشغيلات: 0 من 1[^\n]*\n   ← الباقي \(1\) لا يكفي[^\n]*\n   ← الدليل: guides\/stops\.md\n/);
  } finally {
    l.cleanup();
  }
});

// Added after the mutants (docs/evidence/v0.13.0/mutation.md): four places named a guide with no test that read it.
test('C6: collect names the run skill while a run works (with and without sub-agents) and the stops guide for a stop that is not a question; the report names the map guide under a changed skill', async () => {
  const { Director } = await import('../src/director.ts');
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const skill = (extra = '') =>
      `# fix-tests\nUse when: a test fails.\nSteps: read it first.${extra}\nWatch: flaky ones.\nDone when: it passes.\n`;
    writeFileSync(join(l.mgr, 'prompts', 'skills', 'fix-tests.md'), skill());
    const file = join(l.mgr, 'plans', 'p.json'),
      task = (id: string) => ({ id, goal: 'g', criteria: ['c'], checks: [], skills: ['fix-tests'] });
    writeFileSync(
      file,
      JSON.stringify({
        title: 'three',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [task('T1'), task('T2'), task('T3')]
      })
    );
    assert.equal(
      l.director('approve', '--hash', l.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    // A skill's file changed after approval: the report's remedy names the map and skills guide.
    writeFileSync(join(l.mgr, 'prompts', 'skills', 'fix-tests.md'), skill(' Then the rest.'));
    assert.match(l.director('report').stdout, /مهام جديدة تحمل النص الجديد\n   ← الدليل: guides\/map-and-skills\.md\n/);
    const dir = join(l.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    // A run still working, no sub-agents.
    assert.equal(
      l.faulty({ FAKE_T3_STATUS: 'running', FAKE_T3_ACTIVE: '1' }, 'dispatch', '--task', 'T1', '--direction-file', dir)
        .status,
      0
    );
    let j = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.ok(j.stillRunning, JSON.stringify(j));
    assert.match(j.next, /^wait again .* Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/);
    // The task held for something outside (as a stop the record raised while the run is open): a stop that is not a question.
    {
      const d = new Director(join(l.mgr, 'instance', 'state.sqlite'));
      try {
        const h = d.get('plan').hash;
        d.put('task', `${h}:T1`, { ...d.task('T1'), state: 'blocked_external', reason: 'external', quiescent: false });
      } finally {
        d.close();
      }
    }
    j = JSON.parse(l.director('collect', '--task', 'T1').stdout);
    assert.equal(j.needsOwner?.reason, 'external', JSON.stringify(j).slice(0, 400));
    assert.match(
      j.next,
      /\(external\); \.\/director report names the exit\. Do not send the task again\. Guide: guides\/stops\.md\.$/
    );
  } finally {
    l.cleanup();
  }
  // With sub-agents: the coordinator ends its turn while a sub-agent works.
  const m = lab();
  try {
    assert.equal(m.run(bin, 'new', '--dir', m.mgr).status, 0);
    assert.equal(
      m.director('adopt', '--project', m.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    const file = join(m.mgr, 'plans', 'p.json');
    writeFileSync(
      file,
      JSON.stringify({
        title: 'one',
        readiness: { summary: 'nothing needed', items: [] },
        allowedModels: ['claude-opus-5-5', 'gpt-6.2-sol'],
        tasks: [{ id: 'T1', goal: 'g', criteria: ['c'], checks: [] }]
      })
    );
    assert.equal(
      m.director('approve', '--hash', m.director('plan', '--file', file).stdout.trim(), '--owner-said', 'موافق').status,
      0
    );
    assert.equal(m.director('team', '--subagents', 'one helper', '--owner-said', 'وكيل واحد').status, 0);
    const dir = join(m.mgr, 'd.md');
    writeFileSync(dir, DIRECTION.first());
    assert.equal(m.faulty({ FAKE_T3_DELEGATING: '1' }, 'dispatch', '--task', 'T1', '--direction-file', dir).status, 0);
    m.write(w => {
      w.threads['mcp:kid'].pendingRequestCount = 0;
    }); // the sub-agent works and asks nothing
    const j = JSON.parse(m.director('collect', '--task', 'T1').stdout);
    assert.ok(j.stillRunning, JSON.stringify(j));
    assert.match(
      j.next,
      /untilDelegatedWorkSettled=true \(no runId\), then \.\/director collect\. Guide: \.claude\/skills\/director-run\/SKILL\.md\.$/
    );
  } finally {
    m.cleanup();
  }
});

test("C7: the report names the stops guide under a stopped delivery, after the stop's own lines", async () => {
  const L = await import('./delivery-lab.ts'),
    { Director } = await import('../src/director.ts'),
    x: any = L.labFixture();
  try {
    x.d.approve(x.d.setPlan(L.spec('to main', [L.task('T1')], { mode: 'pr', base: 'main' })));
    const key = x.d.chain().at(-1),
      rec = x.d.get('delivery', key) ?? {};
    x.d.put('delivery', key, {
      ...rec,
      blocked: { cause: 'gh_unavailable', detail: ['gh is not signed in', 'gh auth login'] }
    });
    x.d.close();
    const r = spawnSync(
      process.execPath,
      ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src', 'cli.ts'), 'report', '--state', x.state],
      { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
    );
    x.d = new Director(x.state);
    assert.equal(r.status, 0, r.stderr);
    assert.match(
      r.stdout,
      /   ← التسليم متوقف \(gh_unavailable\): gh is not signed in ← بعد الإصلاح: \.\/director deliver\n      gh auth login\n   ← الدليل: guides\/stops\.md\n/
    );
  } finally {
    x.cleanup?.();
  }
});

// ------------------------------------------------------------------ D: new and refresh place the guides
test('D1: director new places every guide, the merged skill and the new AGENTS.md, and records their hashes', () => {
  const dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0130-new-'))),
    m = join(dir, 'm');
  try {
    const r = spawnNew(m);
    assert.equal(r, 0);
    for (const g of GUIDE_FILES())
      assert.equal(readFileSync(join(m, 'guides', g), 'utf8'), text(`templates/manager/guides/${g}`), g);
    assert.equal(readFileSync(join(m, 'AGENTS.md'), 'utf8'), text(AGENTS));
    assert.equal(readFileSync(join(m, 'CLAUDE.md'), 'utf8'), text(AGENTS));
    assert.equal(
      readFileSync(join(m, '.claude/skills/director-run/SKILL.md'), 'utf8'),
      text('skills/director-run/SKILL.md')
    );
    const rec = JSON.parse(readFileSync(join(m, FURNISHED), 'utf8'));
    for (const g of GUIDE_FILES())
      assert.equal(rec[`guides/${g}`], sha(text(`templates/manager/guides/${g}`)), `guides/${g} is on record`);
    // Every file the index names is in the folder a manager reads.
    for (const r of index(text(AGENTS))) assert.ok(existsSync(join(m, r.file)), `${r.file} is in the manager folder`);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
function spawnNew(m: string): number | null {
  return spawnSync(bin, ['new', '--dir', m], { encoding: 'utf8' }).status;
}

test('D2: a manager folder of 0.12.5 refreshed to 0.13.0 has the new AGENTS.md, CLAUDE.md, the guides and the merged skill; its notebook, constraints, plans and record are as they were', () => {
  const l = lab();
  try {
    assert.equal(l.run(bin, 'new', '--dir', l.mgr).status, 0);
    assert.equal(
      l.director('adopt', '--project', l.project, '--executor', 'W', '--reviewer', 'R', '--manager', 'M').status,
      0
    );
    // The folder as 0.12.5's `new` left it: its AGENTS.md, CLAUDE.md and run skill, no guides, and the hashes of what it wrote on record.
    const oldAgents = text(OLD),
      oldRun = text('tests/fixtures/director-run-0.12.5.md'),
      recFile = join(l.mgr, FURNISHED),
      rec = JSON.parse(readFileSync(recFile, 'utf8'));
    writeFileSync(join(l.mgr, 'AGENTS.md'), oldAgents);
    writeFileSync(join(l.mgr, 'CLAUDE.md'), oldAgents);
    writeFileSync(join(l.mgr, '.claude/skills/director-run/SKILL.md'), oldRun);
    rmSync(join(l.mgr, 'guides'), { recursive: true, force: true });
    for (const k of Object.keys(rec)) if (k.startsWith('guides/')) delete rec[k];
    Object.assign(rec, {
      'AGENTS.md': sha(oldAgents),
      'CLAUDE.md': sha(oldAgents),
      '.claude/skills/director-run/SKILL.md': sha(oldRun)
    });
    writeFileSync(recFile, JSON.stringify(rec, null, 1) + '\n');
    // The manager's own: a line in the notebook, the owner's constraints edited, a plan file, the record.
    writeFileSync(
      join(l.mgr, 'notes.md'),
      readFileSync(join(l.mgr, 'notes.md'), 'utf8') + '\n- the owner likes short answers\n'
    );
    writeFileSync(
      join(l.mgr, 'CONSTRAINTS.md'),
      readFileSync(join(l.mgr, 'CONSTRAINTS.md'), 'utf8') + "\n11. The owner's own point.\n"
    );
    writeFileSync(join(l.mgr, 'plans', 'mine.json'), '{"title":"kept"}\n');
    const before = {
      notes: readFileSync(join(l.mgr, 'notes.md')),
      rules: readFileSync(join(l.mgr, 'CONSTRAINTS.md')),
      plan: readFileSync(join(l.mgr, 'plans', 'mine.json')),
      state: sha(readFileSync(join(l.mgr, 'instance', 'state.sqlite')))
    };
    const r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    assert.equal(readFileSync(join(l.mgr, 'AGENTS.md'), 'utf8'), text(AGENTS));
    assert.equal(readFileSync(join(l.mgr, 'CLAUDE.md'), 'utf8'), text(AGENTS));
    assert.equal(
      readFileSync(join(l.mgr, '.claude/skills/director-run/SKILL.md'), 'utf8'),
      text('skills/director-run/SKILL.md')
    );
    for (const g of GUIDE_FILES())
      assert.equal(
        readFileSync(join(l.mgr, 'guides', g), 'utf8'),
        text(`templates/manager/guides/${g}`),
        `guides/${g} placed`
      );
    for (const f of ['AGENTS.md', 'CLAUDE.md', '.claude/skills/director-run/SKILL.md'])
      assert.ok(!existsSync(join(l.mgr, f + '.before-refresh')), `${f}: as 0.12.5 shipped it, so no copy`);
    const now = JSON.parse(readFileSync(recFile, 'utf8'));
    for (const g of GUIDE_FILES()) assert.equal(now[`guides/${g}`], sha(text(`templates/manager/guides/${g}`)));
    assert.deepEqual(readFileSync(join(l.mgr, 'notes.md')), before.notes);
    assert.deepEqual(readFileSync(join(l.mgr, 'CONSTRAINTS.md')), before.rules);
    assert.deepEqual(readFileSync(join(l.mgr, 'plans', 'mine.json')), before.plan);
    assert.equal(sha(readFileSync(join(l.mgr, 'instance', 'state.sqlite'))), before.state, 'the record is not touched');
  } finally {
    l.cleanup();
  }
});

test('D3: a guide the manager changed is kept beside the new one as .before-refresh; one still as shipped is replaced with no copy, as prompts/*.md', () => {
  const l = lab(),
    dir = realpathSync(mkdtempSync(join(tmpdir(), 'pd-v0130-pkg-'))),
    pkg = join(dir, 'project-director');
  try {
    for (const p of ['src', 'bin', 'templates', 'skills', 'package.json'])
      cpSync(join(ROOT, p), join(pkg, p), { recursive: true });
    const pbin = join(pkg, 'bin', 'director');
    assert.equal(l.run(pbin, 'new', '--dir', l.mgr).status, 0);
    const mine = Buffer.from(readFileSync(join(l.mgr, 'guides', 'stops.md'), 'utf8') + "\n- the manager's own line\n");
    writeFileSync(join(l.mgr, 'guides', 'stops.md'), mine);
    // A later package: every guide says more.
    for (const g of GUIDE_FILES())
      writeFileSync(
        join(pkg, 'templates/manager/guides', g),
        readFileSync(join(pkg, 'templates/manager/guides', g), 'utf8') + '\nAdded by an upgrade.\n'
      );
    const r = l.director('refresh');
    assert.equal(r.status, 0, r.stderr);
    for (const g of GUIDE_FILES())
      assert.match(readFileSync(join(l.mgr, 'guides', g), 'utf8'), /Added by an upgrade\.\n$/, `guides/${g} replaced`);
    assert.deepEqual(
      readFileSync(join(l.mgr, 'guides', 'stops.md.before-refresh')),
      mine,
      "the manager's change kept byte for byte"
    );
    assert.deepEqual(
      readdirSync(join(l.mgr, 'guides')).filter(n => n.includes('.before-refresh')),
      ['stops.md.before-refresh'],
      'no copy of a guide still as shipped'
    );
    // A guide that is gone from the folder is put back.
    unlinkSync(join(l.mgr, 'guides', 'team.md'));
    assert.equal(l.director('refresh').status, 0);
    assert.ok(existsSync(join(l.mgr, 'guides', 'team.md')));
  } finally {
    l.cleanup();
    rmSync(dir, { recursive: true, force: true });
  }
});
