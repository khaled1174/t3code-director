// v0.17.0: the interface. A local page that only reads: every manager the owner names, what waits for the owner, what runs, where the
// time went. This file reads and shapes the records, serves the page on 127.0.0.1 and writes the snapshot; the page itself is src/view/.
// Nothing here writes a record, takes the lease, calls T3, runs a project's command or reads a project's files (docs/DESIGN-0.17.0.md).
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse, Server } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { Director, SETTLED, CLOSED, LOADED_VERSION, packageVersion, upgradingMark, managerFolder } from './director.ts';
import { exitHint } from './tell.ts';

export const DEFAULT_PORT = 4317;
/** How much of a run's prompt the page may carry; the rest is counted, never sent. */
export const PROMPT_MAX = 6000;
const HERE = join(dirname(fileURLToPath(import.meta.url)), 'view');
const UNSETTLED = ['prepared', 'unknown', 'running'];
const STOPPED = ['awaiting_owner', 'blocked_external', 'delivery_unknown'];

// ---------------------------------------------------------------------------------------------------------------------------------------
// Reading. A record can be 110 MB: `evidence` and `manifest` rows hold the project's file list and `attempt` rows the whole prompt, so the
// big kinds are never parsed whole. SQLite picks the fields (json_extract, json_remove) and JavaScript parses only what the page shows.
// ---------------------------------------------------------------------------------------------------------------------------------------
const pick = (...f: string[]) => `json_object(${f.map(k => `'${k}',json_extract(value,'$.${k}')`).join(',')})`;
const LEAN: Record<string, string> = {
  task: "json_remove(value,'$.protectedBaseline','$.protectedChanged','$.skills')",
  attempt: "json_remove(value,'$.prompt','$.marker','$.map','$.before','$.history','$.kids','$.git','$.quiet')",
  evidence: pick('id', 'taskId', 'attemptId', 'passed', 'sourceHash'),
  'check-job': pick('id', 'taskId', 'attemptId', 'planHash', 'state'),
  // Never read: the file lists, the copies of the prompts, and the owner's notification command and topic.
  manifest: "'null'",
  outbox: "'null'",
  'owner-notify': "'null'"
};
/** The engine, opened to read, with the big kinds cut down before they are parsed. Its own answers (acceptOffer, runs, chain) stay its own. */
export class Reader extends Director {
  constructor(target: string) {
    super(target, { readOnly: true });
  }
  get(kind: string, id = 'main'): any {
    const r = this.db.prepare(`SELECT ${LEAN[kind] ?? 'value'} v FROM records WHERE kind=? AND id=?`).get(kind, id);
    return r ? JSON.parse(String(r.v)) : null;
  }
  all(kind: string): any[] {
    return this.db
      .prepare(`SELECT ${LEAN[kind] ?? 'value'} v FROM records WHERE kind=? ORDER BY rowid`)
      .all(kind)
      .map(r => JSON.parse(String(r.v)))
      .filter(x => x !== null);
  }
  tasksOf(hash: string): any[] {
    return this.db
      .prepare(`SELECT ${LEAN.task} v FROM records WHERE kind='task' AND id >= ? AND id < ? ORDER BY rowid`)
      .all(hash + ':', hash + ';')
      .map(r => JSON.parse(String(r.v)));
  }
  currentTasks() {
    const h = this.get('plan')?.hash;
    return h ? this.tasksOf(h) : [];
  }
  /** Rows of one kind as the named fields only (one JSON parse in SQLite per row, one small array in JavaScript). */
  rows(kind: string, fields: string[], where = '', ...args: any[]): any[] {
    return this.db
      .prepare(
        `SELECT json_extract(value,${fields.map(f => `'$.${f}'`).join(',')}) v FROM records WHERE kind=? ${where} ORDER BY rowid`
      )
      .all(kind, ...args)
      .map(r => {
        const a = fields.length === 1 ? [r.v] : JSON.parse(String(r.v)),
          o: any = {};
        fields.forEach(
          (f, i) =>
            (o[f.replace(/\./g, '_')] = fields.length === 1 && typeof a[i] === 'string' ? jsonMaybe(a[i]) : a[i])
        );
        return o;
      });
  }
}
const jsonMaybe = (s: string) => {
  if (!/^[[{]/.test(s)) return s;
  try {
    return JSON.parse(s);
  } catch {
    return s;
  }
};

const ms = (iso: unknown): number | null => {
  const n = typeof iso === 'string' ? Date.parse(iso) : NaN;
  return Number.isFinite(n) ? n : null;
};
const str = (v: unknown, n: number): string | null =>
  typeof v === 'string' && v ? (v.length > n ? v.slice(0, n) : v) : null;
/** A text with a bound: what is shown, and how many characters were left out. */
const cut = (v: unknown, n: number): { text: string; left: number } | null =>
  typeof v === 'string' && v ? { text: v.slice(0, n), left: Math.max(0, v.length - n) } : null;
const list = (v: unknown, n: number, each = 300): string[] =>
  Array.isArray(v)
    ? v
        .filter(x => typeof x === 'string')
        .slice(0, n)
        .map(x => x.slice(0, each))
    : [];
const short = (h: unknown) => (typeof h === 'string' ? h.slice(0, 12) : null);
const tail = (id: unknown) => (typeof id === 'string' ? id.slice(-8) : null);

// ---------------------------------------------------------------------------------------------------------------------------------------
// One manager's record: found, opened without writing, and watched for a change.
// ---------------------------------------------------------------------------------------------------------------------------------------
export type Problem = { state: 'missing' | 'locked' | 'unreadable' | 'copy' | 'empty'; text: string };
export type Project = {
  slug: string;
  file: string;
  folder: string;
  reader: Reader | null;
  mode: 'shared' | 'still' | null;
  sig: string;
  /** What was opened: the file itself, and for a `still` record its size and time. An immutable connection answers from what it read once. */
  opened: string;
  problem: Problem | null;
  cache: Map<string, any>;
  trust: boolean;
};
/** Where a manager keeps its record: FOLDER/instance/state.sqlite, FOLDER/state.sqlite, or the file itself. */
export function locate(path: string): string {
  const p = resolve(path);
  if (/\.sqlite$/.test(p)) return p;
  const inInstance = join(p, 'instance', 'state.sqlite');
  return existsSync(inInstance) || !existsSync(join(p, 'state.sqlite')) ? inInstance : join(p, 'state.sqlite');
}
export function projectsOf(files: string[], o: { trust?: boolean } = {}): Project[] {
  const seen = new Map<string, number>(),
    out: Project[] = [];
  for (const f of files) {
    const file = locate(f);
    if (out.some(p => p.file === file || real(p.file) === real(file))) continue;
    const folder = managerFolder(file),
      base =
        basename(folder)
          .replace(/[^\p{L}\p{N}._-]+/gu, '-')
          .replace(/^-+|-+$/g, '') || 'manager',
      n = (seen.get(base) ?? 0) + 1;
    seen.set(base, n);
    out.push({
      slug: n > 1 ? `${base}-${n}` : base,
      file,
      folder,
      reader: null,
      mode: null,
      sig: '',
      opened: '',
      problem: null,
      cache: new Map(),
      trust: !!o.trust
    });
  }
  return out;
}
const stat = (f: string) => {
  try {
    const s = statSync(f);
    return `${s.ino}:${s.size}:${s.mtimeMs}`;
  } catch {
    return '';
  }
};
const inodeOf = (f: string) => {
  try {
    return statSync(f).ino;
  } catch {
    return -1;
  }
};
const sizeOf = (f: string) => {
  try {
    return statSync(f).size;
  } catch {
    return -1;
  }
};
/**
 * Opens the record without creating a file beside it. A read-only connection to a record in WAL mode creates `-shm` and `-wal` when they
 * are not there. So: when both are there (someone has the record open, or left them), it is opened as any reader, and `PRAGMA
 * data_version` on that connection says when it changed. When they are not, nobody is writing, and it is opened `immutable` (no lock, no
 * file); the file's size and time say when it changed, and a `-wal` that appears means a writer came: it is then opened again the first way.
 */
function open(p: Project): void {
  close(p);
  if (!existsSync(p.file)) {
    p.problem = { state: 'missing', text: 'لا يوجد سجل في هذا المجلد' };
    return;
  }
  const wal = sizeOf(p.file + '-wal'),
    shm = sizeOf(p.file + '-shm');
  // Taken before the record is opened: a write that lands between the two is seen as a change at the next look, never missed.
  p.opened = wal >= 0 && shm >= 0 ? String(inodeOf(p.file)) : stat(p.file);
  try {
    if (wal > 0 && shm < 0) {
      p.problem = {
        state: 'unreadable',
        text: 'في السجل كتابة لم تكتمل، وقراءته الآن تكتب ملفًا بجواره. الواجهة لا تكتب: يصلحه أول أمر يشغّله المدير'
      };
      return;
    }
    const shared = wal >= 0 && shm >= 0;
    p.reader = new Reader(shared ? p.file : pathToFileURL(p.file).href + '?immutable=1');
    p.reader.file = p.file;
    p.mode = shared ? 'shared' : 'still';
    if (!p.reader.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='records'").get()) {
      close(p);
      p.problem = { state: 'empty', text: 'الملف ليس سجل مدير (لا جدول سجلات فيه)' };
      return;
    }
    if (!p.reader.get('binding')) {
      close(p);
      p.problem = { state: 'empty', text: 'السجل لم يُربط بمشروع بعد' };
      return;
    }
    const copy = p.trust ? null : copyProblem(p.reader, p.file);
    if (copy) {
      close(p);
      p.problem = { state: 'copy', text: copy };
      return;
    }
    p.problem = null;
  } catch (e: any) {
    broken(p, e);
  }
}
/** A record that opened and cannot be read further (a damaged page, a row that is no JSON): this project says so, and the others still show. */
function broken(p: Project, e: any) {
  close(p);
  p.cache.clear();
  p.problem = /locked|busy/i.test(String(e?.message))
    ? { state: 'locked', text: 'السجل مقفل الآن (عملية أخرى تكتب فيه)؛ تُعاد القراءة تلقائيًا' }
    : { state: 'unreadable', text: `تعذّرت قراءة السجل: ${String(e?.message ?? e).slice(0, 200)}` };
}
function close(p: Project) {
  try {
    p.reader?.close();
  } catch {}
  p.reader = null;
  p.mode = null;
}
/** The commands refuse a copied manager folder; so does the page, by the same rule (src/cli.ts), without writing the home it infers. */
function copyProblem(d: Reader, file: string): string | null {
  const here = realpathSync(dirname(file)),
    born = d.home(),
    mw = d.get('binding')?.manager?.workspace;
  if (!born)
    return mw && (here === mw || here === join(mw, 'instance'))
      ? null
      : 'سجل قديم لا يُعرف مجلده الأصلي؛ لا يُعرض حتى يثبّته المالك (rehome)';
  return born === here ? null : 'هذا المجلد نسخة من مجلد مدير آخر، والنسخة ليست مديرًا جديدًا؛ لا تُعرض';
}
function relayOf(file: string): { pid: number; startedAt: string | null; by: string; alive: boolean } | null {
  let r: any;
  try {
    r = JSON.parse(readFileSync(join(dirname(file), 'relay.json'), 'utf8'));
  } catch {
    return null;
  }
  if (!Number.isInteger(r?.pid)) return null;
  let alive = true;
  try {
    process.kill(r.pid, 0);
  } catch (e: any) {
    alive = e?.code === 'EPERM';
  }
  return {
    pid: r.pid,
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : null,
    by: r.by === 'launchd' ? 'launchd' : 'session',
    alive
  };
}
/** Looks once: opens what is not open, and says whether anything changed since the last look. An unchanged record costs one PRAGMA and three stats. */
export function refresh(p: Project): boolean {
  const before = p.sig;
  if (p.reader && p.mode === 'still' && sizeOf(p.file + '-wal') >= 0 && sizeOf(p.file + '-shm') >= 0) close(p);
  if (p.reader && p.opened !== (p.mode === 'shared' ? String(inodeOf(p.file)) : stat(p.file))) close(p);
  if (!p.reader) open(p);
  let data = '';
  if (p.reader)
    try {
      data =
        p.mode === 'shared'
          ? `${p.opened}:${p.reader.db.prepare('PRAGMA data_version').get()?.data_version}`
          : p.opened;
    } catch {
      open(p);
    }
  const relay = relayOf(p.file);
  p.sig = [
    p.mode,
    data,
    p.problem?.state ?? '',
    stat(join(dirname(p.file), 'relay.json')),
    relay?.alive ?? '',
    upgradingMark()?.target ?? '',
    packageVersion()
  ].join('|');
  if (p.sig !== before) p.cache.clear();
  return p.sig !== before;
}
/** One shaping, kept until the record changes. A record that is locked at that moment keeps what was last read and says so. */
function cached<T>(p: Project, key: string, make: (d: Reader) => T): T {
  if (p.cache.has(key)) return p.cache.get(key);
  const v = make(p.reader!);
  p.cache.set(key, v);
  return v;
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// The record, read once per change into what every screen shapes from.
// ---------------------------------------------------------------------------------------------------------------------------------------
type Base = ReturnType<typeof readBase>;
function readBase(d: Reader, file: string) {
  const binding = d.get('binding'),
    control = d.get('control') ?? {},
    plan = d.get('plan'),
    events: any[] = d.all('event').sort((a, b) => String(a.time).localeCompare(String(b.time))),
    inbox: any[] = d.all('inbox').sort((a, b) => String(a.time).localeCompare(String(b.time))),
    attempts = d
      .rows('attempt', [
        'id',
        'planHash',
        'taskId',
        'kind',
        'state',
        'outcome',
        'createdAt',
        'writers.at',
        'writers.state',
        'threadId',
        'access',
        'uncounted',
        'resolution.as',
        'resolution.basis',
        'amendedFrom'
      ])
      .map(a => ({ ...a, hasAccess: false })),
    history = d
      .rows('plan-history', ['title', 'amends', 'stage', 'maxRuns', 'maxRepairs', 'delivery'])
      .map((h, i) => ({ ...h, hash: '' })),
    ids = d.db.prepare("SELECT id FROM records WHERE kind='plan-history' ORDER BY rowid").all();
  history.forEach((h, i) => (h.hash = String(ids[i].id)));
  // 0.14 records `access` on an attempt; a record that never did has the key nowhere, and the page then says nothing of it.
  const accessKnown = !!d.db
    .prepare("SELECT 1 FROM records WHERE kind='attempt' AND json_type(value,'$.access') IS NOT NULL LIMIT 1")
    .get();
  const sessions = d.all('session'),
    roleOf = new Map<string, any>(sessions.map(s => [s.threadId, s]));
  // The end of a run as the engine saw it: `writers.at` (0.13.x), else the first result the engine recorded for it (older records).
  const firstResult = new Map<string, string>();
  for (const e of inbox)
    if (e.attemptId && !firstResult.has(e.attemptId) && typeof e.time === 'string')
      firstResult.set(e.attemptId, e.time);
  for (const a of attempts) {
    a.end = UNSETTLED.includes(a.state) ? null : (a.writers_at ?? firstResult.get(a.id) ?? null);
    a.endBy = UNSETTLED.includes(a.state) ? null : a.writers_at ? 'gate' : firstResult.has(a.id) ? 'result' : null;
  }
  // Where the relay was not watching. A relay found dead (relay_died) was alive at the last send before it was found, since every send
  // makes sure of it: it died somewhere between that send and the moment it was found. A run whose end the engine saw in that stretch may
  // have ended long before.
  const sends = attempts.map(a => ms(a.createdAt)).filter((x): x is number => x !== null),
    blind = events
      .filter(e => e.type === 'relay_died' && ms(e.foundAt) !== null)
      .map(e => {
        const to = ms(e.foundAt)!,
          started = ms(e.startedAt),
          last = Math.max(
            started ?? -Infinity,
            ...sends.filter(s => s < to - 1000 && (started === null || s >= started))
          );
        return {
          pid: e.pid ?? null,
          startedAt: e.startedAt ?? null,
          foundAt: e.foundAt,
          from: Number.isFinite(last) ? last : null,
          to
        };
      });
  for (const a of attempts) {
    const e = ms(a.end);
    a.unwatched = e === null ? null : (blind.find(b => b.from !== null && e > b.from && e <= b.to + 5000) ?? null);
  }
  return {
    file,
    binding,
    control,
    plan,
    events,
    inbox,
    attempts,
    history,
    sessions,
    roleOf,
    blind,
    accessKnown,
    relay: relayOf(file)
  };
}
const base = (p: Project) => cached(p, 'base', d => readBase(d, p.file));

/** A plan as the owner knows it: the one approved first and everything added to it since, under one key. */
type PlanRow = {
  key: string;
  root: string;
  tip: string;
  chain: string[];
  title: string | null;
  stage: any;
  maxRuns: number | null;
  maxRepairs: number | null;
  delivery: any;
  current: boolean;
  prepared: string | null;
  approved: { at: string; via: string | null; said: string | null } | null;
  amendments: any[];
  completed: string | null;
  abandoned: { at: string; reason: string | null } | null;
  state: 'draft' | 'running' | 'paused' | 'complete' | 'abandoned' | 'replaced';
  from: number | null;
  to: number | null;
  open: boolean;
};
/** An approval as it was recorded. One taken under the mandate is the mandate's: it carries no words of the owner, whatever the event holds. */
const approval = (e: any) => ({
  at: e.time,
  via: str(e.via, 20),
  said: e.via === 'mandate' ? null : str(e.ownerSaid, 600)
});
function plansOf(b: Base): PlanRow[] {
  const amended = new Set(b.history.map(h => h.amends).filter(Boolean)),
    byHash = new Map(b.history.map(h => [h.hash, h])),
    evOf = (type: string, hash: string) =>
      b.events.filter(e => e.type === type && (e.hash ?? e.planHash ?? e.plan) === hash),
    out: PlanRow[] = [];
  const tips = b.history.filter(h => !amended.has(h.hash));
  if (b.plan && !byHash.has(b.plan.hash)) {
    const s = b.plan.spec ?? {};
    tips.push({ ...s, hash: b.plan.hash, amends: s.amends ?? null });
    byHash.set(b.plan.hash, tips.at(-1));
  }
  for (const t of tips) {
    const chain: string[] = [];
    for (let h = t.hash; h && !chain.includes(h); h = byHash.get(h)?.amends) chain.push(h);
    const root = chain.at(-1)!,
      current = b.plan?.hash === t.hash,
      ap = evOf('plan_approved', root)[0],
      // A draft that was replaced before any approval is not a plan the owner knows.
      approved = ap ? approval(ap) : null;
    if (!approved && !current) continue;
    const prepared = evOf('plan_prepared', root).at(-1)?.time ?? null,
      amendments = chain
        .slice(0, -1)
        .reverse()
        .map(h => {
          const a = evOf('plan_approved', h)[0],
            pr = evOf('amendment_prepared', h).at(-1);
          return {
            hash: short(h),
            prepared: pr?.time ?? null,
            added: list(pr?.added, 30, 60),
            approved: a ? approval(a) : null
          };
        }),
      lastApproval = Math.max(...[approved?.at, ...amendments.map(a => a.approved?.at)].map(x => ms(x) ?? -Infinity)),
      done = b.inbox
        .filter(e => e.type === 'plan_complete' && chain.includes(e.planHash) && (ms(e.time) ?? 0) >= lastApproval)
        .at(-1),
      ab = chain.flatMap(h => evOf('plan_abandoned', h)).at(-1),
      mine = b.attempts.filter(a => chain.includes(a.planHash)),
      times = [
        ms(prepared),
        ms(approved?.at),
        ...mine.flatMap(a => [ms(a.createdAt), ms(a.end)]),
        ms(done?.time),
        ms(ab?.time)
      ].filter((x): x is number => x !== null),
      state: PlanRow['state'] = ab
        ? 'abandoned'
        : !approved
          ? 'draft'
          : done
            ? 'complete'
            : !current
              ? 'replaced'
              : b.control.paused
                ? 'paused'
                : 'running',
      open = current && (state === 'running' || state === 'paused' || state === 'draft');
    out.push({
      key: root.slice(0, 12),
      root,
      tip: t.hash,
      chain,
      title: str(t.title, 300),
      stage:
        t.stage && typeof t.stage === 'object' ? { id: str(t.stage.id, 40), closes: str(t.stage.closes, 600) } : null,
      maxRuns: typeof t.maxRuns === 'number' ? t.maxRuns : null,
      maxRepairs: typeof t.maxRepairs === 'number' ? t.maxRepairs : null,
      delivery: t.delivery ? { mode: str(t.delivery.mode, 20), base: str(t.delivery.base, 100) } : null,
      current,
      prepared,
      approved,
      amendments,
      completed: done?.time ?? null,
      abandoned: ab ? { at: ab.time, reason: str(ab.reason, 600) } : null,
      state,
      from: times.length ? Math.min(...times) : null,
      to: open ? null : times.length ? Math.max(...times) : null,
      open
    });
  }
  return out.sort((x, y) => (x.from ?? Infinity) - (y.from ?? Infinity));
}
const plans = (p: Project) => cached(p, 'plans', () => plansOf(base(p)));

// ---------------------------------------------------------------------------------------------------------------------------------------
// Time. Real times only: an interval is two recorded moments. Waiting is named for what it waited for only where the record shows it.
// ---------------------------------------------------------------------------------------------------------------------------------------
export type Span = { a: number; b: number | null; cat: string; why?: string; ref?: string };
/** Why the owner was waited for, as intervals: a plan or an addition shown and not approved, a stop that is the owner's, a pause. */
function ownerWaits(b: Base, pl: PlanRow): Span[] {
  const out: Span[] = [],
    inChain = (h: unknown) => typeof h === 'string' && pl.chain.includes(h);
  if (pl.prepared)
    out.push({ a: ms(pl.prepared)!, b: ms(pl.approved?.at) ?? ms(pl.abandoned?.at), cat: 'owner', why: 'plan' });
  for (const a of pl.amendments)
    if (a.prepared)
      out.push({ a: ms(a.prepared)!, b: ms(a.approved?.at) ?? ms(pl.abandoned?.at), cat: 'owner', why: 'amendment' });
  // A stop for the owner ends at the next thing recorded for that task: the owner's decision, a new send, or the plan's end.
  const acts = b.events.filter(e =>
      [
        'owner_accepted_findings',
        'owner_accepted',
        'owner_resolution',
        'retry_requested',
        'delivery_unblocked',
        'runs_spend_chosen'
      ].includes(e.type)
    ),
    mine = b.attempts.filter(a => inChain(a.planHash));
  for (const e of b.inbox.filter(e => ['needs_owner', 'awaiting_owner'].includes(e.type) && inChain(e.planHash))) {
    const a = ms(e.time);
    if (a === null) continue;
    const ends = [
      ...acts
        .filter(x => (!e.taskId || !x.taskId || x.taskId === e.taskId) && (ms(x.time) ?? 0) > a)
        .map(x => ms(x.time)!),
      ...mine
        .filter(x => (!e.taskId || x.taskId === e.taskId) && (ms(x.createdAt) ?? 0) > a)
        .map(x => ms(x.createdAt)!),
      ...pl.amendments.map(x => ms(x.approved?.at)).filter((x): x is number => x !== null && x > a),
      ...[ms(pl.completed), ms(pl.abandoned?.at)].filter((x): x is number => x !== null && x > a)
    ];
    out.push({
      a,
      b: ends.length ? Math.min(...ends) : pl.open ? null : (pl.to ?? a),
      cat: 'owner',
      why: 'stop',
      ref: str(e.taskId, 60) ?? undefined
    });
  }
  let paused: number | null = null;
  for (const e of b.events)
    if (pl.from !== null && (ms(e.time) ?? 0) >= pl.from && (pl.to === null || (ms(e.time) ?? 0) <= pl.to)) {
      if (e.type === 'paused') paused = ms(e.time);
      if (e.type === 'resumed' && paused !== null)
        (out.push({ a: paused, b: ms(e.time), cat: 'owner', why: 'paused' }), (paused = null));
    }
  if (paused !== null && pl.open && b.control.paused) out.push({ a: paused, b: null, cat: 'owner', why: 'paused' });
  return out;
}
/** The machine checks of a run: from the engine recording the report to the engine recording the evidence. */
function checkSpans(b: Base, pl: PlanRow): { a: number; b: number; attemptId: string; taskId: string | null }[] {
  const out: { a: number; b: number; attemptId: string; taskId: string | null }[] = [];
  for (const at of b.attempts.filter(a => a.kind === 'execute' && pl.chain.includes(a.planHash))) {
    const rep = b.inbox.find(e => e.attemptId === at.id && e.type === 'reported_done'),
      ev = b.inbox.find(e => e.attemptId === at.id && e.type === 'evidence_ready');
    if (ms(rep?.time) !== null && ms(ev?.time) !== null)
      out.push({ a: ms(rep.time)!, b: ms(ev.time)!, attemptId: at.id, taskId: at.taskId ?? null });
  }
  return out;
}
const RANK = ['work', 'unwatched', 'checks', 'owner', 'other'];
/**
 * Where the time of one plan went, as stretches in order. At each moment the first that holds: an agent was running; a run whose end the
 * relay was not there to see; the machine checks ran; the owner was waited for (and why); otherwise "other" (the record does not say).
 */
export function split(
  spans: Span[],
  from: number,
  to: number
): { segs: [number, number, string][]; totals: Record<string, number> } {
  const cl = spans.map(s => ({ ...s, a: Math.max(from, s.a), b: Math.min(to, s.b ?? to) })).filter(s => s.b > s.a),
    cuts = [...new Set([from, to, ...cl.flatMap(s => [s.a, s.b])])].sort((x, y) => x - y),
    segs: [number, number, string][] = [],
    totals: Record<string, number> = {};
  for (let i = 0; i + 1 < cuts.length; i++) {
    const a = cuts[i],
      b = cuts[i + 1],
      here = cl.filter(s => s.a <= a && s.b >= b).sort((x, y) => RANK.indexOf(x.cat) - RANK.indexOf(y.cat))[0],
      cat = here ? (here.cat === 'owner' ? `owner:${here.why}` : here.cat) : 'other',
      last = segs.at(-1);
    if (last && last[2] === cat) last[1] = b;
    else segs.push([a, b, cat]);
    totals[cat] = (totals[cat] ?? 0) + (b - a);
  }
  return { segs, totals };
}
function planSpans(b: Base, pl: PlanRow): Span[] {
  const runs: Span[] = b.attempts
    .filter(a => pl.chain.includes(a.planHash) && ms(a.createdAt) !== null && a.outcome !== 'not_sent')
    .map(a => ({
      a: ms(a.createdAt)!,
      b: ms(a.end) ?? (UNSETTLED.includes(a.state) ? null : ms(a.createdAt)),
      cat: a.unwatched ? 'unwatched' : 'work'
    }));
  return [...runs, ...checkSpans(b, pl).map(c => ({ a: c.a, b: c.b, cat: 'checks' })), ...ownerWaits(b, pl)];
}
function planSplit(b: Base, pl: PlanRow, now: number) {
  if (pl.from === null) return null;
  const to = pl.to ?? now,
    s = split(planSpans(b, pl), pl.from, Math.max(to, pl.from));
  return { from: pl.from, to, open: pl.open, ...s };
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// What waits for the owner. He acts on it, so each line is taken from the record in force and the engine's own answers, never from a guess.
// ---------------------------------------------------------------------------------------------------------------------------------------
/** An address from the record is a link only when it is a web address. */
const webUrl = (u: unknown) => (/^https?:\/\//i.test(String(u ?? '')) ? str(u, 300) : null);
export type Wait = {
  kind: string;
  tier: 'owner' | 'manager';
  title: string;
  /** A text from the record (an agent's words, a title): shown as text, direction worked out by the page. */
  body?: string | null;
  since: string | null;
  say: string[];
  /** The engine's own exit for it (the table EXIT), as the report prints it. */
  exit?: string | null;
  taskId?: string;
  planKey?: string;
};
const WHY: Record<string, string> = {
  repair_limit: 'استنفدت إصلاحاتها وما زالت للمراجع ملاحظة مانعة',
  run_limit: 'بلغت الخطة حدّ التشغيلات المسموح',
  source_drift: 'تغيّرت ملفات المشروع أثناء المراجعة',
  protected_changed: 'تغيّر ملف محمي',
  git_changed: 'المنفّذ غيّر Git والمطلوب ألا يمسّه',
  input_required: 'وكيل يسأل داخل جلسته في T3 وينتظر جوابك',
  team_unavailable: 'وكيل أو موديل اخترته غير متاح للمنسّق',
  quota: 'انتهت حصة الوكيل',
  external: 'عائق خارجي',
  transport_unavailable: 'T3 غير متاح',
  provider_error: 'خطأ من مزوّد الموديل',
  delivery_unknown: 'لم يثبت أن الطلب وصل إلى الجلسة',
  newer_or_missing_run: 'لم يثبت للمحرك ما جرى للتشغيل',
  run_unknown: 'لم يثبت للمحرك ما جرى للتشغيل',
  idle_without_result: 'انتهى التشغيل بلا نتيجة مقروءة',
  ended_without_result: 'انتهى دور المنسّق بلا تقرير',
  subagents_unknown: 'لم يثبت أن أحدًا لم يعد يكتب في المشروع',
  review_inconclusive: 'المراجع لم يستطع أن يحكم',
  check_environment: 'بيئة الفحص الآلي معطلة',
  check_interrupted: 'انقطع الفحص الآلي',
  unrecognized_status: 'T3 يعرض حالة لا يعرفها المحرك',
  delivery_blocked: 'التسليم متوقف',
  cancelled: 'أُلغي التشغيل قبل أن ينتهي',
  invalid_result: 'رد الوكيل ليس بالصيغة المطلوبة',
  invalid_or_failed_result: 'رد الوكيل ليس بالصيغة المطلوبة، أو فشل تشغيله',
  run_unavailable: 'لم يستطع المحرك قراءة التشغيل من T3',
  receipt_unavailable: 'لم يستطع المحرك التأكد من وصول الطلب',
  check_process_unresolved: 'لم يثبت أن عملية الفحص الآلي انتهت'
};
/** Reasons the manager moves on first (a retry once the cause is gone); every other stop is the owner's to decide. */
const MANAGER_FIRST = [
  'quota',
  'external',
  'transport_unavailable',
  'provider_error',
  'check_environment',
  'check_interrupted',
  'check_process_unresolved',
  'cancelled',
  'invalid_or_failed_result',
  'invalid_result',
  'run_unavailable',
  'receipt_unavailable',
  'review_inconclusive'
];
/**
 * The state the page says. The engine writes `delivery_unknown` before every send and changes it when T3 answers, so until it has asked the
 * owner (its own notice, after `stallMs`) that state is a send under way, not a stop.
 */
function stateNow(b: Base, t: any): string {
  if (t.state !== 'delivery_unknown') return t.state;
  const last = b.attempts.filter(a => a.taskId === t.id && a.planHash === t.planHash).at(-1);
  return !last || b.inbox.some(e => e.type === 'needs_owner' && e.attemptId === last.id) ? t.state : 'sending';
}
const stopped = (b: Base, t: any) => STOPPED.includes(stateNow(b, t));
function taskWait(d: Reader, b: Base, t: any, planKey: string): Wait {
  const known = Object.hasOwn(WHY, t.reason),
    since =
      b.inbox
        .filter(e => e.taskId === t.id && e.planHash === t.planHash && [...STOPPED, 'needs_owner'].includes(e.type))
        .at(-1)?.time ?? null,
    hint = exitHint(t, d).replace('ID', t.id) || null,
    accept = d.acceptOffer(t),
    // A reason that is not in the engine's table is a worker's own words: a question. The plan may answer it, and then the manager does.
    tier: Wait['tier'] =
      t.state === 'blocked_external' &&
      (MANAGER_FIRST.includes(t.reason) || !known) &&
      !['input_required', 'team_unavailable'].includes(t.reason)
        ? 'manager'
        : 'owner',
    say =
      t.reason === 'repair_limit' || t.reason === 'run_limit'
        ? accept
          ? [
              `«اقبل ${t.id} كما هي» (تبقى ملاحظة المراجع مسجّلة، والفحوص الآلية ناجحة)`,
              '«ألغِ الخطة» لتُكتب خطة جديدة بحدود أو مهمة أضيق'
            ]
          : ['«ألغِ الخطة» لتُكتب خطة جديدة بحدود أو مهمة أضيق']
        : ['source_drift', 'protected_changed', 'git_changed'].includes(t.reason)
          ? [`بعد أن تراجع ما في التفاصيل: «اقبل ${t.id}»`, '«ألغِ الخطة»']
          : t.reason === 'input_required'
            ? ['افتح جلسة الوكيل في T3 وأجب سؤاله هناك؛ العمل يكمل بعدها وحده']
            : t.reason === 'team_unavailable'
              ? ['قل للمدير أي وكيل أو موديل يستخدم بدله']
              : tier === 'manager'
                ? known
                  ? ['الخطوة للمدير: يعيد المحاولة حين يزول السبب. إن طال الوقوف فاسأله']
                  : ['الخطوة للمدير: يجيب إن كانت الخطة تجيب، وإلا ينقل لك السؤال. إن طال الوقوف فاسأله']
                : ['review_inconclusive', 'check_interrupted'].includes(t.reason)
                  ? [`قل للمدير: «أعد المحاولة على ${t.id}»`]
                  : ['اطلب من المدير أن يقرأ الجلسة في T3 ثم احسم معه: انتهى العمل، أو توقف، أو لم يصل'];
  return {
    kind: 'task',
    tier,
    title: `${t.id}: ${(known && WHY[t.reason]) || (t.state === 'delivery_unknown' ? WHY.delivery_unknown : t.state === 'awaiting_owner' ? 'تنتظر قرارك' : 'متوقفة، وهذا ما قاله الوكيل')}`,
    body: known
      ? Array.isArray(t.detail)
        ? list(t.detail, 3, 400).join('\n') || null
        : str(t.detail, 600)
      : str(t.reason, 1200),
    since,
    say,
    exit: hint,
    taskId: t.id,
    planKey
  };
}
function waitsOf(d: Reader, b: Base, all: PlanRow[]): Wait[] {
  const out: Wait[] = [],
    cur = all.find(p => p.current) ?? null,
    lastOf = (type: string, hash?: string) =>
      b.events.filter(e => e.type === type && (!hash || e.hash === hash)).at(-1)?.time ?? null;
  const draft = d.mainPlanDraft();
  if (draft)
    out.push({
      kind: 'main_plan',
      tier: 'owner',
      title: 'خطة رئيسية تنتظر موافقتك',
      body: str(draft.title, 300),
      since: lastOf('main_plan_prepared', draft.hash),
      say: ['«موافق على الخطة الرئيسية»', 'أو قل ما تغيّره في المراحل أو ترتيبها']
    });
  if (b.plan && cur) {
    const tasks = d.currentTasks(),
      approved = b.control.approved === b.plan.hash,
      abandoned =
        tasks.length > 0 && tasks.every(t => CLOSED.includes(t.state)) && tasks.some(t => t.state === 'abandoned');
    if (!approved && !abandoned)
      out.push({
        kind: 'plan',
        tier: 'owner',
        title: 'خطة تنتظر موافقتك',
        body: cur.title,
        // An approval taken back starts a new wait: it is not dated from when the plan was first shown.
        since: [cur.prepared, lastOf('revoked')].filter(Boolean).sort().at(-1) ?? null,
        say: ['«موافق على الخطة»', 'أو قل ما تغيّره فيها'],
        planKey: cur.key
      });
    const am = d.amendment();
    if (am)
      out.push({
        kind: 'amendment',
        tier: 'owner',
        title: `إضافة إلى الخطة تنتظر موافقتك: ${list(am.added, 12, 40).join('، ')}`,
        since: lastOf('amendment_prepared', am.hash),
        say: ['«موافق على الإضافة»', 'أو قل ما تغيّره فيها'],
        planKey: cur.key
      });
    if (approved && b.control.paused && tasks.some(t => !CLOSED.includes(t.state)))
      out.push({
        kind: 'paused',
        tier: 'owner',
        title: 'الخطة متوقفة مؤقتًا، ولا يُرسل شيء حتى تُستأنف',
        since: lastOf('paused'),
        say: ['«استأنف»'],
        planKey: cur.key
      });
    const dl = d.deliveryRecord();
    if (dl?.blocked)
      out.push({
        kind: 'delivery',
        tier: 'owner',
        title: 'التسليم (Git) متوقف، ولم يضِع عمل',
        body: [str(dl.blocked.cause, 80), ...list(dl.blocked.detail, 3, 500)].filter(Boolean).join('\n'),
        since: str(dl.blocked.at, 40),
        say: ['أصلح السبب بيدك، ثم قل للمدير: «أكمل التسليم»'],
        exit: exitHint({ state: 'awaiting_owner', reason: 'delivery_blocked' }),
        planKey: cur.key
      });
    if (approved) {
      for (const t of tasks.filter(t => stopped(b, t) && !(t.reason === 'delivery_blocked' && dl?.blocked)))
        out.push(taskWait(d, b, t, cur.key));
      const runs = d.runs();
      if (runs?.short && tasks.some(t => !CLOSED.includes(t.state)) && (runs.left === 0 || !d.spent())) {
        const c = d.acceptChoice(runs);
        out.push({
          kind: 'runs',
          tier: 'owner',
          title: `التشغيلات الباقية لا تكفي الخطة: الباقي ${runs.left} من ${runs.max}، والمطلوب ${runs.needed}`,
          since: b.inbox.filter(e => e.reason === 'runs_short' && e.planHash === b.plan.hash).at(-1)?.time ?? null,
          say: [
            ...(runs.left > 0 ? ['«اصرف الباقي» (يُرسل ما يكفيه الباقي ثم تقف الخطة)'] : []),
            ...(c ? [`«اقبل ${c.id} كما هي»${c.rest > runs.left ? ' (ويبقى الباقي غير كافٍ بعدها)' : ''}`] : []),
            '«ألغِ الخطة» لتُكتب خطة جديدة بحدّ أعلى'
          ],
          planKey: cur.key
        });
      }
      if (tasks.length && tasks.every(t => SETTLED.includes(t.state)) && !am) {
        const main = d.mainPlan(),
          stage = main?.stages.find((s: any) => s.id === cur.stage?.id),
          pr = dl?.pr,
          merged = String(pr?.state ?? '').toLowerCase() === 'merged',
          say: string[] = [];
        if (dl && webUrl(pr?.url) && !merged)
          say.push(`الدمج قرارك: راجع طلب الدمج ${String(pr.url).slice(0, 200)} وادمجه بيدك`);
        else if (dl && !webUrl(pr?.url) && dl.branch)
          say.push(`الدمج قرارك: العمل على الفرع ${String(dl.branch).slice(0, 120)}، ولا يُدمج شيء إلا بيدك`);
        if (stage && !stage.closed)
          say.push(`إقفال المرحلة ${stage.id} قرارك: إن تحقق شرطها فقل «أقفل المرحلة ${stage.id}»`);
        // With no merge and no stage that is the owner's, a finished plan asks nothing of the owner: the page says that it is finished, and since when.
        if (say.length)
          (say.push('ثم قل للمدير ما التالي'),
            out.push({
              kind: 'complete',
              tier: 'owner',
              title: 'اكتملت الخطة، ولا خطة بعدها',
              body: stage && !stage.closed ? `شرط المرحلة: ${str(stage.exit, 600)}` : null,
              since: cur.completed,
              say,
              planKey: cur.key
            }));
      }
    }
  }
  // 0.15 and 0.16: read when the record has them, and nothing at all is said when it has not.
  const stageOf = (x: any) => (x?.stage != null ? ` (المرحلة ${String(x.stage).slice(0, 40)})` : '');
  for (const q of d.all('question').filter(q => q && !q.answered))
    out.push({
      kind: 'question',
      tier: 'owner',
      title: `سؤال من المدير${stageOf(q)}`,
      body: [str(q.text, 1500), q.recommend ? `توصية المدير: ${str(q.recommend, 800)}` : null]
        .filter(Boolean)
        .join('\n'),
      since: str(q.at, 40),
      say: ['أجب المدير في المحادثة بكلماتك'],
      ...(typeof q.taskId === 'string' ? { taskId: q.taskId.slice(0, 60) } : {})
    });
  for (const r of d.all('review-list').filter(r => r && !r.decided))
    out.push({
      kind: 'review',
      tier: 'owner',
      title: `للمراجعة: ${str(r.taskId, 60) ?? 'مهمة'}${stageOf(r)}${RISK[r.risk] ? `، ${RISK[r.risk]}` : ''}`,
      body: findingText(r.finding),
      since: str(r.at, 40),
      say: ['«أصلِحها» لتُفتح لها مهمة إصلاح', '«أبقِها كما هي»'],
      exit: `list --decide ${String(r.id).slice(0, 60)} --fix|--keep --owner-said "…"`,
      ...(typeof r.taskId === 'string' ? { taskId: r.taskId.slice(0, 60) } : {})
    });
  const m = d.get('mandate');
  if (m?.state === 'suspended')
    out.push({
      kind: 'mandate',
      tier: 'owner',
      title: 'التفويض معلّق، والخطة لا تُرسل شيئًا حتى يعود',
      body: str(m.why, 800),
      since: str(m.at, 40),
      say: ['أعد للجلسات عزلها (أو قل إنها على جهاز خاص بها)، ويكمل العمل وحده']
    });
  for (const x of d.all('decision').filter(x => x && x.outcome === 'owner' && !x.owner && !x.shadow))
    out.push({
      kind: 'decision',
      tier: 'owner',
      title: `خطة لم يُجِزها التفويض${stageOf(x)}، والقرار لك`,
      body: Object.entries(x.criteria ?? {})
        .filter(([, c]: any) => c?.verdict === 'fail')
        .map(([k, c]: any) => `${k}: ${str(c.evidence, 400) ?? ''}`)
        .join('\n'),
      since: str(x.at, 40),
      say: ['«موافق على الخطة»', 'أو قل ما تغيّره فيها']
    });
  return out;
}
const RISK: Record<string, string> = {
  security: 'خطر أمني',
  data_loss: 'خطر فقد بيانات',
  other: 'خطر آخر',
  unsaid: 'الخطر لم يُذكر'
};
const findingText = (f: any): string | null =>
  typeof f === 'string'
    ? str(f, 1500)
    : f && typeof f === 'object'
      ? [str(f.claim, 1000), str(f.evidence, 600)].filter(Boolean).join('\n') || null
      : null;

// ---------------------------------------------------------------------------------------------------------------------------------------
// The screens.
// ---------------------------------------------------------------------------------------------------------------------------------------
const roleName = (b: Base, a: any) => ({
  role: a.kind === 'review' ? 'reviewer' : a.kind === 'execute' ? 'executor' : String(a.kind).slice(0, 20),
  model: str(b.roleOf.get(a.threadId)?.model, 80),
  session: tail(a.threadId)
});
function summary(p: Project, now: number): any {
  const head = {
    slug: p.slug,
    folder: basename(p.folder),
    state: p.problem?.state ?? 'ok',
    problem: p.problem?.text ?? null
  };
  if (!p.reader) return head;
  return cached(p, 'summary', d => {
    const b = base(p),
      all = plans(p),
      cur = all.find(x => x.current) ?? null,
      tasks = cur ? d.tasksOf(cur.tip) : [],
      main = d.mainPlan(),
      at = main ? main.stages.findIndex((s: any) => !s.closed) : -1,
      flying = b.attempts.filter(a => UNSETTLED.includes(a.state) && (!cur || cur.chain.includes(a.planHash))),
      checking = d.all('check-job').filter(j => ['prepared', 'started'].includes(j.state)).length,
      waits = waitsOf(d, b, all),
      unfinished =
        !!cur && b.control.approved === b.plan?.hash && !b.control.paused && tasks.some(t => !CLOSED.includes(t.state)),
      stamps = (x: unknown[]) => (x.filter(v => typeof v === 'string') as string[]).sort().at(-1) ?? null,
      last = stamps([
        ...b.events.map(e => e.time),
        ...b.inbox.map(e => e.time),
        ...b.attempts.flatMap(a => [a.createdAt, a.end])
      ]),
      // The last thing the work itself recorded in this plan: a send, an end, a result, an approval.
      lastWork = cur
        ? stamps([
            ...b.attempts.filter(a => cur.chain.includes(a.planHash)).flatMap(a => [a.createdAt, a.end]),
            ...b.inbox.filter(e => cur.chain.includes(e.planHash)).map(e => e.time),
            cur.approved?.at,
            ...cur.amendments.map(a => a.approved?.at)
          ])
        : null,
      m = d.get('mandate');
    return {
      ...head,
      name: basename(String(b.binding.root ?? '')) || p.slug,
      mode: p.mode,
      stage: main
        ? at < 0
          ? { allClosed: true, of: main.stages.length }
          : {
              index: at + 1,
              of: main.stages.length,
              id: str(main.stages[at].id, 40),
              title: str(main.stages[at].title, 300),
              usable: str(main.stages[at].usable, 600),
              exit: str(main.stages[at].exit, 1000)
            }
        : null,
      plan: cur
        ? {
            key: cur.key,
            title: cur.title,
            state: cur.state,
            stageId: cur.stage?.id ?? null,
            total: tasks.filter(t => t.state !== 'abandoned').length,
            done: tasks.filter(t => t.state === 'verified_done').length,
            accepted: tasks.filter(t => t.state === 'accepted').length,
            split: planSplit(b, cur, now)
          }
        : null,
      running: flying.map(a => ({
        attemptId: a.id,
        taskId: str(a.taskId, 60),
        kind: a.kind,
        since: a.createdAt,
        state: a.state,
        ...roleName(b, a)
      })),
      checking,
      relay: b.relay
        ? {
            state: b.relay.alive ? 'alive' : 'dead',
            pid: b.relay.pid,
            by: b.relay.by,
            startedAt: b.relay.startedAt,
            needed: unfinished
          }
        : { state: 'off', needed: unfinished },
      waits: waits.filter(w => w.tier === 'owner'),
      stops: waits.filter(w => w.tier === 'manager'),
      // An approved plan with open work, nothing in flight and nothing waiting for the owner: time is passing and the record does not say why.
      idle: unfinished && !flying.length && !checking && !waits.length ? { since: lastWork } : null,
      // A plan that ended (complete or abandoned) with none after it: nothing runs, by the record.
      ended:
        cur && ['complete', 'abandoned'].includes(cur.state)
          ? { state: cur.state, since: cur.completed ?? cur.abandoned?.at ?? null }
          : null,
      lastChange: last,
      ...(m
        ? {
            mandate: {
              state: str(m.state, 20),
              at: str(m.at, 40),
              why: str(m.why, 400),
              machineIsolated: !!m.machineIsolated
            }
          }
        : {})
    };
  });
}
export function shapeHome(ps: Project[], now = Date.now()): any {
  const up = upgradingMark(),
    disk = packageVersion();
  return {
    now: new Date(now).toISOString(),
    version: LOADED_VERSION,
    upgrading: up ? { target: up.target } : null,
    // The package on disk is no longer the one this server loaded: it still reads, and says that it is the older page.
    replaced: disk !== LOADED_VERSION ? (disk ?? 'unknown') : null,
    projects: ps.map(p => {
      try {
        return summary(p, now);
      } catch (e) {
        broken(p, e);
        return summary(p, now);
      }
    })
  };
}
function planCard(d: Reader, b: Base, pl: PlanRow, now: number): any {
  const tasks = d.rows('task', ['id', 'state', 'repairs'], 'AND id >= ? AND id < ?', pl.tip + ':', pl.tip + ';'),
    mine = b.attempts.filter(a => pl.chain.includes(a.planHash));
  return {
    key: pl.key,
    title: pl.title,
    state: pl.state,
    current: pl.current,
    stageId: pl.stage?.id ?? null,
    closes: pl.stage?.closes ?? null,
    prepared: pl.prepared,
    approved: pl.approved,
    amendments: pl.amendments.length,
    completed: pl.completed,
    abandoned: pl.abandoned,
    total: tasks.filter(t => t.state !== 'abandoned').length,
    done: tasks.filter(t => t.state === 'verified_done').length,
    accepted: tasks.filter(t => t.state === 'accepted').length,
    dropped: tasks.filter(t => t.state === 'abandoned').length,
    runs: mine.filter(a => a.outcome !== 'not_sent' && !a.uncounted).length,
    maxRuns: pl.maxRuns,
    split: planSplit(b, pl, now)
  };
}
export function shapeProject(p: Project, now = Date.now()): any {
  const head = summary(p, now);
  if (!p.reader) return head;
  return {
    now: new Date(now).toISOString(),
    ...head,
    ...cached(p, 'project', d => {
      const b = base(p),
        all = plans(p),
        main = d.mainPlan(),
        team = d.team(),
        dl = d.deliveryRecord(),
        cards = all.map(pl => planCard(d, b, pl, now));
      return {
        mainPlan: main
          ? {
              title: str(main.title, 300),
              source: str(main.source, 600),
              departures: str(main.departures, 2000),
              stages: main.stages.map((s: any) => ({
                id: str(s.id, 40),
                title: str(s.title, 300),
                usable: str(s.usable, 600),
                exit: str(s.exit, 1000),
                closed: s.closed
                  ? {
                      at: str(s.closed.at, 40),
                      via: str(s.closed.via, 20),
                      said: str(s.closed.said, 600),
                      evidence: str(s.closed.evidence, 2000)
                    }
                  : null,
                plans: all.filter(x => x.stage?.id === s.id).length,
                ...(Array.isArray(s.exitChecks) ? { exitChecks: s.exitChecks.length } : {}),
                ...(s.ownerSees ? { ownerSees: true } : {})
              }))
            }
          : null,
        plans: cards,
        // Between two plans: from the end of one to the next being shown. Named only when the first one completed.
        gaps: all.slice(1).flatMap((pl, i) => {
          const prev = all[i];
          return prev.to !== null && pl.from !== null && pl.from > prev.to
            ? [{ after: prev.key, before: pl.key, a: prev.to, b: pl.from, named: prev.state === 'complete' }]
            : [];
        }),
        team: {
          coordinator: str(team.coordinator, 300),
          reviewer: str(team.reviewer, 300),
          subagents: str(team.subagents?.text, 600)
        },
        sessions: b.sessions.map(s => ({
          session: tail(s.threadId),
          role: str(s.role, 20),
          model: str(s.model, 80),
          active: !!s.active
        })),
        delivery: dl
          ? {
              mode: str(dl.mode, 20),
              branch: str(dl.branch, 200),
              base: str(dl.base, 100),
              state: str(dl.state, 20),
              commits: Object.values(dl.tasks ?? {}).filter((x: any) => x?.commit).length,
              pr: webUrl(dl.pr?.url),
              prState: str(dl.pr?.state, 20)
            }
          : null,
        reviewList: d.all('review-list').map(r => ({
          id: str(String(r.id), 60),
          taskId: str(r.taskId, 60),
          planKey: all.find(x => x.chain.includes(r.planHash))?.key ?? null,
          stage: r.stage != null ? String(r.stage).slice(0, 40) : null,
          finding: findingText(r.finding),
          risk: Object.hasOwn(RISK, r.risk) ? r.risk : null,
          at: str(r.at, 40),
          decided: r.decided
            ? { as: str(r.decided.as, 10), said: str(r.decided.said, 600), at: str(r.decided.at, 40) }
            : null
        })),
        questions: d.all('question').map(q => ({
          id: str(String(q.id), 60),
          taskId: str(q.taskId, 60),
          stage: q.stage != null ? String(q.stage).slice(0, 40) : null,
          text: str(q.text, 1500),
          recommend: str(q.recommend, 800),
          at: str(q.at, 40),
          answered: q.answered ? { said: str(q.answered.said, 600), at: str(q.answered.at, 40) } : null
        })),
        decisions: d.all('decision').map(x => ({
          id: str(String(x.id), 60),
          planKey: all.find(pl => pl.chain.includes(x.planHash))?.key ?? null,
          stage: x.stage != null ? String(x.stage).slice(0, 40) : null,
          at: str(x.at, 40),
          outcome: str(x.outcome, 10),
          shadow: !!x.shadow,
          owner: str(x.owner, 20),
          criteria: Object.entries(x.criteria ?? {})
            .slice(0, 8)
            .map(([k, c]: any) => ({
              name: k.slice(0, 40),
              verdict: str(c?.verdict, 10),
              by: str(c?.by, 10),
              evidence: str(c?.evidence, 800)
            }))
        })),
        relayDeaths: b.blind.map(x => ({
          pid: x.pid,
          startedAt: x.startedAt,
          foundAt: x.foundAt,
          from: x.from,
          to: x.to
        }))
      };
    })
  };
}
/** The events of the record that the page shows, each with the fields it knows by name and nothing else. */
const EVENT_FIELDS = [
  'taskId',
  'kind',
  'chars',
  'via',
  'stage',
  'added',
  'was',
  'resolution',
  'basis',
  'branch',
  'base',
  'ok',
  'pid',
  'startedAt',
  'foundAt',
  'version',
  'as',
  'about',
  'scope',
  'for',
  'fields',
  'cause',
  'verified',
  'unreported',
  'notChanged'
];
const EVENT_TEXTS = ['ownerSaid', 'said', 'reason', 'evidence', 'why', 'error', 'note', 'url'];
function eventRow(e: any): any {
  const o: any = { time: str(e.time, 40), type: str(e.type, 60) };
  if (String(e.type).startsWith('owner_notify')) return o;
  for (const k of EVENT_FIELDS)
    if (e[k] != null)
      o[k] = Array.isArray(e[k])
        ? list(e[k], 20, 200)
        : typeof e[k] === 'object'
          ? undefined
          : typeof e[k] === 'string'
            ? e[k].slice(0, 200)
            : e[k];
  for (const k of EVENT_TEXTS) if (typeof e[k] === 'string') o[k] = e[k].slice(0, 800);
  for (const k of ['hash', 'amends', 'commit', 'attemptId', 'head'])
    if (typeof e[k] === 'string') o[k] = e[k].slice(0, 12);
  if (e.type === 'team_changed' && e.change && typeof e.change === 'object')
    o.change = ['coordinator', 'reviewer']
      .filter(k => typeof e.change[k] === 'string')
      .map(k => `${k}: ${e.change[k].slice(0, 200)}`)
      .concat(
        typeof e.change.subagents?.text === 'string' ? [`subagents: ${e.change.subagents.text.slice(0, 300)}`] : []
      );
  return o;
}
const OWNER_EVENTS = [
    'plan_approved',
    'main_plan_approved',
    'stage_closed',
    'stage_out_of_order',
    'owner_accepted_findings',
    'owner_accepted',
    'owner_resolution',
    'runs_spend_chosen',
    'paused',
    'resumed',
    'revoked',
    'plan_abandoned',
    'team_changed',
    'git_init'
  ],
  MANAGER_EVENTS = [
    'manager_direction',
    'plan_prepared',
    'amendment_prepared',
    'retry_requested',
    'main_plan_prepared'
  ],
  RELAY_EVENTS = ['relay_died', 'relay_launchd', 'relay_error'],
  ENGINE_EVENTS = [
    'delivery_branch_created',
    'delivery_committed',
    'delivery_pushed',
    'delivery_pr_opened',
    'delivery_blocked',
    'delivery_unblocked',
    'report_mismatch',
    'run_continued',
    'plan_amended'
  ];
const laneOf = (type: string) =>
  OWNER_EVENTS.includes(type)
    ? 'owner'
    : MANAGER_EVENTS.includes(type)
      ? 'manager'
      : RELAY_EVENTS.includes(type)
        ? 'relay'
        : ENGINE_EVENTS.includes(type)
          ? 'checks'
          : null;
export function shapePlan(p: Project, key: string, now = Date.now()): any {
  if (!p.reader) return null;
  const pl = plans(p).find(x => x.key === key);
  if (!pl) return null;
  return {
    now: new Date(now).toISOString(),
    slug: p.slug,
    ...cached(p, `plan:${key}`, d => {
      const b = base(p),
        from = pl.from ?? 0,
        to = pl.to ?? now,
        inSpan = (t: unknown) => ms(t) !== null && ms(t)! >= from - 1000 && ms(t)! <= to + 1000,
        mine = b.attempts.filter(a => pl.chain.includes(a.planHash)),
        ofPlan = (e: any) => {
          const h = e.hash ?? e.planHash ?? e.plan;
          return typeof h === 'string'
            ? pl.chain.includes(h)
            : e.attemptId
              ? mine.some(a => a.id === e.attemptId)
              : inSpan(e.time);
        },
        tasks = d.tasksOf(pl.tip),
        dl = d.get('delivery', pl.root),
        passed = new Map(d.rows('evidence', ['attemptId', 'passed']).map(e => [e.attemptId, e.passed])),
        items: any[] = [];
      for (const a of mine)
        if (ms(a.createdAt) !== null)
          items.push({
            id: a.id,
            lane: a.kind === 'review' ? 'reviewer' : a.kind === 'execute' ? 'executor' : 'other',
            type: 'run',
            a: ms(a.createdAt),
            b: ms(a.end),
            running: UNSETTLED.includes(a.state),
            endBy: a.endBy,
            unwatched: a.unwatched ? { from: a.unwatched.from, to: a.unwatched.to, pid: a.unwatched.pid } : null,
            taskId: str(a.taskId, 60),
            kind: str(a.kind, 20),
            state: str(a.state, 20),
            outcome: str(a.outcome, 40),
            notSent: a.outcome === 'not_sent',
            resolved: str(a.resolution_as, 20),
            ...(b.accessKnown ? { access: a.access ?? null } : {}),
            ...roleName(b, a),
            verdict:
              b.inbox.find(e => e.attemptId === a.id && !['reported_done', 'evidence_ready'].includes(e.type))?.type ??
              null
          });
      for (const c of checkSpans(b, pl)) {
        items.push({
          id: `chk:${c.attemptId}`,
          lane: 'checks',
          type: 'check',
          a: c.a,
          b: c.b,
          taskId: c.taskId,
          passed: passed.has(c.attemptId) ? !!passed.get(c.attemptId) : null,
          attemptId: c.attemptId
        });
      }
      for (const w of ownerWaits(b, pl))
        items.push({
          id: `w:${w.why}:${w.a}`,
          lane: 'owner',
          type: 'wait',
          a: w.a,
          b: w.b,
          why: w.why,
          taskId: w.ref ?? null
        });
      for (const x of b.blind.filter(x => x.to >= from && (x.from ?? x.to) <= to))
        items.push({
          id: `blind:${x.to}`,
          lane: 'relay',
          type: 'blind',
          a: x.from ?? ms(x.startedAt),
          b: x.to,
          pid: x.pid,
          startedAt: x.startedAt,
          foundAt: x.foundAt
        });
      if (pl.open && b.relay && !b.relay.alive) {
        const last = Math.max(...mine.map(a => ms(a.createdAt) ?? -Infinity), ms(b.relay.startedAt) ?? -Infinity);
        if (Number.isFinite(last))
          items.push({
            id: 'blind:now',
            lane: 'relay',
            type: 'blind',
            a: last,
            b: null,
            pid: b.relay.pid,
            startedAt: b.relay.startedAt,
            foundAt: null
          });
      }
      for (const e of b.events) {
        const lane = laneOf(e.type);
        if (lane && ofPlan(e) && ms(e.time) !== null && e.type !== 'relay_died')
          items.push({
            ...eventRow(e),
            id: `e:${e.id}`,
            lane,
            type: 'point',
            typeName: str(e.type, 60),
            a: ms(e.time)
          });
      }
      for (const e of b.inbox.filter(e => e.type === 'manager_idle' && pl.chain.includes(e.planHash)))
        items.push({
          id: `i:${e.id}`,
          lane: 'manager',
          type: 'point',
          a: ms(e.time),
          time: e.time,
          typeName: 'manager_idle',
          taskId: str(e.taskId, 60)
        });
      for (const x of d.all('decision').filter(x => x && pl.chain.includes(x.planHash) && ms(x.at) !== null))
        items.push({
          id: `d:${x.id}`,
          lane: 'decider',
          type: 'point',
          a: ms(x.at),
          time: x.at,
          typeName: 'decision',
          outcome: str(x.outcome, 10),
          shadow: !!x.shadow
        });
      const runsOf = (id: string) => mine.filter(a => a.taskId === id && a.outcome !== 'not_sent');
      return {
        plan: {
          ...planCard(d, b, pl, now),
          hash: short(pl.tip),
          amendments: pl.amendments,
          maxRepairs: pl.maxRepairs,
          delivery: dl
            ? {
                mode: str(dl.mode, 20),
                branch: str(dl.branch, 200),
                base: str(dl.base, 100),
                pr: webUrl(dl.pr?.url),
                prState: str(dl.pr?.state, 20)
              }
            : pl.delivery,
          from: pl.from,
          to: pl.to,
          open: pl.open
        },
        items: items.filter(i => i.a !== null).sort((x, y) => x.a - y.a),
        // What runs now and whether anything watches it, on the plan in force only.
        live: pl.current
          ? (({ running, checking, relay, idle, ended }) => ({
              running,
              checking,
              relay,
              idle,
              ended,
              plan: { state: pl.state }
            }))(summary(p, now))
          : null,
        tasks: tasks.map(t => {
          const r = runsOf(t.id),
            w = stopped(b, t) && pl.current ? taskWait(d, b, t, pl.key) : null;
          return {
            id: str(t.id, 60),
            goal: str(t.goal, 400),
            state: pl.current ? stateNow(b, t) : str(t.state, 30),
            reason: str(t.reason, 300),
            repairs: typeof t.repairs === 'number' ? t.repairs : 0,
            runs: r.length,
            dependsOn: list(t.dependsOn, 20, 60),
            verification: str(t.verification?.kind, 40),
            // The time agents and checks spent on it, as the engine saw the ends; not the time it waited.
            worked: r.reduce((n, a) => n + (ms(a.end) !== null ? Math.max(0, ms(a.end)! - ms(a.createdAt)!) : 0), 0),
            unwatched: r.some(a => a.unwatched),
            wait: w ? { tier: w.tier, title: w.title } : null
          };
        })
      };
    })
  };
}
const verdictOf = (r: any) =>
  r && typeof r === 'object'
    ? {
        status: str(r.status, 40),
        summary: cut(r.summary, 3000),
        files: Array.isArray(r.files)
          ? { names: list(r.files, 200, 300), more: Math.max(0, r.files.length - 200) }
          : null,
        criteria:
          r.criteria && typeof r.criteria === 'object'
            ? Object.entries(r.criteria)
                .slice(0, 40)
                .map(([k, v]) => ({ text: k.slice(0, 600), met: v === true }))
            : null,
        // 0.14 keeps a risk on a finding, and a blocking one without a known risk is `unsaid`. A record that kept none shows none.
        findings: Array.isArray(r.findings)
          ? r.findings.slice(0, 50).map((f: any, _i: number, all: any[]) => ({
              severity: f?.severity === 'blocking' ? 'blocking' : 'non_blocking',
              criterion: str(f?.criterion, 400),
              claim: str(f?.claim, 1000),
              evidence: str(f?.evidence, 2000),
              challenge: str(f?.challenge, 1500),
              ...(all.some(x => x && typeof x === 'object' && 'risk' in x)
                ? { risk: Object.hasOwn(RISK, f?.risk) ? f.risk : 'unsaid' }
                : {})
            }))
          : null
      }
    : null;
export function shapeTask(p: Project, key: string, id: string, now = Date.now()): any {
  if (!p.reader) return null;
  const pl = plans(p).find(x => x.key === key);
  if (!pl) return null;
  return cached(p, `task:${key}:${id}`, d => {
    const t = d.get('task', `${pl.tip}:${id}`);
    if (!t) return null;
    const b = base(p),
      mine = b.attempts.filter(a => a.taskId === id && pl.chain.includes(a.planHash)),
      // The bounded part of each prompt, cut in SQLite: the whole text never leaves the record.
      texts = new Map(
        d.db
          .prepare(
            `SELECT id, substr(json_extract(value,'$.prompt'),1,${PROMPT_MAX}) prompt, length(json_extract(value,'$.prompt')) n,
               json_extract(value,'$.direction') direction, json_extract(value,'$.team.how') how, json_extract(value,'$.result') result,
               json_extract(value,'$.resolution') resolution
             FROM records WHERE kind='attempt' AND json_extract(value,'$.taskId')=?`
          )
          .all(id)
          .map(r => [String(r.id), r])
      ),
      // The check results of every round, with a bounded end of each output. The file list beside them is never read.
      evidence = d.db
        .prepare(
          `SELECT json_extract(e.value,'$.attemptId') att, json_extract(e.value,'$.passed') passed,
             (SELECT json_group_array(json_object('id',json_extract(r.value,'$.id'),'exitCode',json_extract(r.value,'$.exitCode'),
               'timedOut',json_extract(r.value,'$.timedOut'),'ms',coalesce(json_extract(r.value,'$.ms'),json_extract(r.value,'$.elapsedMs')),
               'spawnError',json_extract(r.value,'$.spawnError'),
               'out',substr(json_extract(r.value,'$.stdout'),-2000),'outN',length(json_extract(r.value,'$.stdout')),
               'err',substr(json_extract(r.value,'$.stderr'),-2000),'errN',length(json_extract(r.value,'$.stderr'))))
              FROM json_each(e.value,'$.results') r) results
           FROM records e WHERE e.kind='evidence' AND json_extract(e.value,'$.taskId')=? ORDER BY e.rowid`
        )
        .all(id)
        .filter(r => mine.some(a => a.id === r.att)),
      checksOf = (att: string) => {
        const e = evidence.filter(r => r.att === att).at(-1);
        if (!e) return null;
        return {
          passed: !!e.passed,
          results: (JSON.parse(String(e.results ?? '[]')) as any[]).slice(0, 60).map(r => ({
            id: str(r.id, 300),
            exitCode: typeof r.exitCode === 'number' ? r.exitCode : null,
            timedOut: !!r.timedOut,
            ms: typeof r.ms === 'number' ? r.ms : null,
            spawnError: str(r.spawnError, 300),
            out:
              typeof r.out === 'string' && r.out
                ? { text: r.out, left: Math.max(0, (r.outN ?? 0) - r.out.length) }
                : null,
            err:
              typeof r.err === 'string' && r.err
                ? { text: r.err, left: Math.max(0, (r.errN ?? 0) - r.err.length) }
                : null
          }))
        };
      },
      rounds: any[] = [];
    for (const a of mine) {
      const x = texts.get(a.id) ?? {},
        own = jsonMaybe(String(x.result ?? '')),
        // Before 0.14 only the last round's result was kept, on the task. An earlier round says so.
        result =
          own && typeof own === 'object'
            ? own
            : a.kind === 'execute' && t.workerResult?.attemptId === a.id
              ? t.workerResult
              : a.kind === 'review' && t.lastReview?.attemptId === a.id
                ? t.lastReview
                : null,
        res = jsonMaybe(String(x.resolution ?? '')),
        row = {
          attemptId: a.id,
          kind: str(a.kind, 20),
          a: ms(a.createdAt),
          b: ms(a.end),
          running: UNSETTLED.includes(a.state),
          endBy: a.endBy,
          unwatched: a.unwatched ? { from: a.unwatched.from, to: a.unwatched.to } : null,
          state: str(a.state, 20),
          outcome: str(a.outcome, 40),
          ...roleName(b, a),
          ...(b.accessKnown ? { access: a.access ?? null } : {}),
          how: str(x.how, 400),
          direction: cut(x.direction, 4000),
          prompt:
            typeof x.prompt === 'string' && x.prompt
              ? { text: x.prompt, left: Math.max(0, Number(x.n ?? 0) - x.prompt.length) }
              : null,
          result: verdictOf(result),
          resultKept: !!result,
          told: b.inbox
            .filter(e => e.attemptId === a.id)
            .map(e => ({ type: str(e.type, 40), time: str(e.time, 40), reason: str(e.reason, 300) })),
          resolution:
            res && typeof res === 'object'
              ? { as: str(res.as, 20), basis: str(res.basis, 20), reason: str(res.reason, 800) }
              : null,
          checks: a.kind === 'execute' ? checksOf(a.id) : null
        };
      if (a.kind === 'execute' || !rounds.length) rounds.push({ n: rounds.length + 1, runs: [row] });
      else rounds.at(-1).runs.push(row);
    }
    const all = t.changedAll && typeof t.changedAll === 'object' ? t.changedAll : null,
      w = stopped(b, t) && pl.current ? taskWait(d, b, t, pl.key) : null,
      commit = d.get('delivery', pl.root)?.tasks?.[id];
    return {
      slug: p.slug,
      planKey: pl.key,
      planTitle: pl.title,
      id: str(t.id, 60),
      goal: cut(t.goal, 4000),
      criteria: list(t.criteria, 40, 800),
      files: list(t.files, 100, 300),
      checks: (Array.isArray(t.checks) ? t.checks : [])
        .slice(0, 40)
        .map((c: any) => ({ id: str(c?.id, 400), argv: list(c?.argv, 30, 200).join(' ') })),
      dependsOn: list(t.dependsOn, 20, 60),
      guidance: cut(t.guidance, 2000),
      state: pl.current ? stateNow(b, t) : str(t.state, 30),
      reason: str(t.reason, 1200),
      detail: Array.isArray(t.detail) ? list(t.detail, 20, 500) : t.detail ? [String(t.detail).slice(0, 500)] : [],
      repairs: typeof t.repairs === 'number' ? t.repairs : 0,
      maxRepairs: pl.maxRepairs,
      wait: w,
      rounds,
      changed: Array.isArray(t.changedFiles)
        ? { names: list(t.changedFiles, 200, 300), more: Number(t.changedFilesMore) || 0 }
        : null,
      reportCheck: t.reportCheck
        ? { unreported: list(t.reportCheck.unreported, 50, 300), notChanged: list(t.reportCheck.notChanged, 50, 300) }
        : null,
      ...(all
        ? {
            changedAll: {
              names: list(all.files, 200, 300),
              more: Number(all.more) || 0,
              outsidePlan: list(all.outsidePlan, 100, 300),
              unreported: list(all.unreported, 100, 300)
            }
          }
        : {}),
      verification: t.verification
        ? {
            kind: str(t.verification.kind, 40),
            machineChecks: Number(t.verification.machineChecks) || 0,
            unchecked: list(t.verification.uncheckedCriteria, 40, 600)
          }
        : null,
      acceptance: t.acceptance
        ? {
            reason: str(t.acceptance.reason, 800),
            was: str(t.acceptance.was, 40),
            at: str(t.acceptance.at, 40),
            via: str(t.acceptance.via, 20)
          }
        : null,
      advisories: (Array.isArray(t.advisories) ? t.advisories : []).slice(0, 50).map((f: any) => ({
        claim: str(f?.claim, 1000),
        evidence: str(f?.evidence, 2000),
        challenge: str(f?.challenge, 1500)
      })),
      commit: commit?.commit ? { id: short(commit.commit), at: str(commit.at, 40) } : null,
      events: b.events
        .filter(
          e =>
            e.taskId === id &&
            (ms(e.time) ?? 0) >= (pl.from ?? 0) - 1000 &&
            (pl.to === null || (ms(e.time) ?? 0) <= pl.to + 1000)
        )
        .map(eventRow)
    };
  });
}

// ---------------------------------------------------------------------------------------------------------------------------------------
// The server: 127.0.0.1, GET, one known Host, a strict content policy. And the snapshot: the same page with its data inside.
// ---------------------------------------------------------------------------------------------------------------------------------------
const TYPES: Record<string, string> = {
  html: 'text/html; charset=utf-8',
  css: 'text/css; charset=utf-8',
  js: 'text/javascript; charset=utf-8'
};
const CSP =
  "default-src 'none'; script-src 'self'; style-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const asset = (name: string) => readFileSync(join(HERE, name), 'utf8');
export type Served = { url: string; port: number; server: Server; projects: Project[]; close: () => Promise<void> };
export async function serve(o: { files: string[]; port?: number; trust?: boolean; pollMs?: number }): Promise<Served> {
  const ps = projectsOf(o.files, { trust: o.trust }),
    streams = new Set<ServerResponse>(),
    files = { 'index.html': asset('index.html'), 'view.css': asset('view.css'), 'view.js': asset('view.js') };
  let port = 0,
    version = 0;
  const look = () => {
    let changed = false;
    for (const p of ps) changed = refresh(p) || changed;
    if (changed) version++;
    return changed;
  };
  look();
  const send = (res: ServerResponse, code: number, type: string, body: string, extra: Record<string, string> = {}) => {
    res.writeHead(code, {
      'Content-Type': type,
      'Content-Security-Policy': CSP,
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
      'Cross-Origin-Resource-Policy': 'same-origin',
      'Cache-Control': 'no-store',
      ...extra
    });
    res.end(body);
  };
  const json = (res: ServerResponse, v: any) =>
    v === null
      ? send(res, 404, 'application/json; charset=utf-8', '{"error":"not found"}')
      : send(res, 200, 'application/json; charset=utf-8', JSON.stringify(v));
  const handle = (req: IncomingMessage, res: ServerResponse) => {
    // A page on another site can make the browser ask this address under its own name (DNS rebinding): only this address is answered.
    const host = String(req.headers.host ?? '');
    if (host !== `127.0.0.1:${port}` && host !== `localhost:${port}`)
      return send(res, 403, 'text/plain; charset=utf-8', 'forbidden: unknown Host');
    const origin = req.headers.origin;
    if (
      (origin && origin !== `http://${host}`) ||
      ['cross-site', 'same-site'].includes(String(req.headers['sec-fetch-site'] ?? ''))
    )
      return send(res, 403, 'text/plain; charset=utf-8', 'forbidden: another origin');
    if (req.method !== 'GET')
      return send(res, 405, 'text/plain; charset=utf-8', 'this page only reads: GET', { Allow: 'GET' });
    let path: string[];
    try {
      path = new URL(req.url ?? '/', 'http://x').pathname.split('/').slice(1).map(decodeURIComponent);
    } catch {
      return send(res, 400, 'text/plain; charset=utf-8', 'bad address');
    }
    const [a, b, c, dd, e, f, g] = path;
    if (path.length === 1 && (a === '' || a === 'index.html')) return send(res, 200, TYPES.html, files['index.html']);
    if (path.length === 1 && (a === 'view.css' || a === 'view.js'))
      return send(res, 200, TYPES[a.split('.')[1]], files[a]);
    if (a !== 'api') return send(res, 404, 'text/plain; charset=utf-8', 'not found');
    if (b === 'events' && path.length === 2) {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-store',
        'X-Content-Type-Options': 'nosniff',
        'Content-Security-Policy': CSP,
        Connection: 'keep-alive'
      });
      res.write(`retry: 2000\ndata: ${version}\n\n`);
      streams.add(res);
      req.on('close', () => streams.delete(res));
      return;
    }
    look();
    try {
      if (b === 'home' && path.length === 2) return json(res, { v: version, ...shapeHome(ps) });
      const p = ps.find(x => x.slug === c);
      if (b !== 'p' || !p) return json(res, null);
      if (path.length === 3) return json(res, { v: version, ...shapeProject(p) });
      if (dd === 'plan' && path.length === 5) return json(res, shapePlan(p, e) ?? (p.reader ? null : shapeProject(p)));
      if (dd === 'plan' && f === 'task' && path.length === 7) return json(res, shapeTask(p, e, g));
      return json(res, null);
    } catch (err: any) {
      // The record was written under the read, or is held: said once, and the page keeps what it showed.
      if (/locked|busy/i.test(String(err?.message)))
        return send(res, 503, 'application/json; charset=utf-8', '{"error":"locked"}');
      return send(
        res,
        500,
        'application/json; charset=utf-8',
        JSON.stringify({ error: String(err?.message ?? err).slice(0, 200) })
      );
    }
  };
  const server = createServer(handle);
  server.on('clientError', (_e, socket) => socket.destroy());
  // The asked port, or the first free one after the default. An asked port that is busy is an error: the owner asked for that one.
  const listen = (n: number) =>
    new Promise<number>((ok, no) => {
      const fail = (e: any) => {
        server.off('listening', done);
        no(e);
      };
      const done = () => {
        server.off('error', fail);
        ok((server.address() as any).port);
      };
      server.once('error', fail);
      server.once('listening', done);
      server.listen(n, '127.0.0.1');
    });
  if (o.port !== undefined)
    port = await listen(o.port).catch(e => {
      throw e?.code === 'EADDRINUSE'
        ? new Error(`port ${o.port} is in use on 127.0.0.1: choose another, or leave --port out`)
        : e;
    });
  else
    for (let n = DEFAULT_PORT; ; n++)
      try {
        port = await listen(n);
        break;
      } catch (e: any) {
        if (e?.code !== 'EADDRINUSE' || n >= DEFAULT_PORT + 50) throw e;
      }
  const timer = setInterval(() => {
    if (!streams.size) return;
    if (look()) for (const s of streams) s.write(`data: ${version}\n\n`);
    else for (const s of streams) s.write(': still here\n\n');
  }, o.pollMs ?? 1500);
  timer.unref();
  return {
    url: `http://127.0.0.1:${port}/`,
    port,
    server,
    projects: ps,
    close: () =>
      new Promise<void>(done => {
        clearInterval(timer);
        for (const s of streams) s.destroy();
        for (const p of ps) close(p);
        server.close(() => done());
        server.closeAllConnections();
      })
  };
}
const inside = (root: string, path: string) => path === root || path.startsWith(root.endsWith(sep) ? root : root + sep);
const real = (p: string) => {
  try {
    return realpathSync(p);
  } catch {
    return resolve(p);
  }
};
/** Everything the page can show, read once. */
export function bundle(ps: Project[], now = Date.now()): any {
  for (const p of ps) refresh(p);
  const projects: any = {};
  for (const p of ps) {
    const plansOut: any = {};
    try {
      if (p.reader)
        for (const pl of plans(p)) {
          const plan = shapePlan(p, pl.key, now),
            tasks: any = {};
          for (const t of plan?.tasks ?? []) tasks[t.id] = shapeTask(p, pl.key, t.id, now);
          plansOut[pl.key] = { plan, tasks };
        }
      projects[p.slug] = { project: shapeProject(p, now), plans: plansOut };
    } catch (e) {
      broken(p, e);
      projects[p.slug] = { project: shapeProject(p, now), plans: {} };
    }
  }
  return { snapshot: true, home: shapeHome(ps, now), projects };
}
const sha = (s: string) => `'sha256-${createHash('sha256').update(s).digest('base64')}'`;
/** The page with its data inside: one file, nothing fetched, the same content policy by hash. `<` never appears in the data block. */
export function snapshotHtml(data: any): string {
  const css = asset('view.css'),
    js = asset('view.js'),
    block = JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029'),
    csp = `default-src 'none'; script-src ${sha(js)}; style-src ${sha(css)}; base-uri 'none'; form-action 'none'`;
  if (/<\/script/i.test(js) || /<\/style/i.test(css))
    throw new Error('the page cannot be inlined: it holds a closing tag');
  return (
    asset('index.html')
      .replace(
        '<meta charset="utf-8" />',
        `<meta charset="utf-8" />\n    <meta http-equiv="Content-Security-Policy" content="${csp}" />`
      )
      .replace('<link rel="stylesheet" href="view.css" />', () => `<style>${css}</style>`)
      .replace('<script src="view.js" defer></script>', '')
      // At the end of the body: a script in the file itself runs where it stands, and the page must be there before it.
      .replace(
        '</body>',
        () => `<script type="application/json" id="snapshot">${block}</script>\n    <script>${js}</script>\n  </body>`
      )
  );
}
/** Writes the snapshot. Refused inside a target project (nothing is written into the owner's projects) and beside a record. */
export function snapshot(o: { files: string[]; out: string; trust?: boolean }): {
  file: string;
  bytes: number;
  projects: number;
} {
  const ps = projectsOf(o.files, { trust: o.trust }),
    out = join(real(dirname(resolve(o.out))), basename(o.out));
  try {
    for (const p of ps) refresh(p);
    for (const p of ps) {
      const root = p.reader?.get('binding')?.root;
      if (typeof root === 'string' && inside(real(root), out))
        throw new Error(`a snapshot is not written inside the target project (${root}): choose a file outside it`);
      if (inside(real(dirname(p.file)), out))
        throw new Error(
          "a snapshot is not written beside a record: choose a file outside the manager folder's instance/"
        );
    }
    const html = snapshotHtml(bundle(ps));
    try {
      // 'wx': a new file only. A name that is there already, a link to a record among them, is never written over.
      writeFileSync(out, html, { mode: 0o600, flag: 'wx' });
    } catch (e: any) {
      if (e?.code === 'EEXIST') throw new Error(`${out} is there already and is not written over: choose a new name`);
      throw e;
    }
    return { file: out, bytes: Buffer.byteLength(html), projects: ps.length };
  } finally {
    for (const p of ps) close(p);
  }
}
