/**
 * v0.13.14: the main plan. Each plan was held to its own text, and nothing held the plans to the project's order: in the field trial the
 * owner's specification put a first real agent in stage 1 and deferred the merge gate to stage 4, the manager proposed the gate first in a
 * line of a summary, and the first real agent ran a week later, in the seventeenth plan. The main plan is the stages in order, each with what the owner can use
 * after it and the condition that ends it. The owner approves it once; a plan belongs to the current stage or is refused; working out of
 * order is a decision of its own, in the owner's words, good for one plan.
 */
import { neverFails } from './mandate.ts';

/** v0.16.0: `exitChecks` are the machine checks that prove the exit condition; `ownerSees`: the owner looks before it closes, whatever they say. */
export type ExitCheck = { id: string; argv: string[]; timeoutMs?: number };
export type Stage = {
  id: string;
  title: string;
  usable: string;
  exit: string;
  exitChecks?: ExitCheck[];
  ownerSees?: true;
};
/**
 * Failed rounds of a stage's exit checks before it is the owner's question, counted from the first plan that is to end the stage: the first
 * try and two repairs, the number a task has.
 */
export const EXIT_ROUNDS = 3;
/** And how many complete plans of a stage may leave its exit checks failing when none of them says that it is to end the stage. */
export const EXIT_PLANS = 8;
/** Under a mandate the engine closes this stage by itself. Every other stage is the owner's to close. */
export const closesAlone = (s: Stage): boolean => !!s.exitChecks?.length && !s.ownerSees;
export type MainPlan = { title: string; source: string; departures: string; stages: Stage[] };
export type StageState = Stage & {
  closed?: { via: string; said?: string; evidence: string; at: string; run?: string; commit?: string };
};
export type Allowance = {
  stage: string;
  ahead: string[];
  via: string;
  said?: string;
  at: string;
  usedBy: string | null;
};
export type MainPlanRecord = Omit<MainPlan, 'stages'> & {
  hash: string;
  stages: StageState[];
  allowance: Allowance | null;
};

const NONE = /^(none|nothing|لا شيء|لا شي)(?!\p{L})/iu;
const said = (v: unknown, name: string, max: number): string => {
  if (typeof v !== 'string' || !v.trim() || v.length > max)
    throw new Error(`invalid main plan: ${name} is text of at most ${max} characters`);
  return v.trim();
};

export function normalizeMainPlan(input: any): MainPlan {
  if (!input || typeof input !== 'object' || Array.isArray(input))
    throw new Error(
      'invalid main plan: {"title","source","departures","stages":[{"id","title","usable","exit","exitChecks"?,"ownerSees"?}]}'
    );
  const extra = Object.keys(input).filter(k => !['title', 'source', 'departures', 'stages'].includes(k));
  if (extra.length) throw new Error(`invalid main plan: unknown ${extra.join(', ')}`);
  if (!Array.isArray(input.stages) || !input.stages.length || input.stages.length > 30)
    throw new Error('invalid main plan: stages is a list of 1 to 30 stages, in the order they are built');
  const ids = new Set<string>();
  const stages = input.stages.map((s: any) => {
    const id = said(s?.id, 'a stage id', 40);
    if (ids.has(id)) throw new Error(`invalid main plan: stage ${id} is named twice`);
    ids.add(id);
    const more = Object.keys(s).filter(k => !['id', 'title', 'usable', 'exit', 'exitChecks', 'ownerSees'].includes(k));
    if (more.length) throw new Error(`invalid main plan: unknown ${more.join(', ')} in stage ${id}`);
    return {
      id,
      title: said(s.title, `the title of stage ${id}`, 300),
      usable: said(s.usable, `usable of stage ${id} (what the owner can use after it; "none" is an answer)`, 600),
      exit: said(s.exit, `exit of stage ${id} (the condition that ends it)`, 1000),
      ...exitFields(s, id)
    };
  });
  return {
    title: said(input.title, 'title', 300),
    source: said(input.source, 'source (the document or the words of the owner it is taken from)', 600),
    departures: said(
      input.departures,
      'departures (where these stages differ from the source in order or content; "none" is an answer)',
      2000
    ),
    stages
  };
}

/** v0.16.0: read as a task's checks are, with the same limits. A stage without the two fields keeps its text and its hash. */
function exitFields(s: any, id: string): Pick<Stage, 'exitChecks' | 'ownerSees'> {
  if (s.ownerSees !== undefined && s.ownerSees !== true)
    throw new Error(`invalid main plan: ownerSees of stage ${id} is true, or left out`);
  const list = s.exitChecks,
    bad = (why: string) => new Error(`invalid main plan: exitChecks of stage ${id}: ${why}`);
  if (list !== undefined) {
    if (!Array.isArray(list) || !list.length || list.length > 20)
      throw bad('a list of 1 to 20 checks, each {"id","argv","timeoutMs"?}');
    for (const c of list) {
      if (!c || typeof c !== 'object' || Object.keys(c).some(k => !['id', 'argv', 'timeoutMs'].includes(k)))
        throw bad('each is {"id","argv","timeoutMs"?} and nothing else');
      if (typeof c.id !== 'string' || !c.id.trim() || c.id.length > 200)
        throw bad('an id is text of at most 200 characters');
      if (
        !Array.isArray(c.argv) ||
        !c.argv[0] ||
        c.argv.some((a: any) => typeof a !== 'string' || a.includes('\0')) ||
        (c.timeoutMs !== undefined && (!Number.isInteger(c.timeoutMs) || c.timeoutMs < 1 || c.timeoutMs > 600000))
      )
        throw bad(`${c.id}: argv is the program and its arguments, and timeoutMs is 1 to 600000`);
      if (neverFails(c.argv, ''))
        // a package script is read before the stage closes
        throw bad(
          `${c.id} can never fail (${JSON.stringify(c.argv)}), so it proves nothing and the stage would close whatever is there`
        );
    }
    if (new Set(list.map((c: any) => c.id)).size !== list.length) throw bad('an id is used twice');
  }
  return { ...(list ? { exitChecks: list } : {}), ...(s.ownerSees ? { ownerSees: true } : {}) };
}

/** The first stage that is not closed; null when all are. */
export const currentStage = (m: MainPlanRecord): StageState | null => m.stages.find(s => !s.closed) ?? null;

/** What the owner has to see before approving the stages. */
export function describeMainPlan(m: MainPlan, hash: string): string {
  const first = m.stages.findIndex(s => !NONE.test(s.usable)),
    warn: string[] = [];
  if (!NONE.test(m.departures))
    warn.push(
      `DECISION for the owner: these stages differ from the source: ${m.departures}. Ask this as its own question`
    );
  if (first < 0) warn.push('DECISION for the owner: no stage ends with something the owner can use');
  else if (first > 0)
    warn.push(
      `DECISION for the owner: nothing can be used until stage ${m.stages[first].id} is closed (${first} stage${first === 1 ? '' : 's'} before it). Ask this as its own question, or put something usable first`
    );
  // v0.16.0: said only where a stage has one of the two fields, so an older main plan reads as it did.
  const alone = m.stages.filter(closesAlone).map(s => s.id),
    his = m.stages.filter(s => !closesAlone(s)).map(s => s.id);
  if (alone.length)
    warn.push(
      `DECISION for the owner: under a mandate of yours stage${alone.length > 1 ? 's' : ''} ${alone.join(', ')} close${alone.length > 1 ? '' : 's'} WITHOUT you, when the plan is complete, nothing of it waits for you, and the exit checks above pass on the delivered branch. You close: ${his.join(', ') || 'none'}. Exit checks that still fail after ${EXIT_ROUNDS} plans that were to end the stage, or after ${EXIT_PLANS} plans in all, become your question. Without a mandate you close every stage. Ask this as its own question`
    );
  return [
    `Main plan: ${m.title}`,
    `Hash: ${hash}`,
    `Taken from: ${m.source}`,
    `Differs from it: ${m.departures}`,
    ...m.stages.flatMap(s => [
      `- Stage ${s.id}: ${s.title}`,
      `    usable after it: ${s.usable}`,
      `    ends when: ${s.exit}`,
      ...(s.exitChecks || s.ownerSees
        ? [
            `    closed by: ${closesAlone(s) ? 'the director under a mandate, without the owner, when these pass' : `the owner, who looks at it first${s.exitChecks ? '; these run before that' : ''}`}`,
            ...(s.exitChecks ?? []).map(
              c => `      runs [${c.id}]: ${JSON.stringify(c.argv)}${c.timeoutMs ? ` (timeout ${c.timeoutMs}ms)` : ''}`
            )
          ]
        : [])
    ]),
    ...warn.map(w => `WARNING: ${w}`)
  ].join('\n');
}

/**
 * Why a plan may not be taken now, or null. `stage` is the plan's own; a plan belongs to the current stage, and a stage ahead or one already
 * closed needs the owner's decision for this one plan.
 */
export function stageProblem(m: MainPlanRecord | null, stage: { id: string } | undefined, hash: string): string | null {
  if (!m)
    return stage ? 'the plan names a stage, and no main plan is approved: ./director main-plan --file first' : null;
  const cur = currentStage(m),
    where = cur ? `the main plan is at stage ${cur.id} (${cur.title})` : 'every stage of the main plan is closed';
  if (!stage)
    return `${where}, and this plan names no stage. Add "stage": {"id":"${cur?.id ?? m.stages[0].id}","closes":"which part of the stage's exit condition this plan meets"}`;
  const target = m.stages.find(s => s.id === stage.id);
  if (!target)
    return `the main plan has no stage ${stage.id}; its stages are ${m.stages.map(s => s.id).join(', ')}. New work outside them is a new version of the main plan, which the owner approves`;
  if (cur && cur.id === target.id) return null;
  const a = m.allowance;
  if (a && a.stage === target.id && (a.usedBy === null || a.usedBy === hash)) return null;
  return `${where}, and this plan is for stage ${target.id} (${target.title})${target.closed ? ', which is closed' : ''}. A plan does not leave the main plan's order. Either plan stage ${cur?.id ?? '(none is open)'}${cur ? '' : ' in a new version of the main plan'}, or ask the owner this as its own question${cur ? `, saying that it delays "${cur.usable}"` : ''}, and record a yes with ./director main-plan --allow ${target.id} --owner-said "<their words>" (good for one plan)`;
}

/** Where the project is, for the head of a plan's summary: the stage, what is usable now, and what this plan does to the order. */
export function describeStage(
  m: MainPlanRecord | null,
  stage: { id: string; closes: string; ends?: true } | undefined,
  plans: number
): string {
  if (!m)
    return "NOTE: no main plan is recorded: nothing keeps this plan in the project's larger order. When the source has stages, or the goal takes more than one plan, record them first: ./director main-plan --file";
  const at = m.stages.findIndex(s => s.id === stage?.id),
    s = m.stages[at],
    cur = currentStage(m),
    open = [...m.stages].reverse().find(x => x.closed && !NONE.test(x.usable)),
    lines = [
      `Main plan: stage ${s?.id ?? '?'} (${at + 1} of ${m.stages.length}): ${s?.title ?? 'none named'}`,
      `  usable today: ${open?.usable ?? 'nothing yet'} | usable after this stage: ${s?.usable ?? '?'}`,
      `  the stage ends when: ${s?.exit ?? '?'}`,
      ...(s?.exitChecks ? [`  its exit checks: ${s.exitChecks.map(c => c.id).join(', ')}`] : []),
      `  this plan's part of that: ${stage?.closes ?? '?'}${stage?.ends ? '; it is to end the stage' : ''}`
    ];
  if (plans > 0)
    lines.push(
      `  plans already approved for this stage: ${plans}. Say what the stage still lacks, and why they did not end it`
    );
  if (cur && s && cur.id !== s.id)
    lines.push(
      `  OUT OF ORDER by the owner's decision${m.allowance?.said ? ` («${m.allowance.said}»)` : ''}: stage ${cur.id} waits, and with it: ${cur.usable}`
    );
  return lines.join('\n');
}
