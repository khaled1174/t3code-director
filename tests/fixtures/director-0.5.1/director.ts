import { DatabaseSync } from 'node:sqlite';
import { mkdirSync, realpathSync, chmodSync } from 'node:fs';
import { dirname, relative, isAbsolute } from 'node:path';
import { createHash, randomUUID } from 'node:crypto';
import { fingerprint, executeCheck, groupAlive, gitState } from './evidence.ts';

export type Session = { threadId: string; projectId: string; workspace: string;
  role: 'executor' | 'reviewer'; model?: string; active?: boolean };
export type Binding = { environmentId: string; projectId: string; root: string;
  manager: { threadId: string; projectId: string; workspace: string }; sessions: Session[]; workspaceRoots?:string[] };
export type Check = { id: string; argv: string[]; timeoutMs?: number };
export type TaskSpec = { id: string; goal: string; dependsOn?: string[]; checks: Check[]; criteria: string[]; allowProtected?: string[]; files?: string[] };
/** What the manager found the project needs before work starts, each need tied to what it saw. Part of what the owner approves. */
export type Readiness = { summary: string; items: { need: string; saw: string; task?: string; binds?: string }[] };
export type Plan = { title: string; tasks: TaskSpec[]; maxRuns?: number; maxRepairs?: number; allowedModels?: string[]; sourceIncludes?:string[];
  protectedPaths?: string[]; protectedMode?: 'observe'|'enforce'; reviewNotes?: string; readiness?: Readiness };
/** Who does the work under the coordinator: the owner's words for it, and optionally the exact target to hand to the delegation tool. */
export type TeamSpec = { text: string; target?: Record<string, unknown> };
/**
 * Who works on the project. The owner's decision, kept outside the plan so it can change at any time without a new approval:
 * the plan says what is built and how it is checked; the team says who builds it.
 */
export type Team = { coordinator?: string; reviewer?: string; subagents?: TeamSpec; tasks: Record<string, { subagents?: TeamSpec; session?: string }> };
export type TeamChange = { task?: string; coordinator?: string|null; reviewer?: string|null; subagents?: TeamSpec|null; session?: string|null };
export type SessionSnapshot = { threadId: string; projectId: string; environmentId: string;
  workspace: string; status: string; model?: string; archived?: boolean; hasLiveChildren: boolean | null;
  /** How many runs the thread has had and which was the last: the anchor that later proves whether a send arrived. */
  runCount?: number; latestRunId?: string|null };
export type Before = { runCount?: number; latestRunId?: string|null };
/** delivered: the marker is in the thread. absent: T3 proves it is not. unknown: T3 cannot say (history longer than what was read). */
export type Absence = 'delivered'|'absent'|'unknown';
export type Observation = { runId: string; status: 'running'|'completed'|'failed'|'interrupted'|'waiting'|'unknown';
  hasLiveChildren: boolean|null; result?: any; reason?: string; retryAt?: string; platformStatus?: string;
  /** For a waiting run: who is waiting, in words the owner can act on (for example a sub-agent session). */
  detail?: string[];
  /** The run that carried the result, when it is a later run of the same thread that the platform started by itself. */
  resultRunId?: string;
  /** The run wrote something shaped like its report, but it is not valid JSON. The manager can ask again; nobody is being waited for. */
  unreadableReport?: boolean;
  /** What the platform said when this was observed. Kept with owner alerts so the next diagnosis needs no capture. */
  seen?: Record<string, unknown> };
export interface Adapter {
  inspect(threadId: string): Promise<SessionSnapshot>;
  send(threadId: string, prompt: string, marker: string): Promise<{ runId: string; threadId: string }>;
  observe(threadId: string, runId: string): Promise<Observation>;
  reconcile(threadId: string, marker: string): Promise<{runId: string; threadId: string}|null>;
  /** Proof that a send never arrived. Not finding the marker is not that proof; an adapter without this method can never give it. */
  absence?(threadId: string, marker: string, before?: Before): Promise<Absence>;
}
/** Thrown by a transport only when it can prove nothing left this host (binary could not start, local pre-check failed). */
export class NotSent extends Error { readonly notSent = true; }
export type Resolution = 'not-delivered' | 'stopped' | 'finished';
const IDLE = ['idle','completed','failed','error','errored','interrupted','cancelled','rolled_back'];
const UNSETTLED = ['prepared','unknown','running'];
// Progress events a sequencing engine does not need a manager turn for; exceptions and plan completion always notify.
const ROUTINE = ['reported_done','verified_done','needs_fix','evidence_ready'];
/** A task the plan no longer waits on and whose dependents may start: verified by checks and review, or accepted by the owner with the reviewer's finding kept on record. */
export const SETTLED = ['verified_done','accepted'];
/** Nothing more will run for these tasks under this plan. */
export const CLOSED = [...SETTLED,'abandoned'];
/**
 * Who is told what. 'decisions' is the manager-led mode: the manager is woken at every point where it decides
 * (evidence ready, checks failed, review verdict, exceptions, completion) but not for a bare "reported" with no evidence yet.
 * 'none' is a manager that is awake and waiting in its own turn: events are recorded as seen, and no message is sent to wake it.
 */
export type Notify = 'all' | 'exceptions' | 'decisions' | 'none';
// The reviewer's working method travels with every review request, whatever skills its session has.
// Adapted to this engine's contract from amElnagdy/review-skills (MIT): refute before failing, classify by consequence.
// Rule 2 (what to look for, in order) follows the review checklist of the workflow pack the owner supplied on 2026-12-03.
const REVIEW_PROTOCOL = [
  'Review protocol:',
  '1. Judge the files at sourceHash and what the checks actually do, not the executor\'s account of them. Read or run; never assume.',
  '2. Look for, in this order: wrong behavior at the edges (empty, null, many, time zones, concurrency); a change that breaks a caller; a security, authorization or data-loss exposure; a test that would still pass without the change. Review the change and the callers of what it changed, not the whole project.',
  '3. Refute before you fail. For each problem you see, try to knock it down first: read the code path, look for the guard or test that already covers it, run the check. Keep only what survives, and say what you tried in "challenge".',
  '4. Classify by consequence, not appearance. blocking: a defect in the changed code; a security, authorization, data-integrity or data-loss exposure; a violated acceptance criterion or stated contract; a migration or schema hazard; a failing or newly flaky check. non_blocking: naming, structure, docs, test style, micro-performance, preference. If it is still ambiguous after reading the code, hold it as blocking.',
  '5. If executorResponse answers an earlier finding, that finding is now a claim with a counter-argument: say which side the code supports and why.',
  '6. Stay inside the task. A real problem that predates this task or lies outside its goal is non_blocking here; say that it is pre-existing.',
  '7. Verdict. fail only with at least one blocking finding that carries evidence (file:line or command output). pass when every criterion is true and no blocking finding survived; still list non_blocking findings, they are recorded for the owner and do not block. inconclusive when you could not verify.',
].join('\n');
/** How a coordinator works when the owner has chosen a team. The mechanism (T3 sub-agent threads, or a delegation skill's lanes) is whatever `team` names. */
const COORDINATE_PROTOCOL = [
  'How to coordinate:',
  '1. Split the task into pieces a sub-agent can do alone. Give each a self-contained brief: the goal, the files, the criteria it serves, protectedPaths and what may change there, "do not commit", and "do not stop to ask: take the reversible assumption and report it". A sub-agent has not seen this message.',
  '2. Run the sub-agents as `team` says. `team.how` is the owner\'s choice in words. When `team.target` is present, pass it unchanged as the target of your delegation tool (with T3\'s delegate_task: the provider instance, model and options such as effort), in the shared workspace, not a separate worktree. With T3\'s delegate_task keep the default async mode, and right after each call write one line by itself: `DELEGATED-THREAD: <childThreadId>`, with the id the tool returned. Then do what the tool says: end your turn without polling; T3 wakes you in this thread when the sub-agent finishes. Write the result JSON once, only in the turn in which every sub-agent has finished and you have read the change and run the checks; a turn that ends while a sub-agent is still working ends without it.',
  '3. If a sub-agent still needs the owner (a question, or an approval you cannot give), do not answer for the owner and do not wait in silence: ask the owner yourself in this thread with your question tool, naming that sub-agent\'s session and what it asks.',
  '4. Read what each returned: its report and the actual change, not the report alone. Send unfinished or wrong work back to a sub-agent. Joining the pieces is yours; the task\'s work is theirs.',
  '5. Run the specified checks yourself. Do not commit, even where a delegation method ends with a commit: the owner has not authorized Git changes.',
  '6. In your summary name each sub-agent (agent, model, effort), the part it did, and what you checked yourself.',
].join('\n');
const REPAIR_PROTOCOL = [
  'Repair protocol:',
  '1. Each finding is a claim to check against the code before you change anything.',
  '2. Where it is right, reproduce it first where you can (a probe or test that fails before the fix and passes after), then fix the cause, not the symptom.',
  '3. Where it is wrong, change nothing for it and answer it in "responses" with the evidence: the code path, the guard that already handles it, or the test that pins the behavior.',
].join('\n');
const clip = (v: any, n: number) => String(v ?? '').slice(0, n);
/** An executor's answers to findings, bounded and reduced to known fields before a reviewer reads them. */
function executorResponses(r: any) {
  return Array.isArray(r?.responses) && r.responses.length ? r.responses.filter((x: any) => x && typeof x === 'object').slice(0, 20)
    .map((x: any) => ({ finding: clip(x.finding, 300), verdict: ['fixed', 'rejected'].includes(x.verdict) ? x.verdict : 'unspecified', evidence: clip(x.evidence, 600) })) : null;
}
/** A reviewer's structured findings, normalized. Anything not explicitly blocking is non_blocking. */
function reviewFindings(r: any) {
  return (Array.isArray(r?.findings) ? r.findings : []).filter((x: any) => x && typeof x === 'object').slice(0, 50)
    .map((x: any) => ({ severity: x.severity === 'blocking' ? 'blocking' : 'non_blocking', criterion: x.criterion == null ? null : clip(x.criterion, 200), claim: clip(x.claim, 500).trim(), evidence: clip(x.evidence, 800).trim(), challenge: clip(x.challenge, 500).trim() }))
    .filter((x: any) => x.claim);
}
export function digest(value: unknown): string {
  const stable = (x: any): any => Array.isArray(x) ? x.map(stable) :
    x && typeof x === 'object' ? Object.fromEntries(Object.keys(x).sort().map(k => [k, stable(x[k])])) : x;
  return createHash('sha256').update(JSON.stringify(stable(value))).digest('hex');
}
export function retryTime(value:unknown):string|null{return typeof value==='string'&&/^\d{4}-\d\d-\d\dT.*(?:Z|[+-]\d\d:\d\d)$/.test(value)&&Number.isFinite(Date.parse(value))?new Date(value).toISOString():null;}
function text(x: unknown, name: string): asserts x is string {
  if (typeof x !== 'string' || !x.trim() || x.length > 10000) throw new Error(`invalid ${name}`);
}
export function inside(root: string, path: string): boolean {
  const r = relative(root, path); return r === '' || (!r.startsWith('..') && !isAbsolute(r));
}
/** Minimal glob: a bare path covers its subtree, `*` stays inside one segment, `**` crosses segments. */
export function matcher(patterns: string[] = []): (path: string) => boolean {
  const rx = patterns.map(p => new RegExp('^' + p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')
    .replace(/\*\*\//g, '\u0001').replace(/\*\*/g, '\u0002').replace(/\*/g, '[^/]*')
    .replace(/\u0001/g, '(?:.*/)?').replace(/\u0002/g, '.*') + '(?:/.*)?$'));
  return path => rx.some(r => r.test(path));
}
const signature = (f: any) => `${f.sha256}:${f.executable ?? ''}:${f.linkTarget ?? ''}`;
const signatures = (m: any) => new Map<string, string>(m.files.map((f: any) => [f.path, signature(f)]));
function changedPaths(before: Map<string, string>, after: Map<string, string>): string[] {
  return [...new Set([...before.keys(), ...after.keys()])].filter(p => before.get(p) !== after.get(p)).sort();
}
/** The most runs a plan can use when every task takes every allowed repair: one execution and one review per round. */
export const worstCaseRuns = (tasks: number, maxRepairs: number) => Math.min(1000, tasks * (maxRepairs + 1) * 2);
/** "No sub-agents" is said by clearing the choice. Any text here makes every send tell the coordinator to delegate. */
const MEANS_NONE = /^\s*(none|no|nobody|n\/a|without|zero|0|بدون|بلا|لا\s*يوجد|لا\s*أحد|لا\s*احد|ولا\s*أحد)(?=$|[\s:;,.،؛\-—(])/i;
/** What the owner is about to approve: every command that will run with their privileges, and what will not be checked. */
export function describePlan(spec: any, hash: string): string {
  const lines = [`Plan: ${spec.title}`, `Hash: ${hash}`,
    `Limits: maxRuns=${spec.maxRuns} maxRepairs=${spec.maxRepairs}; models: ${(spec.allowedModels ?? []).join(', ') || 'any registered'}`,
    `Protected paths (${spec.protectedMode ?? 'enforce'}): ${(spec.protectedPaths ?? []).join(', ') || 'none'}`,
    ...(spec.protectedPaths?.length ? [(spec.protectedMode ?? 'enforce') === 'observe'
      ? '  observe: a change under these paths outside a task\'s allowance is recorded and marked on the task; the work continues and nothing stops'
      : '  enforce: a change under these paths outside a task\'s allowance stops the task for the owner (protected_changed; exit: accept or abandon)'] : [])];
  const warnings: string[] = [];
  if (spec.readiness) { lines.push(`Readiness: ${spec.readiness.summary}`);
    for (const r of spec.readiness.items) lines.push(`  need: ${r.need} | saw: ${r.saw} | becomes: ${r.task ?? 'no setup task'}${r.binds ? ` | binds: ${r.binds}` : ''}`); }
  else warnings.push('no readiness assessment in the plan: the owner approves the plan without knowing what the project was found to need');
  const worst = worstCaseRuns(spec.tasks.length, spec.maxRepairs);
  if (spec.maxRuns < worst) warnings.push(`maxRuns=${spec.maxRuns} is below the worst case ${worst} (${spec.tasks.length} tasks x ${spec.maxRepairs + 1} rounds x 2 runs): the plan can stop on the owner for the run limit before any task reaches its repair limit. This is a limit the owner decides: show it to them as a decision, or leave maxRuns out`);
  for (const t of spec.tasks) {
    const unchecked = t.criteria.filter((c: string) => !t.checks.some((k: Check) => k.id === c));
    lines.push(`- ${t.id}${t.dependsOn?.length ? ` (after ${t.dependsOn.join(', ')})` : ''}: ${t.goal}`);
    for (const c of t.checks) lines.push(`    runs [${c.id}]: ${JSON.stringify(c.argv)}${c.timeoutMs ? ` (timeout ${c.timeoutMs}ms)` : ''}`);
    if (!t.checks.length) { lines.push('    runs: nothing'); warnings.push(`${t.id} is reviewer-only: no machine check will run`); }
    else if (unchecked.length) warnings.push(`${t.id} has criteria without a machine check: ${unchecked.join('; ')}`);
    if (t.allowProtected?.length) lines.push(`    may change protected: ${t.allowProtected.join(', ')}`);
    if (t.files?.length) lines.push(`    files: ${t.files.join(', ')}`);
  }
  if (spec.tasks.some((t: any) => t.checks.length) && !spec.protectedPaths?.length)
    warnings.push('checks are declared but no protectedPaths: an executor could edit the files its own checks run');
  return [...lines, ...warnings.map(w => `WARNING: ${w}`)].join('\n');
}
export class Director {
  db: DatabaseSync;
  file: string;
  /** How long an unresolved delivery, an unstaffed task or an unconfirmed notification may wait before the owner is told. */
  stallMs = 60000;
  /** In manager lead: how long nothing may move, with nothing in flight, before the manager is reminded once. */
  get idleMs() { return this.stallMs * 10; }
  now: () => number = () => Date.now();
  constructor(file: string, options:{readOnly?:boolean}={}) {
    this.file = file;
    if(!options.readOnly&&file!==':memory:')mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
    this.db = new DatabaseSync(file,{readOnly:options.readOnly??false});
    if(options.readOnly)return;
    this.db.exec(`PRAGMA journal_mode=WAL; PRAGMA busy_timeout=2000;
      CREATE TABLE IF NOT EXISTS records(kind TEXT NOT NULL,id TEXT NOT NULL,value TEXT NOT NULL,PRIMARY KEY(kind,id));
      CREATE TABLE IF NOT EXISTS lease(id INTEGER PRIMARY KEY CHECK(id=1),pid INTEGER NOT NULL,token TEXT NOT NULL);`);
    if(file!==':memory:')chmodSync(file, 0o600);
  }
  close() { this.db.close(); }
  get(kind: string, id = 'main'): any { const r = this.db.prepare('SELECT value FROM records WHERE kind=? AND id=?').get(kind,id); return r ? JSON.parse(String(r.value)) : null; }
  all(kind: string): any[] { return this.db.prepare('SELECT value FROM records WHERE kind=? ORDER BY rowid').all(kind).map(r=>JSON.parse(String(r.value))); }
  put(kind: string, id: string, value: any) { this.db.prepare('INSERT INTO records(kind,id,value) VALUES(?,?,?) ON CONFLICT(kind,id) DO UPDATE SET value=excluded.value').run(kind,id,JSON.stringify(value)); }
  tx<T>(fn: ()=>T): T { this.db.exec('BEGIN IMMEDIATE'); try { const r = fn(); this.db.exec('COMMIT'); return r; } catch(e) { this.db.exec('ROLLBACK'); throw e; } }
  event(type: string, data: any) { const id = randomUUID(); this.put('event',id,{ id,type,time:new Date().toISOString(),...data }); }
  binding(): Binding { const b = this.get('binding'); if (!b) throw new Error('not bound'); return b; }
  bind(input: Binding) {
    this.tx(()=>{
      if (this.get('binding')) throw new Error('already bound; create a separate instance');
      text(input.environmentId,'environment'); text(input.projectId,'project'); text(input.manager?.threadId,'manager');
      if (!input.manager.projectId || input.manager.projectId === input.projectId) throw new Error('manager must have a separate project');
      const b = {...input, root:realpathSync(input.root), manager:{...input.manager,workspace:realpathSync(input.manager.workspace)},sessions:[]};
      this.put('binding','main',b); this.put('control','main',{paused:true,approved:null});
      for (const s of input.sessions ?? []) this.saveSession(s);
      this.event('bound',{projectId:b.projectId});
    });
  }
  saveSession(s: Session) {
    const b = this.binding(); text(s.threadId,'session');
    if (s.projectId !== b.projectId) throw new Error('session belongs to another project');
    if (!['executor','reviewer'].includes(s.role)) throw new Error('invalid session role');
    if (s.threadId === b.manager.threadId) throw new Error('manager cannot be a worker');
    const workspace = realpathSync(s.workspace);
    if (!inside(b.root,workspace)&&!(b.workspaceRoots??[]).includes(workspace)) throw new Error('workspace outside project root; authorize its live project worktree explicitly');
    const old = this.get('session',s.threadId);
    if (old && (old.role !== s.role || old.workspace !== workspace)) throw new Error('session identity changed');
    this.put('session',s.threadId,{...s,workspace,active:true});
  }
  registerSession(s: Session,options:{authorizeWorkspace?:boolean}={}) { this.tx(()=>{if(options.authorizeWorkspace){const b=this.binding(),root=realpathSync(s.workspace);this.put('binding','main',{...b,workspaceRoots:[...new Set([...(b.workspaceRoots??[]),root])]})}this.saveSession(s);this.event('session_registered',{threadId:s.threadId});}); }
  authorizeWorkspace(path:string){this.tx(()=>{const b=this.binding(),root=realpathSync(path);this.put('binding','main',{...b,workspaceRoots:[...new Set([...(b.workspaceRoots??[]),root])]});this.event('workspace_authorized',{root});});}
  team():Team{const t=this.get('team','main');return {...(t??{}),tasks:{...(t?.tasks??{})}};}
  /** What applies to one task: its own choice where the owner made one, otherwise the plan's. */
  teamFor(taskId:string):{subagents?:TeamSpec;session?:string}{const t=this.team(),own=t.tasks[taskId]??{};return {...(own.subagents??t.subagents?{subagents:own.subagents??t.subagents}:{}),...(own.session?{session:own.session}:{})};}
  /**
   * The owner said who works. Recorded with their words; no plan approval is involved, and a run already in flight is not touched:
   * the change applies from the next send. `null` clears a choice.
   */
  setTeam(change:TeamChange,ownerSaid:string):Team{
    if(typeof ownerSaid!=='string'||!ownerSaid.trim())throw new Error('who works is the owner\'s decision: pass the owner\'s words');
    const spec=(v:TeamSpec|null|undefined)=>{if(v==null)return;text(v.text,'sub-agents');if(MEANS_NONE.test(v.text))throw new Error('to work without sub-agents, clear the choice: team --no-subagents --owner-said "...". Any sub-agents text, even "none", makes every send tell the coordinator to delegate');if(v.text.length>2000)throw new Error('sub-agents text is too long (2000 characters at most)');
      if(v.target!==undefined&&(typeof v.target!=='object'||v.target===null||Array.isArray(v.target)||JSON.stringify(v.target).length>2000))throw new Error('target must be a small JSON object (what the delegation tool takes)');};
    const label=(v:string|null|undefined,name:string)=>{if(v==null)return;text(v,name);if(v.length>500)throw new Error(`${name} is too long`);};
    const fields=(['coordinator','reviewer','subagents','session'] as const).filter(k=>change[k]!==undefined);
    if(!fields.length)throw new Error('nothing to change');
    spec(change.subagents);label(change.coordinator,'coordinator');label(change.reviewer,'reviewer');
    return this.tx(()=>{
      const t=this.team();
      if(change.task!==undefined){
        if(change.coordinator!==undefined||change.reviewer!==undefined)throw new Error('the coordinator and the reviewer are chosen for the plan, not per task; give a task its own session instead');
        if(!this.currentTasks().some(x=>x.id===change.task))throw new Error(`unknown task ${change.task}`);
        if(change.session!=null){const s=this.get('session',change.session);if(!s?.active||s.role!=='executor')throw new Error(`${change.session} is not an active executor session of this project; register it first`);}
        const own={...(t.tasks[change.task]??{})} as any;
        for(const k of ['subagents','session'] as const)if(change[k]!==undefined){if(change[k]===null)delete own[k];else own[k]=change[k];}
        if(Object.keys(own).length)t.tasks[change.task]=own;else delete t.tasks[change.task];
      }else{
        if(change.session!==undefined)throw new Error('a session is chosen per task: pass the task');
        for(const k of ['coordinator','reviewer','subagents'] as const)if(change[k]!==undefined){if(change[k]===null)delete (t as any)[k];else (t as any)[k]=change[k];}
      }
      this.put('team','main',t);this.event('team_changed',{scope:change.task??'plan',fields,change:Object.fromEntries(fields.map(k=>[k,change[k]])),ownerSaid:ownerSaid.trim().slice(0,500)});
      return this.team();});
  }
  retireSession(threadId: string) { this.tx(()=>{const s=this.get('session',threadId);if(!s)throw new Error('unknown session');this.put('session',threadId,{...s,active:false});this.event('session_retired',{threadId});}); }
  setManager(threadId:string){this.tx(()=>{text(threadId,'manager');if(this.get('session',threadId))throw new Error('worker cannot become manager');const b=this.binding();this.put('binding','main',{...b,manager:{...b.manager,threadId}});this.event('manager_changed',{threadId});});}
  setPlan(input: Plan): string {
    this.binding();
    text(input.title,'plan title');
    for(const [name,values] of Object.entries({models:input.allowedModels,sourceIncludes:input.sourceIncludes,protectedPaths:input.protectedPaths}))if(values!==undefined&&(!Array.isArray(values)||new Set(values).size!==values.length||values.some(v=>typeof v!=='string'||!v.trim())))throw new Error(`invalid ${name}`);
    const safePattern=(v:any)=>typeof v==='string'&&!!v.trim()&&!isAbsolute(v)&&!v.split(/[\\/]/).includes('..');
    if((input.protectedPaths??[]).some(p=>!safePattern(p)))throw new Error('invalid protectedPaths');
    if(input.protectedMode!==undefined&&!['observe','enforce'].includes(input.protectedMode))throw new Error('invalid protectedMode');
    if(input.reviewNotes!==undefined)text(input.reviewNotes,'reviewNotes');
    if(!Array.isArray(input.tasks)||!input.tasks.length||input.tasks.length>100)throw new Error('invalid tasks');
    const ids=new Set<string>();
    for(const t of input.tasks){text(t.id,'task id');text(t.goal,'goal');if(ids.has(t.id))throw new Error('duplicate task');ids.add(t.id);
      if(t.dependsOn!==undefined&&(!Array.isArray(t.dependsOn)||new Set(t.dependsOn).size!==t.dependsOn.length||t.dependsOn.some(d=>typeof d!=='string')))throw new Error('invalid dependencies');
      if(t.allowProtected!==undefined&&(!Array.isArray(t.allowProtected)||t.allowProtected.some(p=>!safePattern(p))))throw new Error('invalid allowProtected');
      if(t.files!==undefined&&(!Array.isArray(t.files)||t.files.length>200||new Set(t.files).size!==t.files.length||t.files.some(p=>!safePattern(p)||p.length>500)))throw new Error(`invalid files in ${t.id}: a list of paths inside the project, relative, without ..`);
      if(!Array.isArray(t.criteria)||!t.criteria.length||new Set(t.criteria).size!==t.criteria.length)throw new Error('invalid criteria');
      t.criteria.forEach(c=>text(c,'criterion'));
      if(!Array.isArray(t.checks)||t.checks.some(c=>!t.criteria.includes(c.id)||!Array.isArray(c.argv)||!c.argv.length||c.argv.some(a=>typeof a!=='string'||a.includes('\0'))||!c.argv[0]||(c.timeoutMs!==undefined&&(!Number.isInteger(c.timeoutMs)||c.timeoutMs<1||c.timeoutMs>600000))))throw new Error('invalid checks');
    }
    if(input.readiness!==undefined){const r:any=input.readiness;
      if(!r||typeof r!=='object'||Array.isArray(r)||typeof r.summary!=='string'||!r.summary.trim()||r.summary.length>2000||!Array.isArray(r.items)||r.items.length>40)throw new Error('invalid readiness: {summary, items:[{need, saw, task?, binds?}]}; "nothing needed" with no items is a valid assessment');
      for(const i of r.items){if(!i||typeof i!=='object'||typeof i.need!=='string'||!i.need.trim()||typeof i.saw!=='string'||!i.saw.trim()||i.need.length>1000||i.saw.length>1000)throw new Error('invalid readiness item: each need names what it is (need) and what you saw that makes it one (saw)');
        if(i.task!==undefined&&!ids.has(i.task))throw new Error(`readiness names a setup task that is not in the plan: ${i.task}`);
        if(i.binds!==undefined&&(typeof i.binds!=='string'||!i.binds.trim()||i.binds.length>300))throw new Error('invalid readiness item: binds says which sessions a protection binds');}}
    const colors=new Map<string,number>(),byId=new Map(input.tasks.map(t=>[t.id,t]));
    const visit=(id:string)=>{if(colors.get(id)===1)throw new Error('cyclic dependency');if(colors.get(id)===2)return;const t=byId.get(id);if(!t)throw new Error('unknown dependency');colors.set(id,1);for(const dep of t.dependsOn??[])visit(dep);colors.set(id,2)};
    input.tasks.forEach(t=>visit(t.id));
    const maxRepairs=input.maxRepairs??2,spec={...input,maxRuns:input.maxRuns??(Number.isInteger(maxRepairs)&&maxRepairs>=0&&maxRepairs<=10?worstCaseRuns(input.tasks.length,maxRepairs):10),maxRepairs};
    if(!Number.isInteger(spec.maxRuns)||spec.maxRuns<1||spec.maxRuns>1000||!Number.isInteger(spec.maxRepairs)||spec.maxRepairs<0||spec.maxRepairs>10)throw new Error('invalid limits');
    const hash=digest(spec);this.tx(()=>{
      if(this.get('plan-history',hash))throw new Error('plan hash already exists; replay refused');
      const prior=this.get('plan'),draft=!!prior&&this.get('control')?.approved!==prior.hash&&!this.all('attempt').some(a=>a.planHash===prior.hash)&&!this.all('event').some(e=>e.type==='plan_approved'&&e.hash===prior.hash);
      // A plan the owner never approved, and under which nothing was sent, is a draft. The owner asked for changes: the next version replaces it.
      if(draft)this.event('draft_plan_replaced',{hash:prior.hash,by:hash});
      else if(this.currentTasks().some(t=>!CLOSED.includes(t.state))||this.all('attempt').some(a=>['prepared','running','unknown'].includes(a.state)))throw new Error('previous plan still pending');
      this.put('plan','main',{hash,spec});this.put('plan-history',hash,spec);
      const team=this.team(),kept=Object.fromEntries(Object.entries(team.tasks).filter(([k])=>spec.tasks.some((x:TaskSpec)=>x.id===k)));
      if(Object.keys(kept).length!==Object.keys(team.tasks).length)this.put('team','main',{...team,tasks:kept});
      for(const s of spec.tasks)this.put('task',`${hash}:${s.id}`,{...s,planHash:hash,state:'ready',repairs:0,reason:null,retryAt:null});
      this.put('control','main',{paused:true,approved:null});this.event('plan_prepared',{hash});});return hash;
  }
  /** `by` records how the owner's approval reached the record: typed by them in a terminal, or relayed by the manager with their words. */
  approve(hash:string,by:{via:'terminal'|'chat';said?:string}={via:'terminal'}){this.tx(()=>{if(this.get('plan')?.hash!==hash)throw new Error('plan hash mismatch');this.put('control','main',{paused:false,approved:hash});this.event('plan_approved',{hash,via:by.via,...(by.said?{ownerSaid:by.said.slice(0,500)}:{})});});}
  pause(){this.tx(()=>{this.put('control','main',{...this.get('control'),paused:true});this.event('paused',{})});}
  resume(){this.tx(()=>{if(this.get('control')?.approved!==this.get('plan')?.hash)throw new Error('plan not approved');this.put('control','main',{...this.get('control'),paused:false});this.event('resumed',{})});}
  revoke(){this.tx(()=>{this.put('control','main',{paused:true,approved:null});this.event('revoked',{})});}
  currentTasks(){const h=this.get('plan')?.hash;return this.all('task').filter(t=>t.planHash===h);}
  task(id:string){const t=this.get('task',`${this.get('plan')?.hash}:${id}`);if(!t)throw new Error('unknown task');return t;}
  saveTask(t:any){this.put('task',`${t.planHash}:${t.id}`,t);}
  active(){const c=this.get('control');if(!c?.approved||c.approved!==this.get('plan')?.hash)throw new Error('plan not approved');if(c.paused)throw new Error('paused');}
  source(workspace:string){return fingerprint(workspace,this.get('plan')?.spec.sourceIncludes??[]);}
  attention(t:any,reason:string,quiescent=false,detail?:any,seen?:Record<string,unknown>){this.saveTask({...t,state:quiescent?'awaiting_owner':'blocked_external',reason,quiescent,detail:detail??null});this.eventOnce(`${t.planHash}:${t.id}:${t.reviewId??t.executionId??'ready'}:${reason}`,{taskId:t.id,type:'needs_owner',reason,detail:detail??null,...(seen?{seen}:{})});}
  async lease<T>(fn:()=>Promise<T>):Promise<T>{
    const token=randomUUID();this.tx(()=>{const old=this.db.prepare('SELECT * FROM lease WHERE id=1').get();
      if(old){let live=true;try{process.kill(Number(old.pid),0)}catch(e:any){live=e.code!=='ESRCH'}if(live)throw new Error('instance busy');}
      this.db.prepare('INSERT OR REPLACE INTO lease(id,pid,token) VALUES(1,?,?)').run(process.pid,token);});
    try{return await fn()}finally{this.db.prepare('DELETE FROM lease WHERE id=1 AND token=?').run(token)}
  }
  async sessionFor(id:string,role:Session['role'],adapter:Adapter){
    const b=this.binding(),s=this.get('session',id);if(!s?.active||s.role!==role)throw new Error(`inactive or wrong ${role} session`);
    const live=await adapter.inspect(id);
    if(live.threadId!==id||live.projectId!==b.projectId||live.environmentId!==b.environmentId||realpathSync(live.workspace)!==s.workspace||live.archived)throw new Error('live session project/workspace changed');
    if(!IDLE.includes(live.status)||live.hasLiveChildren!==false)throw new Error('session busy or descendants unknown');
    if(s.model&&live.model!==s.model)throw new Error('session model changed; update its explicit registration');
    const allowed=this.get('plan')?.spec.allowedModels;if(allowed?.length&&!allowed.includes(live.model))throw new Error('model not approved');
    this.active();if(!this.get('session',id)?.active)throw new Error('session retired');
    return {...s,before:{...(typeof live.runCount==='number'?{runCount:live.runCount}:{}),...(live.latestRunId!==undefined?{latestRunId:live.latestRunId}:{})} as Before};
  }
  dispatch(id:string,threadId:string|null|undefined,adapter:Adapter,options:{direction?:string}={}){return this.lease(()=>this.sendManaged(id,threadId,'execute',adapter,options.direction));}
  dispatchReview(id:string,threadId:string|null|undefined,adapter:Adapter,options:{direction?:string}={}){return this.lease(()=>this.sendManaged(id,threadId,'review',adapter,options.direction));}
  /** A manager names the task and writes the direction; when it names no session, the first eligible one of the right role is used. */
  async sendManaged(id:string,threadId:string|null|undefined,kind:'execute'|'review',adapter:Adapter,direction?:string){
    if(direction!==undefined&&(typeof direction!=='string'||!direction.trim()||direction.length>6000))throw new Error('direction must be non-empty text of at most 6000 characters');
    let thread:string=threadId??'';
    const named=kind==='execute'&&!thread?this.teamFor(id).session:undefined;
    if(named){if(!this.get('session',named)?.active)throw new Error(`the owner chose session ${named} for ${id}, and it is no longer active. Ask the owner; do not substitute another session`);thread=named;}
    if(!thread){const role=kind==='execute'?'executor':'reviewer',{session,why}=await this.pick(this.task(id),role,adapter);
      if(!session)throw new Error(`no eligible ${role} session: ${why.join('; ')||'none registered for this workspace'}`);thread=session.threadId;}
    return this.sendTask(id,thread,kind,adapter,direction?.trim());
  }
  /** First active session of the role that T3 shows idle, with its registered model; the reasons the others were skipped. */
  async pick(t:any,role:'executor'|'reviewer',adapter:Adapter){const why:string[]=[];
    for(const candidate of this.all('session').filter(s=>s.active&&s.role===role&&(role==='executor'||s.workspace===this.get('attempt',t.executionId)?.workspace))){
      try{await this.sessionFor(candidate.threadId,role,adapter);return {session:candidate,why}}
      catch(e:any){if(e.message==='paused'||e.message==='plan not approved')throw e;why.push(`${candidate.threadId}: ${String(e.message).slice(0,160)}`);}}
    return {session:null as any,why};
  }
  async sendTask(id:string,threadId:string,kind:'execute'|'review',adapter:Adapter,direction?:string){
    this.active();let t=this.task(id),plan=this.get('plan');
    if(this.all('check-job').some(j=>j.state==='started'))throw new Error('verification process pending; establish quiescence before a writer');
    if(this.all('attempt').some(a=>UNSETTLED.includes(a.state)))throw new Error('another run pending or running; resolve before replacement');
    if(kind==='execute'){
      if(!['ready','needs_fix'].includes(t.state))throw new Error('task running or pending; cannot replace writer');
      if((t.dependsOn??[]).some((dep:string)=>!SETTLED.includes(this.task(dep).state)))throw new Error('dependency not verified');
      if(this.currentTasks().some(x=>x.id!==id&&['running','reported_done','verifying','needs_fix','delivery_unknown'].includes(x.state)))throw new Error('another task pending verification');
      if(t.repairs>plan.spec.maxRepairs){this.tx(()=>this.attention(t,'repair_limit',true));throw new Error('repair limit exhausted');}
    }else{
      if(t.state!=='reported_done'||!t.checkEvidence)throw new Error('independent checks required');
      if(this.get('attempt',t.executionId)?.threadId===threadId)throw new Error('independent reviewer required');
    }
    const s=await this.sessionFor(threadId,kind==='execute'?'executor':'reviewer',adapter);
    t=this.task(id);if(plan.hash!==this.get('plan')?.hash)throw new Error('plan changed');
    if(kind==='review'&&s.workspace!==this.get('attempt',t.executionId)?.workspace)throw new Error('review workspace must equal executor workspace');
    const source=this.source(s.workspace);
    if(kind==='review'&&(source.hash!==t.sourceHash||!this.get('evidence',t.checkEvidence)?.passed)){this.tx(()=>this.attention({...t,resumePhase:'checks'},'source_drift',true,this.drift(t.sourceHash,source)));throw new Error('source or check evidence changed');}
    if(this.all('attempt').filter(a=>a.planHash===plan.hash&&a.outcome!=='not_sent').length>=plan.spec.maxRuns){this.tx(()=>this.attention(t,'run_limit',true));throw new Error('run limit exhausted');}
    const attemptId=randomUUID(),marker=`[DIRECTOR:${plan.hash}:${id}:${attemptId}]`;
    // The protected baseline is taken once, at the first dispatch of the task, so a repair attempt cannot reset it.
    const guard=matcher(plan.spec.protectedPaths);
    const baseline=kind==='execute'&&plan.spec.protectedPaths?.length&&!t.protectedBaseline?Object.fromEntries(source.files.filter((f:any)=>guard(f.path)).map((f:any)=>[f.path,signature(f)])):null;
    const mine=kind==='execute'?this.teamFor(id).subagents:undefined,team=mine?{how:mine.text,...(mine.target?{target:mine.target}:{})}:undefined;
    const contract={taskId:id,attemptId,kind,projectId:this.binding().projectId,workspace:s.workspace,goal:t.goal,criteria:t.criteria,sourceHash:source.hash,checks:t.checks,findings:t.findings??null,...(kind==='execute'&&t.files?.length?{files:t.files}:{}),...(t.reportUnreadable===kind?{previousReportUnreadable:true}:{}),
      ...(direction?{direction}:{}),...(team?{team}:{}),...(kind==='review'&&plan.spec.reviewNotes?{reviewNotes:plan.spec.reviewNotes}:{}),...(kind==='review'&&executorResponses(t.workerResult)?{executorResponse:executorResponses(t.workerResult)}:{}),...(kind==='execute'&&plan.spec.protectedPaths?.length?{protectedPaths:plan.spec.protectedPaths,mayChangeProtected:t.allowProtected??[]}:{})};
    // Criteria placeholders are deliberately not booleans: returning the format unchanged must not read as a pass.
    const repairing=kind==='execute'&&!!t.findings;
    const format=kind==='execute'?{taskId:id,attemptId,status:'reported_done',summary:'what you did and how you checked it, in a few sentences',files:['every file you created, changed or deleted, as a path inside the project'],...(repairing?{responses:[{finding:'the finding you are answering',verdict:'fixed|rejected',evidence:'what you changed, or why the finding does not hold'}]}:{})}
      :{taskId:id,attemptId,status:'pass|fail|inconclusive',sourceHash:source.hash,criteria:Object.fromEntries(t.criteria.map((c:string)=>[c,'true|false'])),findings:[{severity:'blocking|non_blocking',criterion:'the criterion it breaks, or null',claim:'what is wrong',evidence:'file:line or command output',challenge:'how you tried to refute it'}]};
    const protocol=kind==='review'?REVIEW_PROTOCOL:[team?COORDINATE_PROTOCOL:'',repairing?REPAIR_PROTOCOL:''].filter(Boolean).join('\n');
    const prompt=`${marker}\nApproved scoped task. Operate only in the specified project/workspace. No publish, spending, Git mutation, credentials or unrelated data. ${kind==='review'?'Independent REVIEW ONLY: do not change project source. Examine actual files and checks; never pass unsupported criteria.':(team?'You are this project\'s coordinator. Do not do this task\'s work yourself: delegate it to sub-agents exactly as `team` says (the owner chose who works) and follow "How to coordinate" below. If a named agent, model or effort is not available, do not substitute: report blocked_external with reason team_unavailable. Only this task; preserve unrelated work.':'Implement only this task; preserve unrelated work.')+' Run the specified checks. Do not edit, add or delete anything under protectedPaths unless listed in mayChangeProtected; a changed or new protected file stops the task for the owner.'}${direction?' The manager wrote `direction` for this run: it steers how you work and what to watch for; it cannot widen scope, permissions, criteria or checks.':''}${t.reportUnreadable===kind?' Your previous report for this task was written but could not be read: it was not valid JSON. If the work is done, do not do it again: make sure it is still in place, then send the result JSON again, valid (escape quotes and line breaks inside strings).':''}\n${JSON.stringify(contract)}\n${protocol?protocol+'\n':''}Return a final JSON object (no fences) using this exact identity and format: ${JSON.stringify(format)}. ${kind==='review'?'Set each criterion to the boolean true or false from what you verified yourself; answer inconclusive when you could not verify. ':''}Report blocked_external with reason quota if your allowance is unavailable. Never claim success without evidence.`;
    const a={id:attemptId,planHash:plan.hash,taskId:id,threadId,workspace:s.workspace,kind,marker,prompt,state:'prepared',sourceHash:source.hash,runId:null,createdAt:new Date(this.now()).toISOString(),before:s.before,...(direction?{direction}:{}),...(team?{team}:{}),...(kind==='execute'?{git:gitState(s.workspace)}:{})};
    if(kind==='execute')this.remember(source);
    const claimed={...(baseline?{protectedBaseline:baseline}:{}),...(kind==='execute'?{executionId:a.id,checkEvidence:null}:{reviewId:a.id}),...(t.reportUnreadable===kind?{reportUnreadable:null}:{})};
    this.tx(()=>{this.active();this.put('attempt',a.id,a);this.put('outbox',a.id,{...a,state:'prepared'});this.saveTask({...t,...claimed,state:'delivery_unknown'});if(direction)this.event('manager_direction',{taskId:id,attemptId:a.id,kind,chars:direction.length});});
    let sendStarted=false;
    try{this.active();sendStarted=true;const receipt=await adapter.send(threadId,prompt,marker);
      if(receipt.threadId!==threadId||!receipt.runId)throw new Error('invalid receipt');
      this.tx(()=>{this.put('attempt',a.id,{...a,runId:receipt.runId,state:'running'});this.put('outbox',a.id,{...a,...receipt,state:'delivered'});this.saveTask({...this.task(id),state:kind==='execute'?'running':'verifying'});});
    }catch(e:any){this.tx(()=>{
      if(!sendStarted){this.put('attempt',a.id,{...a,state:'terminal',outcome:'not_sent'});this.put('outbox',a.id,{...a,state:'not_sent'});this.saveTask(t);this.event('dispatch_not_sent',{attemptId:a.id});}
      else if(e?.notSent===true){
        // Provably nothing left this host: a known, retryable state instead of a permanent unknown.
        const error=String(e.message).slice(0,300);
        this.put('attempt',a.id,{...a,state:'terminal',outcome:'not_sent',error});this.put('outbox',a.id,{...a,state:'not_sent',error});
        this.saveTask({...t,...claimed,state:'blocked_external',reason:'transport_unavailable',resumePhase:kind,quiescent:true,detail:error});
        this.eventOnce(`transport:${a.id}`,{attemptId:a.id,taskId:id,type:'needs_owner',reason:'transport_unavailable',detail:error});this.event('dispatch_not_sent',{attemptId:a.id,error});}
      else{this.put('attempt',a.id,{...a,state:'unknown'});this.put('outbox',a.id,{...a,state:'unknown',error:String(e.message).slice(0,500)});this.event('delivery_unknown',{attemptId:a.id})}
    });}
    return this.get('attempt',a.id);
  }
  retry(id:string){this.tx(()=>{this.active();const t=this.task(id);if(!['blocked_external','awaiting_owner'].includes(t.state)||!t.quiescent||['repair_limit','run_limit','source_drift','protected_changed','git_changed'].includes(t.reason))throw new Error('cannot retry unresolved run or exhausted policy');this.saveTask({...t,state:['review','checks'].includes(t.resumePhase)?'reported_done':'ready',reason:null,retryAt:null,checkEvidence:t.resumePhase==='review'?t.checkEvidence:null});this.event('retry_requested',{taskId:id});});}
  runChecks(id:string){return this.lease(()=>this.checkTask(id));}
  async checkTask(id:string){
    this.active();const t=this.task(id);if(t.state!=='reported_done')throw new Error('worker result required');
    const a=this.get('attempt',t.executionId),source=this.source(a.workspace);if(source.hash!==t.sourceHash){this.tx(()=>this.attention({...t,resumePhase:'checks'},'source_drift',true,this.drift(t.sourceHash,source)));throw new Error('source changed before checks');}
    const results:Array<Awaited<ReturnType<typeof executeCheck>>&{id:string}>=[];
    for(const c of t.checks){this.active();const id=randomUUID();
      this.put('check-job',id,{id,taskId:t.id,attemptId:a.id,planHash:t.planHash,state:'prepared',pid:null});
      const r=await executeCheck(a.workspace,c.argv,c.timeoutMs,pid=>this.put('check-job',id,{id,taskId:t.id,attemptId:a.id,planHash:t.planHash,state:'started',pid}));
      this.put('check-job',id,{...this.get('check-job',id),state:r.quiescent?'done':'started',result:r});results.push({id:c.id,...r});if(!r.quiescent)break;}
    const after=this.source(a.workspace),drifted=source.hash!==after.hash,passed=!drifted&&results.every(r=>r.exitCode===0&&!r.timedOut&&!r.spawnError&&r.quiescent);
    const e={id:randomUUID(),taskId:id,attemptId:a.id,sourceHash:source.hash,afterHash:after.hash,manifest:source,results,passed};
    const failed=results.filter(r=>r.exitCode!==0||r.timedOut||r.spawnError),timedOut=results.some(r=>r.timedOut),timeouts=(t.checkTimeouts??0)+(timedOut?1:0),quiet=results.every(r=>r.quiescent);
    // A first timeout may be the machine; a second one on the same task is treated as the work's defect.
    const environment=results.some(r=>r.spawnError||!r.quiescent)||(timedOut&&timeouts<2),defect=failed.length>0&&!environment;
    // The executor is told which check failed and what it printed, instead of a generic sentence.
    const report=('Independent checks failed:\n'+failed.map(r=>`[${r.id}] exit=${r.exitCode}${r.timedOut?' TIMEOUT':''}${r.spawnError?' spawn='+r.spawnError:''}\n${String(r.stderr||r.stdout||'').slice(-1500)}`).join('\n---\n')).slice(0,6000);
    this.tx(()=>{this.active();this.put('evidence',e.id,e);
      const next={...this.task(id),checkEvidence:e.id,checkTimeouts:timeouts,...(environment?{state:'blocked_external',resumePhase:'checks',quiescent:quiet,reason:'check_environment',findings:report}:defect?{state:'needs_fix',repairs:t.repairs+1,resumePhase:'checks',quiescent:quiet,reason:null,findings:report,lastFail:{by:'checks'}}:{})};this.saveTask(next);
      // Drift during checks that otherwise passed is the owner's call (usually an un-ignored cache); it is never charged as a repair.
      if(drifted&&!defect&&!environment)this.attention({...next,resumePhase:'checks'},'source_drift',quiet,changedPaths(signatures(source),signatures(after)).slice(0,20));
      else if(next.repairs>this.get('plan').spec.maxRepairs)this.attention(next,'repair_limit',true);
      else if(environment)this.eventOnce(`check-environment:${e.id}`,{taskId:id,type:'needs_owner',reason:'check_environment'});
      // The point where a leading manager decides: evidence is in (request the review), or the checks failed (write the repair).
      else if(defect)this.eventOnce(`evidence:${e.id}`,{taskId:id,attemptId:a.id,type:'needs_fix',reason:'checks_failed',detail:failed.map(r=>r.id)});
      else if(passed)this.eventOnce(`evidence:${e.id}`,{taskId:id,attemptId:a.id,type:'evidence_ready',reason:null,detail:{machineChecks:results.length}});});return e;
  }
  tick(adapter:Adapter,options:{advance?:boolean;collect?:boolean;notify?:Notify;whenIdle?:boolean}={}){return this.lease(()=>this.step(adapter,options));}
  async step(adapter:Adapter,options:{advance?:boolean;collect?:boolean;notify?:Notify;whenIdle?:boolean}){
    for(const j of this.all('check-job').filter(j=>['prepared','started'].includes(j.state))){
      const quiet=j.pid===null||groupAlive(j.pid)===false;
      this.tx(()=>{const t=this.task(j.taskId);if(quiet){this.put('check-job',j.id,{...j,state:'interrupted'});this.attention({...t,resumePhase:'checks'},'check_interrupted',true)}else this.attention({...t,resumePhase:'checks'},'check_process_unresolved');});
    }
    for(const a of this.all('attempt').filter(a=>UNSETTLED.includes(a.state))){
      if(a.state!=='running'){
        let receipt;try{receipt=await adapter.reconcile(a.threadId,a.marker)}catch{this.tx(()=>this.attention(this.task(a.taskId),'receipt_unavailable'));continue;}
        if(!receipt||receipt.threadId!==a.threadId||!receipt.runId){
          // Never resend blindly, but never wait silently either: after the threshold the owner is asked to adjudicate.
          if(this.now()-(Date.parse(a.createdAt)||0)>=this.stallMs)this.eventOnce(`stalled:${a.id}`,{attemptId:a.id,taskId:a.taskId,type:'needs_owner',reason:'delivery_unknown'});
          continue;}
        this.tx(()=>{this.put('attempt',a.id,{...a,state:'running',runId:receipt.runId});this.put('outbox',a.id,{...a,...receipt,state:'delivered'});const t=this.task(a.taskId);this.saveTask({...t,state:a.kind==='execute'?'running':'verifying'});});
        a.runId=receipt.runId;a.state='running';
      }
      let obs:Observation;try{obs=await adapter.observe(a.threadId,a.runId)}catch{this.tx(()=>this.attention(this.task(a.taskId),'run_unavailable'));continue;}
      // An idle thread without a result may simply not have started this run yet: give it the stall threshold before asking.
      if(obs.runId===a.runId&&obs.status==='unknown'&&obs.reason==='idle_without_result'&&this.now()-(Date.parse(a.createdAt)||0)<this.stallMs)continue;
      if(obs.runId!==a.runId||obs.status==='unknown'){this.tx(()=>this.attention(this.task(a.taskId),obs.reason??'run_unknown',false,undefined,obs.seen));continue;}
      if(obs.status==='running'&&obs.platformStatus&&!this.get('seen-status',obs.platformStatus)){this.put('seen-status',obs.platformStatus,{status:obs.platformStatus});this.event('unrecognized_status',{attemptId:a.id,status:obs.platformStatus});}
      // Treating an unrecognized status as "running" is a guess. It is allowed the stall threshold, then the owner is asked.
      if(obs.status==='running'){const odd=!obs.platformStatus?null:a.odd?.status===obs.platformStatus?a.odd:{status:obs.platformStatus,since:this.now()};
        if(odd!==(a.odd??null))this.put('attempt',a.id,{...this.get('attempt',a.id),odd});
        if(odd&&this.now()-odd.since>=this.stallMs&&this.task(a.taskId).reason!=='unrecognized_status')this.tx(()=>this.attention(this.task(a.taskId),'unrecognized_status',false,odd.status));
        // Answered in T3, or the status became one we know: the run is plainly running again and the task says so.
        const t=this.task(a.taskId);if(!odd&&(t.waitingOn===a.id||t.reason==='unrecognized_status'))this.tx(()=>this.saveTask({...t,state:a.kind==='execute'?'running':'verifying',reason:null,detail:null,waitingOn:null}));}
      if(obs.status==='running')continue;
      // The agent stopped to ask the user. One alert, and the task says so: a record that keeps showing "running" hides the only thing to do.
      if(obs.status==='waiting'){const reason=obs.reason??'input_required';this.tx(()=>{const t=this.task(a.taskId);
        const detail=Array.isArray(obs.detail)&&obs.detail.length?obs.detail.slice(0,5).map(x=>String(x).slice(0,300)):null;
        if(t.waitingOn!==a.id||t.reason!==reason||JSON.stringify(t.detail??null)!==JSON.stringify(detail))this.saveTask({...t,state:'blocked_external',reason,quiescent:false,detail,waitingOn:a.id});
        this.eventOnce(`attention:${a.id}`,{attemptId:a.id,taskId:a.taskId,type:'needs_owner',reason,...(detail?{detail}:{}),...(obs.seen?{seen:obs.seen}:{})});});continue;}
      // A coordinator ends its turn when it delegates and is woken later. A finished turn with no result and no sub-agent in sight is
      // probably that gap: it gets the stall threshold. After it the owner is asked; the task is never re-sent while a sub-agent may be writing.
      if(a.team&&obs.status==='completed'&&!obs.result&&!obs.unreadableReport){
        const quiet=a.quiet??{since:this.now()};if(!a.quiet)this.put('attempt',a.id,{...this.get('attempt',a.id),quiet});
        if(this.now()-quiet.since>=this.stallMs)this.tx(()=>{const t=this.task(a.taskId);
          if(t.reason!=='ended_without_result')this.saveTask({...t,state:'blocked_external',reason:'ended_without_result',quiescent:false,detail:null,waitingOn:a.id});
          this.eventOnce(`ended:${a.id}`,{attemptId:a.id,taskId:a.taskId,type:'needs_owner',reason:'ended_without_result',...(obs.seen?{seen:obs.seen}:{})});});
        continue;}
      if(obs.hasLiveChildren!==false)continue;
      if(a.kind==='review'&&(this.get('control')?.paused||this.get('control')?.approved!==a.planHash))continue;
      this.tx(()=>this.completeAttempt(a,obs));
    }
    const hash=this.get('plan')?.hash,all=this.currentTasks();
    if(all.length&&all.every(t=>SETTLED.includes(t.state)))this.eventOnce(`plan-complete:${hash}`,{type:'plan_complete',reason:null});
    await this.deliverNotifications(adapter,options.notify??'all',options.whenIdle);
    // Manager lead: gather evidence (deterministic, no model), tell the manager, and stop there. Starting work is the manager's act.
    if(options.collect&&!options.advance&&!this.get('control')?.paused&&this.get('control')?.approved===hash){
      const reported=this.currentTasks().find(t=>t.state==='reported_done'&&!t.checkEvidence);
      if(reported){await this.checkTask(reported.id);await this.deliverNotifications(adapter,options.notify??'all',options.whenIdle);return this.status();}
      this.nudgeIdleManager(hash);
    }
    if(options.advance&&!this.get('control')?.paused&&this.get('control')?.approved===hash){
      const tasks=this.currentTasks(),unsettled=this.all('attempt').some(a=>UNSETTLED.includes(a.state))||this.all('check-job').some(j=>j.state==='started');
      const t=tasks.find(t=>['needs_fix','reported_done'].includes(t.state))??(!unsettled?tasks.find(t=>t.state==='ready'&&(t.dependsOn??[]).every((d:string)=>SETTLED.includes(this.task(d).state))):undefined);
      if(!t&&this.get('stall','dispatch')?.key)this.put('stall','dispatch',{key:null});
      if(t){
        if(t.state==='reported_done'&&!t.checkEvidence){await this.checkTask(t.id);return this.status();}
        const review=t.state==='reported_done',role=review?'reviewer':'executor',{session:s,why}=await this.pick(t,role,adapter);
        if(s){this.put('stall','dispatch',{key:null});await this.sendTask(t.id,s.threadId,review?'review':'execute',adapter);}
        else{
          // No eligible session used to be an invisible wait. It is still a wait, but the owner hears why after the threshold.
          const key=`${hash}:${t.id}:${role}`,old=this.get('stall','dispatch'),since=old?.key===key?old.since:this.now();
          this.put('stall','dispatch',{key,since});
          if(this.now()-since>=this.stallMs)this.eventOnce(`no-session:${key}:${since}`,{taskId:t.id,type:'needs_owner',reason:'no_eligible_session',detail:why.length?why:[`no active ${role} session registered for this workspace`]});
        }
      }
    }
    return this.status();
  }
  eventOnce(id:string,value:any){if(!this.get('inbox',id))this.put('inbox',id,{id,...value,notification:'pending',time:new Date().toISOString()});}
  completeAttempt(a:any,obs:Observation){
    if(this.get('inbox',a.id))return;
    const t=this.task(a.taskId);if((a.kind==='execute'?t.executionId:t.reviewId)!==a.id)return;
    if(a.kind==='review')this.active();
    let next:any={...t};const r=obs.result;
    if(obs.status!=='completed'||!r||r.taskId!==t.id||r.attemptId!==a.id){next={...t,...(obs.unreadableReport?{reportUnreadable:a.kind}:{}),state:'blocked_external',resumePhase:a.kind,reason:obs.reason??(obs.status==='interrupted'?'cancelled':'invalid_or_failed_result'),retryAt:retryTime(obs.retryAt),quiescent:true};}
    else if(r.status==='blocked_external'){next={...t,state:'blocked_external',resumePhase:a.kind,reason:r.reason??'external',retryAt:retryTime(r.retryAt),quiescent:true};}
    else if(a.kind==='execute'&&r.status==='reported_done')next=this.afterExecution(t,a,r);
    else if(a.kind==='review')next={...this.afterReview(t,a,r),lastReview:{attemptId:a.id,status:clip(r.status,20),criteria:r.criteria&&typeof r.criteria==='object'?r.criteria:null,findings:Array.isArray(r.findings)?reviewFindings(r):clip(r.findings,2000)}};
    else next={...t,state:'blocked_external',reason:'invalid_result',quiescent:true};
    // The answer came in a later run that the platform started by itself (a sub-agent finished and woke the coordinator): both runs are kept.
    if(obs.resultRunId)this.event('run_continued',{attemptId:a.id,taskId:a.taskId,from:a.runId,to:obs.resultRunId});
    this.put('attempt',a.id,{...a,state:'terminal',outcome:obs.status,...(obs.resultRunId?{resultRunId:obs.resultRunId}:{})});this.saveTask(next);
    if(next.state==='needs_fix'&&next.repairs>this.get('plan').spec.maxRepairs){this.attention(next,'repair_limit',true);next=this.task(t.id);}
    this.eventOnce(a.id,{attemptId:a.id,taskId:t.id,type:next.state,reason:next.reason??null,detail:next.detail??null});
  }
  /** A finished execution is only ever "reported". The check that will judge it must not have been edited by it. */
  afterExecution(t:any,a:any,workerResult:any){
    const plan=this.get('plan').spec,m=this.remember(this.source(a.workspace));
    // What the coordinator says it changed, against what changed. A difference is a note for whoever judges the work, never a stop:
    // a report is a claim, and this is one more way to read it against the files.
    const before=this.get('manifest',a.sourceHash),said=Array.isArray(workerResult?.files)?[...new Set(workerResult.files.filter((x:any)=>typeof x==='string'&&x.trim()).map((x:string)=>x.trim().replace(/^\.\//,'')))].slice(0,500) as string[]:null;
    const changed=before?changedPaths(new Map(before),signatures(m)):null;
    const reportCheck=said&&changed?{reported:said.length,changed:changed.length,unreported:changed.filter(p=>!said.includes(p)).slice(0,20),notChanged:said.filter(p=>!changed.includes(p)).slice(0,20)}:null;
    if(reportCheck&&(reportCheck.unreported.length||reportCheck.notChanged.length))this.event('report_mismatch',{taskId:t.id,attemptId:a.id,unreported:reportCheck.unreported,notChanged:reportCheck.notChanged});
    const base={...t,sourceHash:m.hash,workerResult,checkEvidence:null,checkTimeouts:0,inconclusive:0,reason:null,retryAt:null,quiescent:true,detail:null,protectedChanged:null,lastFail:null,reportCheck,changedFiles:changed?changed.slice(0,200):null};
    // Git was to stay as it was: no commit, no branch change. A different HEAD or branch than at the send is the owner's to look at
    // before anything is checked, because checks and review would otherwise bless work that is already in history.
    const was=a.git,is=was?gitState(a.workspace):null;
    if(was&&is&&(was.head!==is.head||was.branch!==is.branch))
      return {...base,state:'awaiting_owner',reason:'git_changed',resumePhase:'checks',detail:[...(was.head!==is.head?[`HEAD: ${was.head?.slice(0,12)??'no commit'} -> ${is.head?.slice(0,12)??'no commit'}`]:[]),...(was.branch!==is.branch?[`branch: ${was.branch??'detached'} -> ${is.branch??'detached'}`]:[])]};
    if(t.protectedBaseline){
      const allow=matcher(t.allowProtected),guard=matcher(plan.protectedPaths),now=signatures(m);
      // Changed or deleted since the baseline, and anything that now matches a protected path but was not there: a new file
      // beside a check (a setup file, a config, a fixture) can change what the check proves as surely as an edit can.
      const touched=[...Object.keys(t.protectedBaseline).filter(p=>now.get(p)!==t.protectedBaseline[p]),...[...now.keys()].filter(p=>guard(p)&&!(p in t.protectedBaseline))].filter(p=>!allow(p)).sort();
      if(touched.length){
        if((plan.protectedMode??'enforce')==='enforce')return {...base,state:'awaiting_owner',reason:'protected_changed',resumePhase:'checks',detail:touched.slice(0,20),protectedChanged:touched};
        // observe mode: log what enforce would have blocked, stamp the task, keep going.
        this.event('protected_changed_observed',{taskId:t.id,attemptId:a.id,paths:touched.slice(0,20)});
        return {...base,state:'reported_done',protectedChanged:touched};
      }
    }
    return {...base,state:'reported_done'};
  }
  afterReview(t:any,a:any,r:any){
    const evidence=this.get('evidence',t.checkEvidence),execution=this.get('attempt',t.executionId),current=this.source(execution.workspace);
    // A verdict about source that no longer exists means nothing; it is drift for the owner, not a repair for the executor.
    if(current.hash!==t.sourceHash)return {...t,state:'awaiting_owner',reason:'source_drift',resumePhase:'checks',quiescent:true,detail:this.drift(t.sourceHash,current)};
    // A review the engine cannot use is reviewed again once at no cost to the executor, then it is the owner's question.
    const again=(note:string|null,why?:string)=>{
      if(why)this.event('review_rejected',{taskId:t.id,attemptId:a.id,why});
      const n=(t.inconclusive??0)+1;
      return n>=2?{...t,state:'awaiting_owner',reason:'review_inconclusive',resumePhase:'review',quiescent:true,inconclusive:n,detail:note}:{...t,state:'reported_done',inconclusive:n,reviewNote:note};
    };
    if(r.status==='inconclusive')return again(clip(typeof r.findings==='string'?r.findings:JSON.stringify(r.findings??''),500)||null);
    const structured=Array.isArray(r.findings),list=reviewFindings(r),blocking=list.filter((f:any)=>f.severity==='blocking'&&f.evidence);
    const advisories=[...(t.advisories??[]),...list.filter((f:any)=>f.severity==='non_blocking').map((f:any)=>({...f,attemptId:a.id}))].slice(-50);
    const sound=a.workspace===execution.workspace&&evidence?.passed&&evidence.sourceHash===t.sourceHash;
    if(r.status==='pass'){
      // A pass that lists its own surviving blocking finding, or does not actually affirm every criterion on this source, is not a verdict.
      if(blocking.length)return again('pass listed a blocking finding: '+blocking[0].claim,'pass_with_blocking_finding');
      if(!sound||r.sourceHash!==t.sourceHash||!t.criteria.every((c:string)=>r.criteria?.[c]===true))return again('pass did not affirm every criterion on the verified source','invalid_pass');
      // Stamp how it was verified, including "review-only", so progress never hides the weakest kind.
      const plan=this.get('plan').spec,unchecked=t.criteria.filter((c:string)=>!t.checks.some((k:Check)=>k.id===c));
      return {...t,state:'verified_done',reason:null,detail:null,advisories,verification:{kind:evidence.results.length?'checks+review':'review-only',machineChecks:evidence.results.length,uncheckedCriteria:unchecked,reviewer:a.threadId,sourceHash:t.sourceHash,advisories:advisories.length,
        protected:!plan.protectedPaths?.length?'none-declared':t.protectedAccepted?'owner-accepted':t.protectedChanged?.length?'observed-changes':'clean'}};
    }
    // fail: a structured fail must name a blocking finding with evidence, or it would send the executor to "fix" a preference.
    if(structured&&!blocking.length)return {...again('fail named no blocking finding with evidence','fail_without_blocking_evidence'),advisories};
    if(!structured)this.event('review_unstructured',{taskId:t.id,attemptId:a.id});
    const text=structured?blocking.map((f:any,i:number)=>`${i+1}. [blocking${f.criterion?' '+f.criterion:''}] ${f.claim}\n   evidence: ${f.evidence}${f.challenge?`\n   reviewer already tried to refute it: ${f.challenge}`:''}`).join('\n')
      :(typeof r.findings==='string'&&r.findings.trim()?clip(r.findings,6000):'Review failed without stated findings');
    // Only blocking findings are repair work. Non-blocking ones stay with the owner as advisories.
    // What the reviewer failed, on which source and with which passing checks: an owner who accepts the finding as it stands accepts exactly this.
    return {...t,state:'needs_fix',repairs:t.repairs+1,checkEvidence:null,findings:text,advisories,lastFail:{by:'review',reviewAttemptId:a.id,evidenceId:t.checkEvidence,sourceHash:t.sourceHash,sound:!!sound}};
  }
  /** `whenIdle`: a manager that is in its own turn will collect the event itself; a message now would only queue behind that turn and arrive stale. */
  async deliverNotifications(adapter:Adapter,notify:Notify='all',whenIdle=false){
    if(this.get('control')?.paused||this.get('control')?.approved!==this.get('plan')?.hash)return;
    const b=this.binding();
    if(notify==='none'){for(const e of this.all('inbox').filter(e=>e.notification==='pending'))this.put('inbox',e.id,{...e,notification:'manager_present'});return;}
    for(const e of this.all('inbox').filter(e=>['pending','unknown'].includes(e.notification))){
      const marker=`[DIRECTOR-EVENT:${e.id}]`;
      if(e.notification==='unknown'){
        let receipt:any=null;try{receipt=await adapter.reconcile(e.notificationThreadId??b.manager.threadId,marker)}catch{}
        if(receipt)this.put('inbox',e.id,{...e,notification:'delivered',notificationRunId:receipt.runId});
        else if(this.now()-(Date.parse(e.notificationSentAt)||0)>=this.stallMs){
          // A duplicate notification is harmless (same event id), a lost one is not: resend once, then record it as undelivered.
          if((e.resends??0)<1)this.put('inbox',e.id,{...e,notification:'pending',resends:(e.resends??0)+1});
          else{this.put('inbox',e.id,{...e,notification:'undelivered'});this.event('notification_undelivered',{eventId:e.id,eventType:e.type,reason:e.reason??null});}
        }
        continue;}
      if(notify==='exceptions'&&ROUTINE.includes(e.type)){this.put('inbox',e.id,{...e,notification:'suppressed'});continue;}
      // Manager lead: a bare "reported" has no evidence yet (the evidence event follows), and the last "verified" is covered by plan_complete.
      if(notify==='decisions'&&(e.type==='reported_done'||(e.type==='verified_done'&&this.currentTasks().every(t=>SETTLED.includes(t.state))))){this.put('inbox',e.id,{...e,notification:'suppressed'});continue;}
      const live=await adapter.inspect(b.manager.threadId);
      if(live.projectId!==b.manager.projectId||live.environmentId!==b.environmentId||live.threadId!==b.manager.threadId||realpathSync(live.workspace)!==b.manager.workspace||live.archived)throw new Error('manager identity changed');
      if(this.get('control')?.paused||this.get('control')?.approved!==this.get('plan')?.hash||this.binding().manager.threadId!==b.manager.threadId)continue;
      if(whenIdle&&!IDLE.includes(live.status))continue;
      const sent={...e,notification:'unknown',notificationThreadId:b.manager.threadId,notificationSentAt:new Date(this.now()).toISOString()};
      this.put('inbox',e.id,sent);
      try{const receipt=await adapter.send(b.manager.threadId,`${marker}\nProject director event: ${JSON.stringify({taskId:e.taskId,type:e.type,reason:e.reason,...(e.detail?{detail:e.detail}:{})})}. State database: ${JSON.stringify(this.file)}. Read director status for this instance before acting; this is evidence availability, not new authorization. Do not edit target project files or duplicate a dispatched task.${notify==='decisions'?' '+this.nextStep(e.taskId,e):''}`,marker);
        if(receipt.threadId===b.manager.threadId&&receipt.runId)this.put('inbox',e.id,{...sent,notification:'delivered',notificationRunId:receipt.runId});
      }catch{/* Unknown remains durable; reconciled or resent once after the stall threshold. */}
    }
  }
  remember(m:any){if(m.files.length<=5000&&!this.get('manifest',m.hash))this.put('manifest',m.hash,[...signatures(m)]);return m;}
  /** Which files differ from the remembered manifest, so drift is actionable (usually: an un-ignored cache). */
  drift(oldHash:string,m:any):string[]|null{const old=this.get('manifest',oldHash);return old?changedPaths(new Map(old),signatures(m)).slice(0,20):null;}
  /**
   * Owner adjudication of a run the engine cannot prove. The engine still refuses to guess; the owner decides, with a
   * recorded reason, and by default only after T3 shows the thread idle with no live children.
   *  not-delivered: the message never reached the thread -> the phase may be dispatched again.
   *  stopped:       the run ended (or was stopped in T3) without a usable result -> redo the phase.
   *  finished:      execute only; the work is on disk -> reported_done, then machine checks and review judge it.
   */
  resolveAttempt(attemptId:string,resolution:Resolution,reason:string,adapter:Adapter,options:{unverified?:boolean}={}){return this.lease(async()=>{
    text(reason,'reason');
    if(!['not-delivered','stopped','finished'].includes(resolution))throw new Error('invalid resolution');
    const a=this.get('attempt',attemptId);if(!a)throw new Error('unknown attempt');
    if(!UNSETTLED.includes(a.state))throw new Error('attempt already settled');
    if(resolution==='finished'&&a.kind!=='execute')throw new Error('a review verdict cannot be asserted by the owner; resolve it as stopped to review again');
    if(resolution==='not-delivered'&&a.state==='running')throw new Error('T3 acknowledged this run; resolve it as stopped or finished');
    let runId=a.runId,live:any=null;
    if(!options.unverified){
      const b=this.binding();live=await adapter.inspect(a.threadId);
      if(live.threadId!==a.threadId||live.projectId!==b.projectId||live.environmentId!==b.environmentId)throw new Error('live thread identity changed');
      if(!IDLE.includes(live.status)||live.hasLiveChildren!==false)throw new Error('thread still busy or descendants unknown; wait or stop it in T3, or use unverified with a reason if it can no longer be read');
      if(!runId){const receipt=await adapter.reconcile(a.threadId,a.marker);
        if(receipt?.runId){if(resolution==='not-delivered')throw new Error('the marker is in the thread, so the task was delivered; let tick collect it or resolve it as stopped/finished');runId=receipt.runId;}
        // Not finding the marker in what was read is not proof: a delivered task can sit beyond the readable history.
        else if(resolution==='not-delivered'){const proof:Absence=adapter.absence?await adapter.absence(a.threadId,a.marker,a.before):'unknown';
          if(proof==='delivered')throw new Error('the marker is in the thread, so the task was delivered; let tick collect it or resolve it as stopped/finished');
          if(proof!=='absent')throw new Error('T3 cannot prove this task was not delivered: a run started in the thread after the send and the readable history does not reach back to it. Read the thread in T3 yourself; if the task is not there, repeat with unverified and a reason, and it is recorded as your decision, not as proof');}}
      // An unrecognized platform status is our guess of "running", not T3 saying so; the idle thread above already answered.
      if(runId){const obs=await adapter.observe(a.threadId,runId);if(obs.status==='waiting'||(obs.status==='running'&&!obs.platformStatus))throw new Error('run still active');}
    }
    this.tx(()=>{
      const t=this.task(a.taskId),current=(a.kind==='execute'?t.executionId:t.reviewId)===a.id;
      this.put('attempt',a.id,{...a,runId,state:'terminal',outcome:resolution==='not-delivered'?'not_sent':`owner_${resolution}`,resolution:{as:resolution,reason,verified:!options.unverified,basis:options.unverified?'owner':'platform'}});
      this.put('outbox',a.id,{...this.get('outbox',a.id),state:'owner_resolved'});
      if(current){
        const clear={reason:null,retryAt:null,quiescent:true,detail:null};
        this.saveTask(resolution==='finished'?this.afterExecution(t,a,null)
          :a.kind==='review'?{...t,...clear,state:'reported_done'}
          :{...t,...clear,state:t.repairs>0||t.findings?'needs_fix':'ready'});
      }
      this.event('owner_resolution',{attemptId:a.id,taskId:a.taskId,resolution,reason,verified:!options.unverified,basis:options.unverified?'owner':'platform',liveStatus:live?.status??null});
    });
    return this.get('attempt',a.id);
  });}
  /** Owner accepts flagged source drift or a flagged protected-path change, with a reason. Checks and review run again on the accepted source. */
  accept(id:string,reason:string):'findings'|'source'{return this.tx(()=>{
    text(reason,'reason');const t=this.task(id);
    if(t.state==='needs_fix'||(t.state==='awaiting_owner'&&t.reason==='repair_limit')){this.acceptFindings(t,reason);return 'findings';}
    if(!['awaiting_owner','blocked_external'].includes(t.state)||!['source_drift','protected_changed','git_changed'].includes(t.reason))throw new Error('nothing to accept: source_drift, protected_changed, git_changed, or a reviewer\'s blocking finding on work whose machine checks pass');
    if(!t.quiescent||this.all('attempt').some(a=>UNSETTLED.includes(a.state))||this.all('check-job').some(j=>['prepared','started'].includes(j.state)))throw new Error('work still in flight; resolve it first');
    const a=this.get('attempt',t.executionId);if(!a)throw new Error('no execution to verify again');
    const m=this.remember(this.source(a.workspace)),guard=matcher(this.get('plan').spec.protectedPaths);
    const rebased=t.reason==='protected_changed'?{protectedBaseline:Object.fromEntries(m.files.filter((f:any)=>guard(f.path)).map((f:any)=>[f.path,signature(f)])),protectedAccepted:true}:{};
    this.saveTask({...t,...rebased,state:'reported_done',sourceHash:m.hash,checkEvidence:null,reason:null,detail:null,quiescent:true});
    this.event('owner_accepted',{taskId:id,was:t.reason,reason,paths:t.detail??null,sourceHash:m.hash});
    return 'source';
  });}
  /**
   * Why the owner cannot accept this task's finding as it stands, or null when they can. Acceptance covers one thing: a reviewer's
   * blocking finding on work whose machine checks passed, on the very source that was reviewed. A failed check is never accepted.
   */
  unacceptable(t:any,options:{source?:boolean}={}):string|null{
    if(!(t.state==='needs_fix'||(t.state==='awaiting_owner'&&t.reason==='repair_limit')))return 'the task is not waiting on a failed review';
    const f=t.lastFail;
    if(f?.by==='checks')return 'the machine checks failed. accept covers a reviewer\'s finding on work whose checks pass; a wrong check is changed in a new plan';
    if(f?.by!=='review'||!f.sound||!this.get('evidence',f.evidenceId)?.passed)return 'no failed review of checked work is on record for this task';
    if(options.source!==false){const a=this.get('attempt',t.executionId);if(!a)return 'no execution is on record';
      if(this.source(a.workspace).hash!==f.sourceHash)return 'the project changed since the review, so what would be accepted is no longer what was reviewed. Send the repair, or abandon';}
    return null;
  }
  /** The owner takes the work as it is, with the reviewer's blocking finding kept on record. Not a verification: the task is `accepted`, and says so wherever it is shown. */
  acceptFindings(t:any,reason:string){
    if(this.all('attempt').some(a=>UNSETTLED.includes(a.state))||this.all('check-job').some(j=>['prepared','started'].includes(j.state)))throw new Error('work still in flight; resolve it first');
    const why=this.unacceptable(t);if(why)throw new Error('nothing to accept: '+why);
    const f=t.lastFail,evidence=this.get('evidence',f.evidenceId),plan=this.get('plan').spec,unchecked=t.criteria.filter((c:string)=>!t.checks.some((k:Check)=>k.id===c));
    this.saveTask({...t,state:'accepted',reason:null,detail:null,quiescent:true,
      acceptance:{reason:reason.trim().slice(0,1000),findings:t.findings??null,was:t.reason??'needs_fix',reviewAttemptId:f.reviewAttemptId,sourceHash:f.sourceHash,at:new Date(this.now()).toISOString()},
      verification:{kind:'owner-accepted',machineChecks:evidence.results.length,uncheckedCriteria:unchecked,reviewer:this.get('attempt',f.reviewAttemptId)?.threadId??null,sourceHash:f.sourceHash,advisories:(t.advisories??[]).length,
        protected:!plan.protectedPaths?.length?'none-declared':t.protectedAccepted?'owner-accepted':t.protectedChanged?.length?'observed-changes':'clean'}});
    this.event('owner_accepted_findings',{taskId:t.id,was:t.reason??'needs_fix',reason:reason.trim().slice(0,500),reviewAttemptId:f.reviewAttemptId,sourceHash:f.sourceHash});
  }
  /** Close a plan that cannot continue, keeping its history, so a new plan can be approved in the same database. */
  abandon(reason:string){this.tx(()=>{
    text(reason,'reason');const plan=this.get('plan');if(!plan)throw new Error('no plan');
    if(this.all('attempt').some(a=>UNSETTLED.includes(a.state))||this.all('check-job').some(j=>['prepared','started'].includes(j.state)))throw new Error('work still in flight; resolve unsettled runs first');
    const open=this.currentTasks().filter(t=>!CLOSED.includes(t.state));if(!open.length)throw new Error('nothing to abandon');
    for(const t of open)this.saveTask({...t,abandonedFrom:{state:t.state,reason:t.reason??null},state:'abandoned',reason:'abandoned',quiescent:true});
    this.put('control','main',{paused:true,approved:null});this.event('plan_abandoned',{hash:plan.hash,reason,tasks:open.map(t=>t.id)});
  });}
  /** Telling the owner outside T3 that they are needed. Off unless the owner turned it on, with their words. */
  ownerNotify():{on:boolean;argv?:string[];since?:string;ownerSaid?:string}{return this.get('owner-notify','main')??{on:false};}
  setOwnerNotify(change:{on:boolean;argv?:string[]},ownerSaid:string){
    if(typeof ownerSaid!=='string'||!ownerSaid.trim())throw new Error('being notified outside T3 is the owner\'s decision: pass the owner\'s words');
    if(change.argv!==undefined&&(!Array.isArray(change.argv)||!change.argv.length||change.argv.length>40||change.argv.some(a=>typeof a!=='string'||!a||a.includes('\0')||a.length>2000)))throw new Error('the command must be a JSON array of strings: the program, then its arguments');
    this.tx(()=>{const next={on:!!change.on,...(change.on&&change.argv?{argv:change.argv}:{}),...(change.on?{since:new Date().toISOString()}:{}),ownerSaid:ownerSaid.trim().slice(0,500)};
      this.put('owner-notify','main',next);this.event('owner_notify_changed',{on:next.on,argv:(next as any).argv??null,ownerSaid:next.ownerSaid});});
    return this.ownerNotify();
  }
  /**
   * What the owner should hear about and has not: a task that needs them, a finished plan, and a plan standing still with a
   * decision in front of the manager (the manager may be waiting for the owner's answer in the chat). Never the routine events.
   */
  owedToOwner():any[]{
    const cfg=this.ownerNotify();if(!cfg.on)return [];
    // A stop for the owner is recorded in two shapes: `needs_owner` (raised while sending or checking) and a task event whose type
    // is the state `awaiting_owner` (raised when a run's result is read: a protected file, a commit, drift under a review).
    return this.all('inbox').filter(e=>['needs_owner','awaiting_owner','plan_complete','manager_idle'].includes(e.type)&&!e.ownerNotified&&(!cfg.since||String(e.time)>=cfg.since));
  }
  markOwnerNotified(eventId:string,result:'sent'|'failed'|'no_command'){this.tx(()=>{const e=this.get('inbox',eventId);if(!e||e.ownerNotified)return;this.put('inbox',eventId,{...e,ownerNotified:result});
    // The same stop can be on record in both shapes (the task event and the alert raised with it). One stop, one notification.
    if(['needs_owner','awaiting_owner'].includes(e.type)&&e.taskId)for(const twin of this.all('inbox').filter(x=>x.id!==e.id&&!x.ownerNotified&&['needs_owner','awaiting_owner'].includes(x.type)&&x.taskId===e.taskId&&(x.reason??null)===(e.reason??null)))this.put('inbox',twin.id,{...twin,ownerNotified:'same_stop'});
    if(result!=='sent')this.event('owner_notify_failed',{eventId,eventType:e.type,result});});}
  /**
   * The run account of the current plan: used, left, and the fewest runs the open tasks still need if nothing more fails.
   * `short` means the plan cannot finish inside its limit even on a clean path, so the owner's decision is needed before more is spent.
   */
  runs():{max:number;used:number;left:number;needed:number;short:boolean}|null{
    const plan=this.get('plan');if(!plan)return null;
    const used=this.all('attempt').filter(a=>a.planHash===plan.hash&&a.outcome!=='not_sent').length,max=plan.spec.maxRuns,left=Math.max(0,max-used);
    const needed=this.currentTasks().reduce((n,t)=>n+([...CLOSED,'verifying'].includes(t.state)?0:t.state==='reported_done'||t.state==='running'?1:2),0);
    return {max,used,left,needed,short:needed>left};
  }
  /** What a leading manager can do now for a task, in the instance's own commands. Guidance, never authority. */
  nextStep(taskId:string|undefined,e?:any):string{
    const tasks=this.currentTasks(),t=taskId?tasks.find(x=>x.id===taskId):undefined;
    const ready=tasks.find(x=>x.state==='ready'&&(x.dependsOn??[]).every((d:string)=>SETTLED.includes(tasks.find(y=>y.id===d)?.state)));
    if(tasks.length&&tasks.every(x=>SETTLED.includes(x.state)))return 'Your move: the plan is complete. Give the owner the final account from `./director report`.';
    if(e?.type==='needs_owner'||(t&&['awaiting_owner','blocked_external','delivery_unknown'].includes(t.state)))return 'Your move: this needs recovery or the owner. `./director report` names the exit; ask the owner one concrete question with the evidence.';
    if(t?.state==='reported_done'&&t.checkEvidence)return `Your move: read \`./director brief --task ${t.id}\`, judge the evidence against the goal, then request the independent review with \`./director verify --task ${t.id}\`.`;
    const runs=this.runs();
    if(runs?.short&&t&&['needs_fix','ready','reported_done'].includes(t.state))return `Your move: the run limit cannot cover what is left (${runs.left} of ${runs.max} runs left, at least ${runs.needed} needed). Tell the owner now, with exactly these exits and no other: (1) spend the remaining runs in order, then \`./director abandon --reason "..."\` and a new plan for what is left; (2) \`./director abandon --reason "..."\` now and a new plan.${t.state==='needs_fix'&&!this.unacceptable(t,{source:false})?` (3) if the owner takes ${t.id} as it is, with the reviewer's finding on record: \`./director accept --task ${t.id} --reason "<their words>"\`; what depends on it can then start.`:' \`accept\` does not apply to this state.'}`;
    if(t?.state==='needs_fix')return `Your move: read \`./director brief --task ${t.id}\`, then write the repair in your own words to a file and send it with \`./director dispatch --task ${t.id} --direction-file <file>\`.`;
    if(ready)return `Your move: ${t?.state==='verified_done'?`${t.id} is verified. `:t?.state==='accepted'?`${t.id} is accepted by the owner with the reviewer's finding on record. `:''}read \`./director brief --task ${t?.id??ready.id}\`, then start the next task with what you learned, written to a file: \`./director dispatch --task ${ready.id} --direction-file <file>\`.`;
    return 'Your move: nothing to start yet; `./director report` shows what is in flight.';
  }
  /** One reminder when a leading manager has had a decision in front of it for too long with nothing in flight. */
  nudgeIdleManager(hash:string){
    const tasks=this.currentTasks();if(!tasks.length||tasks.every(t=>CLOSED.includes(t.state)))return;
    if(this.all('attempt').some(a=>UNSETTLED.includes(a.state))||this.all('check-job').some(j=>['prepared','started'].includes(j.state))){this.put('stall','idle',{key:null});return;}
    const waiting=tasks.find(t=>(t.state==='reported_done'&&t.checkEvidence)||t.state==='needs_fix')??tasks.find(t=>t.state==='ready'&&(t.dependsOn??[]).every((d:string)=>SETTLED.includes(tasks.find(y=>y.id===d)?.state)));
    if(!waiting)return;
    const key=`${hash}:${this.all('attempt').length}:${tasks.map(t=>t.state).join(',')}`,old=this.get('stall','idle'),since=old?.key===key?old.since:this.now();
    this.put('stall','idle',{key,since});
    if(this.now()-since>=this.idleMs)this.eventOnce(`manager-idle:${key}`,{taskId:waiting.id,type:'manager_idle',reason:'manager_idle'});
  }
  /** Everything recorded about one task, so a manager (or its replacement) judges from the record and not from chat memory. */
  brief(id:string):any{
    const t=this.task(id),ex=this.get('attempt',t.executionId),rv=this.get('attempt',t.reviewId),e=this.get('evidence',t.checkEvidence),tail=(v:any)=>String(v??'').slice(-600);
    return {task:{id:t.id,goal:t.goal,criteria:t.criteria,dependsOn:t.dependsOn??[],state:t.state,reason:t.reason??null,detail:t.detail??null,repairs:t.repairs,findings:t.findings??null},
      execution:ex?{attemptId:ex.id,session:ex.threadId,state:ex.state,outcome:ex.outcome??null,direction:ex.direction??null,summary:clip(t.workerResult?.summary,3000)||null,responses:executorResponses(t.workerResult),changedFiles:t.changedFiles??null,reportCheck:t.reportCheck??null}:null,
      checks:e?{passed:e.passed,sourceHash:e.sourceHash,results:e.results.map((r:any)=>({id:r.id,exitCode:r.exitCode,timedOut:!!r.timedOut,spawnError:r.spawnError??null,output:tail(r.stderr||r.stdout)}))}:null,
      review:rv&&t.lastReview?.attemptId===rv.id?{attemptId:rv.id,session:rv.threadId,direction:rv.direction??null,...t.lastReview}:rv?{attemptId:rv.id,session:rv.threadId,state:rv.state,direction:rv.direction??null,status:null}:null,
      team:(()=>{const m=this.teamFor(id);return m.subagents||m.session?{...(m.subagents?{how:m.subagents.text,...(m.subagents.target?{target:m.subagents.target}:{})}:{}),...(m.session?{session:m.session}:{})}:null})(),
      verification:t.verification??null,acceptance:t.acceptance??null,ownerMayAccept:['needs_fix','awaiting_owner'].includes(t.state)?this.unacceptable(t,{source:false})===null:false,advisories:t.advisories??[],runs:this.runs(),next:this.nextStep(id)};
  }
  /** The manager chose another model for a session (in T3). Record what T3 now reports; the plan's allowed list still applies at dispatch. */
  syncSessionModel(threadId:string,model:string|undefined){this.tx(()=>{const s=this.get('session',threadId);if(!s)throw new Error('unknown session');
    if(this.all('attempt').some(a=>UNSETTLED.includes(a.state)&&a.threadId===threadId))throw new Error('this session has a run in flight; settle it first');
    this.put('session',threadId,{...s,model});this.event('session_model_changed',{threadId,from:s.model??null,to:model??null});});}
  /** The folder this instance was created in. A copied manager folder is a second driver of the same project, not a new manager. */
  setHome(dir:string){this.put('meta','home',{dir:realpathSync(dir)});}
  home():string|null{return this.get('meta','home')?.dir??null;}
  status(): any { return { binding:this.get('binding'), control:this.get('control'), plan:this.get('plan'), team:this.team(),
    sessions:this.all('session'),tasks:this.currentTasks(),attempts:this.all('attempt'),
    outbox:this.all('outbox'),inbox:this.all('inbox'),evidence:this.all('evidence'),checkJobs:this.all('check-job'),events:this.all('event') }; }
}
