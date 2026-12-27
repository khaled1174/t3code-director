// v0.17.0, joined with 0.15 and 0.16: the interface on records that the ENGINE wrote (tests/view-lab.ts drives the scripted T3 and a real
// repository to each state). Every statement the page is given is compared with what `./director report` and `./director list` print for
// the same record: the engine is right, and the page follows.
import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { scratch } from './delivery-lab.ts';
import { collect, type World } from './mandate-lab.ts';
import { SCENES } from './view-lab.ts';
import {
  projectsOf,
  refresh,
  shapeHome,
  shapeProject,
  shapePlan,
  shapeTask,
  bundle,
  snapshotHtml
} from '../src/view.ts';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const built = new Map<string, Promise<World>>();
/** One record for each state, written once by the engine and read by every test that asks for it. */
const scene = (name: string) => {
  if (!built.has(name)) built.set(name, SCENES[name]());
  return built.get(name)!;
};
after(async () => {
  for (const x of built.values()) (await x.catch(() => null))?.cleanup();
  rmSync(scratch, { recursive: true, force: true });
});
const cli = (x: World, ...args: string[]) => {
  const r = spawnSync(
    process.execPath,
    ['--experimental-strip-types', '--no-warnings', join(ROOT, 'src/cli.ts'), ...args, '--state', x.d.file],
    { encoding: 'utf8', env: { ...process.env, DIRECTOR_NO_RELAY: '1' } }
  );
  assert.equal(r.status, 0, r.stderr);
  return r.stdout;
};
/** The page's data for one record, read as the server reads it. */
function page(x: World) {
  const ps = projectsOf([x.state], { trust: true });
  refresh(ps[0]);
  const home = shapeHome(ps).projects[0];
  assert.equal(home.state, 'ok', JSON.stringify(home.problem));
  const project = shapeProject(ps[0]),
    key = home.plan.key;
  return {
    ps,
    home,
    project,
    key,
    plan: shapePlan(ps[0], key),
    task: (id: string) => shapeTask(ps[0], key, id),
    all: () => bundle(ps),
    close: () => {
      try {
        ps[0].reader?.close();
      } catch {}
      ps[0].reader = null;
    }
  };
}
type Page = ReturnType<typeof page>;
const hard = (p: any) => p.waits.filter((w: any) => !w.soft);
const kinds = (ws: any[]) => ws.map(w => w.kind);
const texts = (w: any) => w.body.map((b: any) => b.text ?? b.ours.en).join('\n');
/** What the list says waits, as its own two counts. */
const counts = (list: string) => ({
  waits: Number(list.match(/ينتظر قرارك: (\d+)/)?.[1] ?? 0),
  review: Number(list.match(/قائمة المراجعة، متى شئت: (\d+)/)?.[1] ?? 0)
});
/** The page and the list agree on what waits: how many, of which kinds and in which order, and how many are to look at. */
function sameAsList(x: World, p: Page) {
  const n = x.d.listNow(),
    list = cli(x, 'list');
  const listed = p.home.waits.filter((w: any) => ['held', 'question', 'close', 'decision'].includes(w.kind));
  assert.deepEqual(
    listed.map((w: any) => (w.kind === 'decision' ? 'plan' : w.kind)),
    n.waits.map((w: any) => w.kind),
    'the same things wait, in the engine’s order'
  );
  assert.equal(listed.length, counts(list).waits);
  assert.equal(p.home.waits.find((w: any) => w.kind === 'review_list')?.entries.length ?? 0, counts(list).review);
  return list;
}

test('a mandate through three stages: nothing waits, and the page says what was decided without the owner as the list does', async () => {
  const x = await scene('active'),
    p = page(x);
  try {
    const list = sameAsList(x, p),
      report = cli(x, 'report');
    assert.deepEqual(hard(p.home), [], list);
    assert.match(list, /لا شيء ينتظر قرارك/);
    assert.deepEqual([p.home.mandate.state, p.home.mandate.said, p.home.mandate.plans], ['active', 'امشِ بدوني', 3]);
    assert.match(report, /التفويض: ساري[^\n]*«امشِ بدوني»\n[^\n]*\n {3}مضت تحته: خطط 3/);
    assert.deepEqual([p.home.stage.index, p.home.stage.of], [3, 3]);
    assert.match(report, /الخطة الرئيسية: المرحلة 3 من 3/);
    assert.deepEqual(
      p.home.running.map((r: any) => [r.taskId, r.role]),
      [['S3', 'executor']]
    );
    assert.equal(p.home.relay.needed, true, 'the relay stays while the mandate stands and a stage is open');
    assert.ok(!kinds(p.home.waits).includes('complete'), 'a complete plan is not told to the owner under a mandate');
    // What was decided without him: three plans with their five conditions, two stages with their evidence, word for word the engine's.
    const o = p.project.onward,
      main = x.d.mainPlan()!;
    assert.equal(o.decided.length, 3);
    for (const row of o.decided) {
      const rec = x.d.get('decision', row.decision.id);
      assert.deepEqual(
        row.decision.criteria.map((c: any) => [c.name, c.verdict, c.by, c.evidence]),
        Object.entries(rec.criteria).map(([k, c]: any) => [k, c.verdict, c.by, c.evidence])
      );
      assert.equal(row.decision.criteria.length, 5);
      assert.equal(row.decision.outcome, 'go');
    }
    assert.deepEqual(
      o.closed.map((s: any) => [s.id, s.evidence, s.checks.map((c: any) => [c.id, c.ok])]),
      main.stages.filter(s => s.closed).map(s => [s.id, s.closed!.evidence, [[`${s.id} is there`, true]]])
    );
    for (const s of o.closed) assert.ok(list.includes(`أقفلها المحرّك تحت التفويض. الدليل: ${s.evidence}`), s.id);
    // For a person who was away: since his last recorded words.
    const said = x.d.all('event').findLast((e: any) => e.ownerSaid);
    assert.deepEqual(
      [o.away.since, o.away.said, o.away.act, o.away.plans, o.away.stages, o.away.tasks, o.away.aside, o.away.held],
      [said.time, 'امشِ بدوني', 'mandate_granted', 3, 2, 5, 0, 0]
    );
    // The plan: approved by the mandate, never in the owner's words; the decider's run is a step of its own.
    assert.deepEqual([p.plan.plan.approved.via, p.plan.plan.approved.said], ['mandate', null]);
    assert.deepEqual(
      p.plan.decision.runs.map((r: any) => [r.result, r.outcome, r.role]),
      [['decided', 'go', 'decider']]
    );
    assert.equal(p.plan.decision.rows[0].criteria.length, 5);
    assert.equal(p.plan.plan.split.totals['owner:plan'], undefined, 'the owner was not waited for');
  } finally {
    p.close();
  }
});

test('a question about T1 asked before it was held is its own on the page: the decision on T1 does not answer it', async () => {
  const x = await scene('held');
  // As the record keeps a question of the same task that is not about the entry.
  const q = x.d.get('question', 'Q1'),
    { entry: _, ...other } = q;
  x.d.put('question', 'Q1', other);
  const p = page(x);
  try {
    const w = p.home.waits.find((w: any) => w.key === 'question:Q1');
    assert.match(w.exit.en, /list --answer Q1 --owner-said/);
    assert.doesNotMatch(w.hint.en, /by your decision/);
  } finally {
    p.close();
    x.d.put('question', 'Q1', q);
  }
});

test('a held task, a review list and questions: the one message, in the engine’s order, each with the exit the list prints', async () => {
  const x = await scene('held'),
    p = page(x);
  try {
    const list = sameAsList(x, p),
      report = cli(x, 'report');
    assert.deepEqual(kinds(p.home.waits), ['held', 'question', 'question', 'review_list']);
    assert.match(report, / {3}ينتظر المالك: 3؛ في قائمة المراجعة: 1 ← \.\/director list/);
    const [held, q1, q2, review] = p.home.waits;
    // The held task: one wait, from the list; never a second one as a stopped task.
    assert.deepEqual([held.taskId, held.key, held.tier], ['T1', 'entry:L2', 'owner']);
    assert.match(
      held.title.en,
      /^T1 is held for your decision: the reviewer’s finding stands after all its repairs \(a security risk\)$/
    );
    assert.match(
      texts(held),
      /write T1\.txt\n1\. \[blocking\] the empty input is wrong[^]*again: the fix is small\nT2$/
    );
    assert.deepEqual(
      held.say.map((s: any) => s.en),
      ['Take T1 as it is', 'Have T1 done again in a new task'],
      'its checks pass, so it can be taken'
    );
    assert.ok(list.includes(`← ${held.exit.ar}`), 'the exit is the one the list prints');
    assert.match(held.exit.en, /list --decide L2 --keep --owner-said "…"/);
    // A question about the held task is answered by the decision on it; the other has its own exit.
    assert.deepEqual(
      [q1.taskId, q1.exit, q1.hint.en],
      ['T1', undefined, 'It is answered by your decision on T1 itself']
    );
    assert.match(list, /- Q1: سؤال المدير عن T1 أعلاه[^\n]*\n {6}يُجاب بقرارك في المهمة نفسها/);
    assert.deepEqual(q2.body, [
      { text: 'Which name for the command?' },
      { label: { ar: 'التوصية', en: 'Recommended' }, text: 'the short one' }
    ]);
    assert.ok(list.includes(`← ${q2.exit.ar}`));
    // The review list is one line with its count, and opens on each entry with what to say.
    assert.deepEqual(
      [review.soft, review.entries.length, review.title.en],
      [true, 1, 'The review list, whenever you like: 1']
    );
    const e = review.entries[0];
    assert.deepEqual(
      [e.id, e.taskId, e.risk, e.held, e.say.map((s: any) => s.en), e.exit.en],
      [
        'L1',
        'B',
        'other',
        false,
        ['Put L1 right', 'Keep L1 as it is'],
        'list --decide L1 --fix|--keep --owner-said "…"'
      ]
    );
    assert.ok(list.includes(`← ${e.exit.ar}`));
    assert.match(list, /- L1: B \(المرحلة S1\): وُضعت جانبًا بالتفويض/);
    // The plan and the task: held, and set aside by the mandate, never as the owner's.
    const states = Object.fromEntries(p.plan.tasks.map((t: any) => [t.id, [t.state, !!t.aside, t.entry ?? null]]));
    assert.deepEqual(states, {
      T1: ['held', false, 'L2'],
      T2: ['ready', false, null],
      B: ['accepted', true, 'L1'],
      S1: ['verified_done', false, null]
    });
    const b = p.plan.tasks.find((t: any) => t.id === 'B'),
      t1 = p.plan.tasks.find((t: any) => t.id === 'T1');
    assert.equal(b.story.find((g: any) => g.kind === 'owner').via, 'mandate');
    assert.deepEqual(
      [b, t1].map(t =>
        t.story
          .flatMap((g: any) => g.steps ?? [])
          .filter((s: any) => s.type === 'review')
          .map((s: any) => s.result)
      ),
      [
        ['fail', 'fail', 'fail'],
        ['fail', 'fail', 'fail']
      ],
      'the review that ended the repairs failed, held or set aside'
    );
    assert.equal(t1.wait.title.en, held.title.en);
    const task = p.task('T1');
    assert.deepEqual([task.state, task.entry, task.wait.exit.ar], ['held', 'L2', held.exit.ar]);
    assert.deepEqual(
      [p.task('B').aside, p.task('B').acceptance.via, p.task('B').verification.kind],
      [true, 'mandate', 'mandate-accepted']
    );
    assert.deepEqual([p.project.onward.away.aside, p.project.onward.away.held], [1, 1]);
    p.close();
    // The owner decides: what he wanted put right is the manager's to take up, as the report says; what he keeps leaves the list.
    x.d.decideEntry('L1', 'keep', 'تمام');
    x.d.decideEntry('L2', 'fix', 'من جديد');
    await collect(x);
    const after = page(x),
      list2 = sameAsList(x, after),
      report2 = cli(x, 'report');
    try {
      assert.deepEqual(kinds(after.home.waits), ['question'], 'Q1 went with the decision on its task');
      const fix = after.home.stops.find((w: any) => w.kind === 'fix');
      assert.ok(report2.includes(`← ${fix.exit.ar}`), 'the exit of an open fix is the one the report prints');
      assert.match(list2, /قررت إصلاحها ولم تأخذها مهمة بعد:\n- L2 \(T1\): «من جديد»/);
      assert.deepEqual(
        after.plan.tasks.map((t: any) => [t.id, t.state]),
        [
          ['T1', 'dropped'],
          ['T2', 'dropped'],
          ['B', 'accepted'],
          ['S1', 'verified_done']
        ]
      );
      assert.deepEqual(
        after.project.reviewList.map((r: any) => [r.id, r.decided.as, r.decided.said, r.by]),
        [
          ['L1', 'keep', 'تمام', null],
          ['L2', 'fix', 'من جديد', null]
        ]
      );
      assert.equal(after.project.onward.away.said, 'من جديد', 'his last recorded words');
    } finally {
      after.close();
    }
  } finally {
    p.close();
  }
});

test('suspended, in shadow, a decider with no quota, a go that cannot be applied, a plan sent back: each said as the report says it', async () => {
  // Suspended: the owner's, at once, with the exits of the report.
  let x = await scene('suspended'),
    p = page(x);
  try {
    const report = cli(x, 'report');
    assert.deepEqual(kinds(p.home.waits), ['mandate']);
    assert.equal(p.home.mandate.state, 'suspended');
    assert.equal(texts(p.home.waits[0]), x.d.mandate()!.why);
    assert.ok(report.includes(`← ${p.home.waits[0].exit.ar}`));
    assert.match(report, /التفويض: معلّق، ولا يُرسل شيء تحته/);
    sameAsList(x, p);
  } finally {
    p.close();
  }
  // Shadow: the owner still approves, and what the decider said is not shown before he has answered.
  x = await scene('shadow');
  p = page(x);
  try {
    const report = cli(x, 'report');
    assert.deepEqual(kinds(p.home.waits), ['plan']);
    assert.deepEqual(p.home.mandate.shadow, { agreed: 0, answered: 0, waiting: 1 });
    assert.match(report, /في التجربة: وافق المقرِّر المالك في 0 من 0؛ بلا جواب بعد: 1/);
    assert.match(report, /مسجَّل، ويُعرض بعد أن يجيب المالك/);
    assert.deepEqual(
      p.project.decisions.map((d: any) => [d.hidden, d.outcome, d.criteria]),
      [[true, null, []]]
    );
    assert.deepEqual(
      p.plan.decision.runs.map((r: any) => [r.result, r.outcome]),
      [['decided', null]]
    );
    assert.doesNotMatch(
      JSON.stringify(p.all()),
      /read the plan and SPEC\.md/,
      'nothing of the hidden decision reaches the page'
    );
    assert.ok(!('deciding' in p.home));
  } finally {
    p.close();
  }
  // No quota: no judgement yet, nobody is late, and it is the manager's to ask again.
  x = await scene('quota');
  p = page(x);
  try {
    const report = cli(x, 'report'),
      want = x.d.mandateNow().waits.request;
    assert.deepEqual([kinds(p.home.waits), kinds(p.home.stops)], [[], ['wanted']]);
    assert.match(texts(p.home.stops[0]), /the decider could not work: quota$/);
    assert.ok(report.includes(`لم يصدر حكم بعد: ${want.last}`));
    assert.ok(report.includes(`← ${p.home.stops[0].exit.ar}`));
    assert.deepEqual([p.home.deciding.state, p.home.deciding.retryAt], ['wanted', want.retryAt]);
    assert.deepEqual(
      p.plan.decision.runs.map((r: any) => [r.result, r.why]),
      [['no_judgement', 'the decider could not work: quota']]
    );
    assert.equal(p.plan.plan.approved, null);
  } finally {
    p.close();
  }
  // A go that cannot be applied: passed, not approved, with the reason and the exit.
  x = await scene('applying');
  p = page(x);
  try {
    const report = cli(x, 'report'),
      want = x.d.mandateNow().waits.request;
    assert.deepEqual([kinds(p.home.waits), kinds(p.home.stops)], [[], ['applying']]);
    assert.ok(texts(p.home.stops[0]).endsWith(want.applying));
    assert.ok(report.includes(`أُجيزت ولم يُعتمد بعد: ${want.applying}`));
    assert.ok(report.includes(`← ${p.home.stops[0].exit.ar}`));
    assert.equal(p.home.deciding.state, 'stuck', 'never said as an approval being recorded');
    assert.equal(p.plan.plan.approved, null);
  } finally {
    p.close();
  }
  // Sent back: the manager's move, with the condition that did not hold in words and what the decider read.
  x = await scene('back');
  p = page(x);
  try {
    const report = cli(x, 'report');
    assert.deepEqual([kinds(p.home.waits), kinds(p.home.stops)], [[], ['decision_back']]);
    assert.deepEqual(p.home.stops[0].body.at(-1), {
      label: { ar: 'لم يتحقق شرط «تخدم المرحلة الحالية»', en: 'Not met, “it serves the current stage”' },
      text: 'T1 serves stage S2, not S1'
    });
    assert.ok(report.includes(`← ${p.home.stops[0].exit.ar}`));
  } finally {
    p.close();
  }
});

test('ended: every stage closed with no act of the owner; nothing waits, and the review list is still his', async () => {
  const x = await scene('ended'),
    p = page(x);
  try {
    const list = sameAsList(x, p);
    assert.deepEqual([p.home.mandate.state, p.home.mandate.why], ['ended', 'every stage of the main plan is closed']);
    assert.deepEqual([kinds(p.home.waits), hard(p.home).length, kinds(p.home.stops)], [['review_list'], 0, []]);
    assert.match(list, /لا شيء ينتظر قرارك[\s\S]*قائمة المراجعة، متى شئت: 1/);
    assert.deepEqual([p.home.stage.allClosed, p.home.ended.state, p.home.relay.needed], [true, 'complete', false]);
    assert.equal(p.project.onward.closed.length, 3);
    assert.deepEqual(
      p.project.onward.decided.map((d: any) => d.stage.id),
      ['S1', 'S2', 'S3']
    );
    assert.deepEqual(
      [p.project.onward.away.plans, p.project.onward.away.stages, p.project.onward.away.aside],
      [3, 3, 1]
    );
  } finally {
    p.close();
  }
});

test('both languages, no code of the engine, and a snapshot of these records that holds no markup', async () => {
  const all: any[] = [];
  for (const name of Object.keys(SCENES)) {
    const p = page(await scene(name));
    all.push(p.all());
    p.close();
  }
  let pairs = 0;
  const walk = (v: any, path: string) => {
    if (Array.isArray(v)) return v.forEach((x, i) => walk(x, `${path}[${i}]`));
    if (!v || typeof v !== 'object') return;
    if (typeof v.ar === 'string' || typeof v.en === 'string') {
      pairs++;
      assert.ok(v.ar && v.en, `${path}: a text of ours in both languages`);
      // A command, an id and a record's own name stay as they are in both; the words around them are English.
      assert.doesNotMatch(v.en, /[\u0600-\u06ff]/, `${path}: English is English: ${v.en}`);
    }
    for (const [k, x] of Object.entries(v)) walk(x, `${path}.${k}`);
  };
  walk(all, 'data');
  assert.ok(pairs > 60, `the texts were found (${pairs})`);
  // The kinds the page names in words are never sent as a code where a sentence stands.
  for (const w of all.flatMap(b =>
    Object.values(b.projects).flatMap((x: any) => [...(x.project.waits ?? []), ...(x.project.stops ?? [])])
  ))
    assert.doesNotMatch(`${w.title.en} ${w.hint?.en ?? ''}`, /\b[a-z]+_[a-z_]+\b/, w.kind);
  const html = snapshotHtml(all[1]);
  assert.equal(html.match(/<script/g)!.length, 2);
  assert.doesNotMatch(html.match(/id="snapshot">(.*?)<\/script>/s)![1], /</);
});
