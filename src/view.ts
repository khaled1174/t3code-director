// v0.17.0: the interface. A local page that only reads: every manager the owner names, what waits for the owner, what runs, where the
// time went. This file reads and shapes the records, serves the page on 127.0.0.1 and writes the snapshot; the page itself is src/view/.
// Nothing here writes a record, takes the lease, calls T3, runs a project's command or reads a project's files (docs/DESIGN-0.17.0.md).
import { createServer } from 'node:http';
import type { IncomingMessage, ServerResponse, Server } from 'node:http';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, realpathSync, statSync, writeFileSync } from 'node:fs';
import { basename, dirname, join, resolve, sep } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import {
  Director,
  SETTLED,
  CLOSED,
  LOADED_VERSION,
  packageVersion,
  upgradingMark,
  managerFolder,
  isHeld,
  byMandate,
  finished
} from './director.ts';
import { EXIT, exitHint } from './tell.ts';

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
export type Problem = { state: 'missing' | 'locked' | 'unreadable' | 'copy' | 'empty'; text: L };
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
/**
 * What a connection was opened on. Shared: the three files themselves (a `-wal` or `-shm` that was replaced is another file, and the
 * connection still reads the old one). Still: the record's size and time.
 */
const openedAs = (file: string, shared: boolean) =>
  shared ? [file, file + '-wal', file + '-shm'].map(inodeOf).join(':') : stat(file);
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
    p.problem = { state: 'missing', text: L('لا يوجد سجل في هذا المجلد', 'There is no record in this folder') };
    return;
  }
  const wal = sizeOf(p.file + '-wal'),
    shm = sizeOf(p.file + '-shm');
  // Taken before the record is opened: a write that lands between the two is seen as a change at the next look, never missed.
  p.opened = openedAs(p.file, wal >= 0 && shm >= 0);
  try {
    if (wal > 0 && shm < 0) {
      p.problem = {
        state: 'unreadable',
        text: L(
          'في السجل كتابة لم تكتمل، وقراءته الآن تكتب ملفًا بجواره. الواجهة لا تكتب: يصلحه أول أمر يشغّله المدير',
          'The record holds an unfinished write, and reading it now would write a file beside it. The page does not write: the manager’s next command repairs it'
        )
      };
      return;
    }
    const shared = wal >= 0 && shm >= 0;
    p.reader = new Reader(shared ? p.file : pathToFileURL(p.file).href + '?immutable=1');
    p.reader.file = p.file;
    p.mode = shared ? 'shared' : 'still';
    if (!p.reader.db.prepare("SELECT 1 FROM sqlite_master WHERE type='table' AND name='records'").get()) {
      close(p);
      p.problem = {
        state: 'empty',
        text: L(
          'الملف ليس سجل مدير (لا جدول سجلات فيه)',
          'The file is not a manager’s record (it has no table of records)'
        )
      };
      return;
    }
    if (!p.reader.get('binding')) {
      close(p);
      p.problem = { state: 'empty', text: L('السجل لم يُربط بمشروع بعد', 'The record is not bound to a project yet') };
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
  const locked = /locked|busy/i.test(String(e?.message));
  // A lock passes without the record changing: the next look counts as a change, so the page is told and reads again.
  if (locked) p.sig = '';
  p.problem = locked
    ? {
        state: 'locked',
        text: L(
          'السجل مقفل الآن (عملية أخرى تكتب فيه)؛ تُعاد القراءة تلقائيًا',
          'The record is locked now (another process is writing in it); it is read again by itself'
        )
      }
    : {
        state: 'unreadable',
        text: L(
          `تعذّرت قراءة السجل: ${String(e?.message ?? e).slice(0, 200)}`,
          `The record could not be read: ${String(e?.message ?? e).slice(0, 200)}`
        )
      };
}
function close(p: Project) {
  try {
    p.reader?.close();
  } catch {}
  p.reader = null;
  p.mode = null;
}
/** The commands refuse a copied manager folder; so does the page, by the same rule (src/cli.ts), without writing the home it infers. */
function copyProblem(d: Reader, file: string): L | null {
  const here = realpathSync(dirname(file)),
    born = d.home(),
    mw = d.get('binding')?.manager?.workspace;
  if (!born)
    return mw && (here === mw || here === join(mw, 'instance'))
      ? null
      : L(
          'سجل قديم لا يُعرف مجلده الأصلي؛ لا يُعرض حتى يثبّته المالك (rehome)',
          'An old record whose own folder is not known; it is not shown until the owner settles it (rehome)'
        );
  return born === here
    ? null
    : L(
        'هذا المجلد نسخة من مجلد مدير آخر، والنسخة ليست مديرًا جديدًا؛ لا تُعرض',
        'This folder is a copy of another manager’s folder, and a copy is not a new manager; it is not shown'
      );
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
  if (p.reader && p.opened !== openedAs(p.file, p.mode === 'shared')) close(p);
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
        'amendedFrom',
        'decides',
        'stuck.why'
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
  // The state of every task of every plan, by the plan's hash: a plan whose tasks are all settled is complete, whatever else was recorded.
  const statesOf = new Map<string, string[]>();
  for (const r of d.db.prepare("SELECT id, json_extract(value,'$.state') st FROM records WHERE kind='task'").all()) {
    const hash = String(r.id).split(':')[0];
    statesOf.set(hash, [...(statesOf.get(hash) ?? []), String(r.st)]);
  }
  // What the engine recorded when a run ended is the notice that carries the run's own id (completeAttempt); older records and other
  // notices about the run are found by `attemptId`.
  const ownOf = new Map<string, any>(),
    toldOf = new Map<string, any[]>();
  for (const e of inbox) {
    if (typeof e.attemptId !== 'string') continue;
    if (e.attemptId === e.id) ownOf.set(e.id, e);
    toldOf.set(e.attemptId, [...(toldOf.get(e.attemptId) ?? []), e]);
  }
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
    statesOf,
    ownOf,
    toldOf,
    blind,
    accessKnown,
    relay: relayOf(file),
    outage: !!d.get('outage')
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
  ...(typeof e.decision === 'string' ? { decision: e.decision.slice(0, 60) } : {}),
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
      states = b.statesOf.get(t.hash) ?? [],
      // Complete is what the tasks say: all settled. An older record, or one whose notice was lost, has no `plan_complete` for it.
      settled = !!approved && states.some(x => SETTLED.includes(x)) && states.every(x => CLOSED.includes(x)),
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
          : done || settled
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
  // A plan or an addition that the mandate passed waited for the mandate's decision, not for the owner.
  const cat = (ap: PlanRow['approved']) => (ap?.via === 'mandate' ? 'decider' : 'owner');
  if (pl.prepared)
    out.push({
      a: ms(pl.prepared)!,
      b: ms(pl.approved?.at) ?? ms(pl.abandoned?.at),
      cat: cat(pl.approved),
      why: 'plan'
    });
  for (const a of pl.amendments)
    if (a.prepared)
      out.push({
        a: ms(a.prepared)!,
        b: ms(a.approved?.at) ?? ms(pl.abandoned?.at),
        cat: cat(a.approved),
        why: 'amendment'
      });
  // A stop for the owner ends at the next thing recorded for that task: the owner's decision, a new send, or the plan's end.
  const acts = b.events.filter(e =>
      [
        'owner_accepted_findings',
        'owner_accepted',
        'owner_resolution',
        'retry_requested',
        'delivery_unblocked',
        'runs_spend_chosen',
        'list_decided'
      ].includes(e.type)
    ),
    mine = b.attempts.filter(a => inChain(a.planHash));
  // 0.16: a task held for the owner waits from its notice (`held`) until they decide on its entry.
  for (const e of b.inbox.filter(
    e => ['needs_owner', 'awaiting_owner', 'held'].includes(e.type) && inChain(e.planHash)
  )) {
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
const RANK = ['work', 'unwatched', 'checks', 'decider', 'owner', 'other'];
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
/** The state of a pull request as the page says it; null for one it has no words for. */
const prStateOf = (v: unknown) => {
  const x = String(v ?? '').toLowerCase();
  return ['open', 'closed', 'merged'].includes(x) ? x : null;
};
const webUrl = (u: unknown) => (/^https?:\/\//i.test(String(u ?? '')) ? str(u, 300) : null);
/** A text of ours in the two languages of the page. A text from the record is never one of these: it is sent as it is, once. */
export type L = { ar: string; en: string };
const L = (ar: string, en: string): L => ({ ar, en });
/** Words the owner says to the manager in the chat: one sentence, no quotation marks around it, and what it leads to. */
export type Say = L & { note?: L };
export type Wait = {
  kind: string;
  /** What it is about, from the record: the task, the plan, the id of the question. Two waits never share one. */
  key: string;
  tier: 'owner' | 'manager';
  title: L;
  /** Texts from the record (an agent's words, a title, a stage's condition), each with our label when it has one; `ours` is a text of ours instead. */
  body: { label?: L; text?: string; ours?: L }[];
  since: string | null;
  /** What the owner does himself, outside the chat: merge, fix Git by hand, answer in the T3 session. */
  does: L[];
  /** What the owner says to the manager. */
  say: Say[];
  /** When neither is his to do now: whose move it is. */
  hint?: L;
  /** The engine's own exit for it (the table EXIT), as the report prints it, and its English counterpart. */
  exit?: L | null;
  /** A web address from the record that the first thing he does needs (the pull request). */
  link?: string;
  taskId?: string;
  planKey?: string;
  /** To look at whenever he likes: it stands in the list and makes no project "wait". */
  soft?: boolean;
  /** The entries of the review list, each with what he can say of it. */
  entries?: any[];
};
const WHY: Record<string, L> = {
  repair_limit: L(
    'استنفدت إصلاحاتها وما زالت للمراجع ملاحظة مانعة',
    'used up its repairs and the reviewer still has a blocking finding'
  ),
  run_limit: L('بلغت الخطة حدّ التشغيلات المسموح', 'the plan reached its limit of runs'),
  source_drift: L('تغيّرت ملفات المشروع أثناء المراجعة', 'the project’s files changed during the review'),
  protected_changed: L('تغيّر ملف محمي', 'a protected file changed'),
  git_changed: L('المنفّذ غيّر Git والمطلوب ألا يمسّه', 'the executor changed Git, which it must not touch'),
  input_required: L(
    'وكيل يسأل داخل جلسته في T3 وينتظر جوابك',
    'an agent asks a question inside its T3 session and waits for your answer'
  ),
  team_unavailable: L(
    'وكيل أو موديل اخترته غير متاح للمنسّق',
    'an agent or model you chose is not available to the coordinator'
  ),
  quota: L('انتهت حصة الوكيل', 'the agent is out of quota'),
  external: L('عائق خارجي', 'something outside is in the way'),
  transport_unavailable: L('T3 غير متاح', 'T3 is not reachable'),
  provider_error: L('خطأ من مزوّد الموديل', 'an error from the model’s provider'),
  delivery_unknown: L('لم يثبت أن الطلب وصل إلى الجلسة', 'it is not proven that the request reached the session'),
  newer_or_missing_run: L('لم يثبت للمحرك ما جرى للتشغيل', 'the engine could not establish what became of the run'),
  run_unknown: L('لم يثبت للمحرك ما جرى للتشغيل', 'the engine could not establish what became of the run'),
  idle_without_result: L('انتهى التشغيل بلا نتيجة مقروءة', 'the run ended with no result that can be read'),
  ended_without_result: L('انتهى دور المنسّق بلا تقرير', 'the coordinator’s turn ended with no report'),
  subagents_unknown: L(
    'لم يثبت أن أحدًا لم يعد يكتب في المشروع',
    'it is not proven that nobody is still writing in the project'
  ),
  review_inconclusive: L('المراجع لم يستطع أن يحكم', 'the reviewer could not reach a verdict'),
  check_environment: L('بيئة الفحص الآلي معطلة', 'the machine checks’ environment is broken'),
  check_interrupted: L('انقطع الفحص الآلي', 'the machine checks were interrupted'),
  unrecognized_status: L('T3 يعرض حالة لا يعرفها المحرك', 'T3 shows a status the engine does not know'),
  delivery_blocked: L('التسليم متوقف', 'delivery is blocked'),
  cancelled: L('أُلغي التشغيل قبل أن ينتهي', 'the run was cancelled before it ended'),
  invalid_result: L('رد الوكيل ليس بالصيغة المطلوبة', 'the agent’s reply is not in the required form'),
  invalid_or_failed_result: L(
    'رد الوكيل ليس بالصيغة المطلوبة، أو فشل تشغيله',
    'the agent’s reply is not in the required form, or its run failed'
  ),
  run_unavailable: L('لم يستطع المحرك قراءة التشغيل من T3', 'the engine could not read the run from T3'),
  receipt_unavailable: L(
    'لم يستطع المحرك التأكد من وصول الطلب',
    'the engine could not confirm that the request arrived'
  ),
  check_process_unresolved: L(
    'لم يثبت أن عملية الفحص الآلي انتهت',
    'it is not proven that the machine checks’ process has ended'
  ),
  no_eligible_session: L('لا جلسة يمكن أن تُرسل إليها', 'there is no session it can be sent to'),
  runs_short: L('التشغيلات الباقية لا تكفي الخطة', 'the runs left cannot cover the plan'),
  manager_idle: L(
    'لا شيء يعمل، والمدير قد يكون ينتظر ردّك',
    'nothing is running, and the manager may be waiting for your reply'
  ),
  checks_failed: L('فشل فحص آلي', 'a machine check failed'),
  checks_only: L('ثُبّتت بفحوصها الآلية وحدها، بلا مراجع', 'verified by its machine checks alone, with no reviewer'),
  delegated_work: L('وكلاء فرعيون ما زالوا يعملون', 'sub-agents are still working'),
  abandoned: L('أُلغيت مع الخطة', 'abandoned with the plan'),
  // 0.15: what the engine tells about a decision under the mandate.
  mandate_back: L('عادت الخطة إلى المدير بقرار التفويض', 'the mandate’s decision sent the plan back to the manager'),
  mandate_decision: L('خطة لم يُجِزها التفويض، والقرار للمالك', 'a plan the mandate did not pass; the owner decides'),
  mandate_no_judgement: L('المقرِّر لم يحكم، والقرار للمالك', 'the decider gave no judgement; the owner decides'),
  mandate_approved: L('أُجيزت الخطة بالتفويض', 'the plan was passed by the mandate'),
  mandate_suspended: L('عُلّق التفويض', 'the mandate was suspended'),
  mandate_resumed: L('عاد التفويض', 'the mandate is back'),
  mandate_retry: L('يُعاد سؤال المقرِّر', 'the decider is asked again'),
  mandate_run_over: L('انتهى تشغيل المقرِّر بلا حكم', 'the decider’s run ended with no judgement'),
  decision_unsettled: L('لم يثبت ما جرى لتشغيل المقرِّر', 'it is not established what became of the decider’s run'),
  // 0.16: what the engine tells while a stage goes on.
  exit_check_process: L('فحص نهاية مرحلة ترك عملية ما زالت تعمل', 'an exit check of a stage left a process running'),
  list_decided: L('قرّر المالك في بند من قائمته', 'the owner decided on an entry of his list'),
  question_answered: L('أجاب المالك سؤالًا', 'the owner answered a question'),
  stage_closed: L('أُقفلت مرحلة', 'a stage was closed'),
  stage_exit_failed: L('لم تنجح فحوص نهاية المرحلة', 'the stage’s exit checks did not pass'),
  taking_back: L(
    'أخذها المالك كما هي، وعملها في طريقه إلى المشروع',
    'the owner took it as it is, and its work is on its way back'
  ),
  list_waits: L('لا يمضي شيء دون المالك الآن', 'nothing goes on without the owner now'),
  work_done: L('اكتمل العمل وانتهى التفويض', 'the work is complete and the mandate has ended')
};
/** Why delivery (Git) stopped, in words; the engine's own lines follow as it wrote them. */
const CAUSE: Record<string, L> = {
  preflight: L('المستودع ليس في الحال التي يحتاجها التسليم', 'the repository is not in the state delivery needs'),
  branch_failed: L('تعذّر إنشاء فرع التسليم', 'the delivery branch could not be created'),
  head_moved: L('تحرّك Git من غير المحرك', 'Git was moved by someone other than the engine'),
  abandoned_work: L('في المشروع عمل مهمة أُلغيت', 'the project holds the work of an abandoned task'),
  unattributed: L('في المشروع تغييرات لا تُنسب إلى مهمة', 'the project holds changes that belong to no task'),
  error: L('خطأ أثناء التسليم', 'an error during delivery'),
  commit_failed: L('فشل التثبيت في Git', 'the commit failed'),
  secret: L('في التغييرات ملفات تبدو أسرارًا', 'the changes include files that look like secrets'),
  hook_changed_commit: L('خطّاف في Git غيّر ما ثُبّت', 'a Git hook changed what was committed'),
  hook_changed_files: L('خطّاف في Git غيّر ملفات بعد التثبيت', 'a Git hook changed files after the commit'),
  push_failed: L('فشل الدفع إلى المستودع البعيد', 'the push to the remote failed'),
  push_destination: L('وجهة الدفع ليست كما سُجّلت', 'the push destination is not what was recorded'),
  pr_base: L('طلب الدمج على فرع أساس آخر', 'the pull request is against another base branch'),
  pr_closed: L('طلب الدمج أُغلق دون دمج', 'the pull request was closed without merging'),
  pr_merged: L('طلب الدمج دُمج والفرع تحرّك بعده', 'the pull request was merged and the branch moved after it'),
  pr_branch: L('فرع طلب الدمج ليس كما تركه المحرك', 'the pull request’s branch is not as the engine left it'),
  pr_unverified: L('طلب دمج لم يفتحه المحرك', 'a pull request the engine did not open'),
  aside_failed: L('تعذّر حفظ عمل مهمة محجوزة خارج الفرع', 'a held task’s work could not be kept beside the branch'),
  not_listed: L(
    'في المشروع ملفات تغيّرت ولم تذكرها القوائم ولم يُخبَر بها المراجع',
    'the project holds changed files that no list names and the reviewer was not told of'
  )
};
const causeOf = (c: unknown): L =>
  (typeof c === 'string' && Object.hasOwn(CAUSE, c) && CAUSE[c]) || L('سبب آخر', 'another cause');
/** The five conditions of the mandate (0.15), in words. */
const CRIT: Record<string, L> = {
  in_stage: L('تخدم المرحلة الحالية', 'it serves the current stage'),
  reversible: L('يمكن التراجع عنها', 'it can be undone'),
  checked: L('عملها تحكم عليه فحوص محمية', 'its work is judged by protected checks'),
  no_open_danger: L('لا خطر مفتوح قبلها', 'no open danger stands before it'),
  as_agreed: L('لا تغيّر ما اتُّفق عليه', 'it changes nothing that was agreed')
};
const critOf = (k: string): L => (Object.hasOwn(CRIT, k) && CRIT[k]) || L('شرط آخر', 'another condition');
/** A reason of the engine's in words; null when it is not one (an agent's own words, or nothing). */
const whyOf = (r: unknown): L | null => (typeof r === 'string' && Object.hasOwn(WHY, r) ? WHY[r] : null);
export const WORDS_FOR = { reasons: Object.keys(WHY), causes: Object.keys(CAUSE), criteria: Object.keys(CRIT) };
/**
 * The English of the engine's table of exits (EXIT in src/tell.ts, which is Arabic), key for key. The commands in them are the same.
 * A test fails when EXIT has a key that this table lacks.
 */
export const EXIT_EN: Record<string, string> = {
  delivery_unknown:
    'Read the session in T3 first: if the task arrived → resolve --task ID --as stopped|finished --reason "…"; if it did not → --as not-delivered (accepted only when T3 proves the absence; otherwise add --unverified and it is recorded as your own decision)',
  newer_or_missing_run: 'resolve --task ID --as finished|stopped --reason "…"',
  run_unknown: 'resolve --task ID --as finished|stopped --reason "…"',
  idle_without_result: 'resolve --task ID --as finished|stopped --reason "…"',
  subagents_unknown:
    'The record could not prove that nobody is still writing in the project for this task; the cause is in the detail: a sub-agent session that was not read, a coordinator session log longer than what is read or T3 not answering, or a list of agents in the report that is not a list of sessions. It is looked at again every cycle. Open the coordinator’s session and its agents’ sessions in T3: if an agent is working or asking, wait, and the relay goes on by itself; if all have ended → resolve --task ID --as finished --reason "..." (the report is read and the checks start), or --as stopped if the work stopped. That is recorded as your decision, not as a check of T3, and it is refused while T3 shows someone working',
  ended_without_result:
    'The coordinator’s turn ended with no report and T3 has not woken it yet. Open its session and its sub-agents’ sessions in T3: if a sub-agent is still working, wait, and the relay goes on by itself when the report arrives; if the work ended and no report was written → resolve --task ID --as finished|stopped --reason "…"',
  team_unavailable:
    'An agent, model or effort level you chose is not available to the coordinator. Tell the manager what to use instead (it records it with team), then retry --task ID',
  input_required:
    'The agent stopped and waits for your answer inside its T3 session. Open the session and answer; the relay goes on by itself after that',
  unrecognized_status:
    'T3 shows a status the engine does not know (in the detail) and it has stayed long. Open the session: if it is working, wait; if it stopped → resolve --task ID --as stopped|finished --reason "…"',
  run_unavailable: 'T3 cannot be read now; it is tried again by itself, and if it takes long: resolve',
  receipt_unavailable: 'T3 cannot be read now; it is tried again by itself, and if it takes long: resolve',
  transport_unavailable: 'retry --task ID once T3 is back',
  source_drift: 'accept --task ID --reason "…" after reviewing the files named, or abandon',
  protected_changed: 'accept --task ID --reason "…" after reviewing the difference, or abandon',
  git_changed:
    'The executor changed Git (a commit or a branch), which it must not touch. Review what is in the detail: accept --task ID --reason "…" if you take it (the checks and the review run again), or put Git back by hand and then accept, or abandon',
  review_inconclusive: 'retry --task ID once the reviewer is able to verify',
  repair_limit: 'abandon --reason "…" then a new plan with other limits or a narrower task',
  repair_limit_acceptable:
    'If the owner takes the work as it is, with the reviewer’s finding on record: accept --task ID --reason "…" (the machine checks pass); or abandon --reason "…" then a new plan with other limits or a narrower task',
  run_limit: 'abandon --reason "…" then a new plan',
  run_limit_acceptable:
    'If the owner takes the work as it is, with the reviewer’s finding on record: accept --task ID --reason "…" (the machine checks pass); or abandon --reason "…" then a new plan',
  repair_limit_knowing:
    'If the owner takes the work as it is, with the reviewer’s finding on record: accept --task ID --reason "…" (the machine checks pass); but the finding is about security or data, so the mandate still holds the plans of this stage unless the owner also says that it goes on knowing of it: add --knowing; or abandon --reason "…" then a new plan with other limits or a narrower task',
  run_limit_knowing:
    'If the owner takes the work as it is, with the reviewer’s finding on record: accept --task ID --reason "…" (the machine checks pass); but the finding is about security or data, so the mandate still holds the plans of this stage unless the owner also says that it goes on knowing of it: add --knowing; or abandon --reason "…" then a new plan',
  delivery_blocked:
    'Delivery (Git) is stopped for the cause named; no work was lost and no task changed because of it. The owner fixes the cause by hand (the engine throws no work away and rewrites no history), then: ./director deliver — it commits or pushes what is left and gives the task back to where it was',
  quota: 'retry --task ID once the quota is back',
  external: 'retry --task ID once the outside obstacle is gone',
  check_environment: 'retry --task ID once the checks’ environment is repaired',
  check_interrupted: 'retry --task ID',
  check_process_unresolved: 'wait for the check process to go quiet, then tick',
  cancelled: 'retry --task ID',
  invalid_or_failed_result: 'retry --task ID',
  invalid_result: 'retry --task ID',
  provider_error: 'retry --task ID',
  // 0.15: the stops of a mandate. HASH is the plan (or the added tasks) that waits; ID is the decider's run.
  mandate_decision:
    'The decision is the owner’s: show them the plan’s summary (plan-show) and the reasons above; if they agree: approve --hash HASH --owner-said "…"; if they want a change: a changed version with plan --file (or amend), which is shown to them too; if they do not want it: abandon --reason "…" --owner-said "…"',
  mandate_no_judgement:
    'The decider gave no judgement after all its tries, so the decision is the owner’s: approve --hash HASH --owner-said "…" if they approve the plan themselves; or, once the cause is gone, mandate --grant --owner-said "…" in their words, then decide',
  mandate_suspended:
    'Give the two sessions their isolation back in T3 (auto) and the work goes on by itself; or mandate --grant --machine-isolated --owner-said "…" if the owner says the agents run on a machine of their own; or approve --hash HASH --owner-said "…" if they approve the plan themselves',
  mandate_not_active:
    'This plan went on under the mandate, and the mandate is not in force now, so nothing is sent. The decision is the owner’s: approve --hash HASH --owner-said "…", or mandate --grant --owner-said "…", or abandon --reason "…"',
  mandate_back:
    'The manager puts right what was named and submits a changed version: plan --file (or amend --file); if the cause was outside the plan and is gone: decide. If the owner finds the plan right as it is: approve --hash HASH --owner-said "…"',
  mandate_applying:
    'The decision passed the plan and its approval cannot be made for the reason named; it is tried again by itself at every cycle. Put the cause right (a session T3 does not read: open it, or session-retire then session-add), then collect; or approve --hash HASH --owner-said "…" if the owner approves the plan themselves',
  mandate_waits:
    'It waits for the decision: decide (the manager asks for it); or approve --hash HASH --owner-said "…" if the owner approves the plan themselves',
  mandate_publish:
    'The work is complete and committed here, and nothing is pushed for the reason named. The decision is the owner’s: approve --hash HASH --owner-said "…" if they approve the plan themselves, or mandate --grant --owner-said "…", then deliver; or the work stays on its branch here',
  mandate_stopped: 'The owner stopped the work, so nothing is decided until they say: resume',
  decision_unsettled:
    'Open the reviewer’s session in T3: if it asks, answer; if it works, wait; if it stopped or can no longer be read → resolve --attempt ID --as stopped --reason "…" (and if the message never reached it: --as not-delivered), then decide',
  // 0.16: what waits for the owner under a mandate. ENTRY is an entry of ./director list, QUESTION a question, STAGE a stage.
  held: 'Held for the owner’s decision: its repairs are used up and its machine checks pass; the other tasks go on. list --decide ENTRY --keep --owner-said "…" to take its work as it is, or --fix to have it done again in a new task; or abandon --reason "…" to end the whole plan',
  held_failing:
    'Held for the owner’s decision: its repairs are used up and its machine checks do not pass; the other tasks go on. list --decide ENTRY --fix --owner-said "…" to have its work done again in a new task, or --keep to leave it out of the plan with what depends on it; or abandon --reason "…"',
  taking_back:
    'The owner took it as it is: the engine puts its work back into the project and runs its machine checks by itself → collect. If they fail, or its work does not fit on what came after, it comes back to their list',
  question: 'A question of the manager for the owner: list --answer QUESTION --owner-said "…"',
  exit_rounds:
    'The stage’s exit checks did not pass after all the rounds, or could not judge: list --answer QUESTION --owner-said "…" and the manager goes on with new rounds; or main-plan --close STAGE --evidence "…" --owner-said "…" if the owner finds that it has ended; or a changed main plan',
  stage_close:
    'The stage’s checks passed and closing it is the owner’s: main-plan --close STAGE --evidence "…" --owner-said "…"; if they want more work in it, that is the stage’s next plan',
  exit_check_process:
    'One of the stage’s exit checks left a process running. Stop it by hand (its group number is in the notice) or wait for it to end, then tick or collect; the checks run again by themselves',
  list_fix:
    'The owner decided that it be put right and no task has taken it up: the manager adds a task with "answers": ["ENTRY"] in the next plan or with amend',
  manager_next:
    'The plan is complete and the stage is open: the manager writes the next plan (plan --file). If it stays silent: open its session; or pause, or mandate --revoke --owner-said "…"'
};
/** An exit of the engine's table with its names filled in, in both languages: the very text the report and the list print after their arrow. */
export function exitOf(
  key: string,
  o: { hash?: string; id?: string; entry?: string; question?: string; stage?: string } = {}
): L {
  const fill = (t: string) =>
    t
      .replace(/HASH/g, o.hash ?? 'HASH')
      .replace('--attempt ID', `--attempt ${o.id ?? 'ID'}`)
      .replace(/ENTRY/g, o.entry ?? 'ENTRY')
      .replace(/QUESTION/g, o.question ?? 'QUESTION')
      .replace(/STAGE/g, o.stage ?? 'STAGE');
  return L(fill(EXIT[key]), fill(EXIT_EN[key] ?? EXIT[key]));
}
/** The exit the report gives for a task, in both languages; null when it has none. The choice is the engine's (exitHint); only the words are found here. */
export function exitPair(t: any, d?: Director): L | null {
  const ar = exitHint(t, d);
  if (!ar) return null;
  // A held task's exit names its entry of the list (exitHint fills it in): the same choice, in both languages.
  if (isHeld(t)) return exitOf(d?.acceptOffer(t) ? 'held' : 'held_failing', { entry: String(t.entry) });
  const key = Object.keys(EXIT).find(k => EXIT[k] === ar),
    en = key
      ? EXIT_EN[key]
      : ar.startsWith(EXIT.delivery_unknown)
        ? EXIT_EN.delivery_unknown + ' (if it is not settled by itself)'
        : ar === 'retry --task ID'
          ? ar
          : ar.startsWith('ينتظر سكون')
            ? 'waits for work in flight to go quiet; if it takes long: resolve --task ID'
            : undefined,
    id = typeof t.id === 'string' ? t.id : 'ID';
  // An exit with no English yet is shown in the engine's own words, never dropped.
  return L(ar.replace('ID', id), (en ?? ar).replace('ID', id));
}
/**
 * A stage as the page says it everywhere: by its position in the main plan. Where its id is not that number, the id follows in brackets,
 * because the id is what the manager records. A stage the main plan does not hold is said by the id alone.
 */
function stageSaid(main: any, id: unknown): string {
  const at = Array.isArray(main?.stages) ? main.stages.findIndex((s: any) => s.id === id) : -1;
  return at < 0 ? String(id) : String(id) === String(at + 1) ? String(at + 1) : `${at + 1} (${id})`;
}
const stagePos = (main: any, id: unknown) => {
  const at = Array.isArray(main?.stages) ? main.stages.findIndex((s: any) => s.id === id) : -1;
  return at < 0
    ? null
    : {
        index: at + 1,
        of: main.stages.length,
        id: str(main.stages[at].id, 40),
        title: str(main.stages[at].title, 300)
      };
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
  // 0.16: held for the owner while the rest goes on; taken by the owner, its work on its way back; out of the plan by their decision.
  if (t.taking) return 'taking';
  if (isHeld(t)) return 'held';
  if (t.state === 'abandoned' && t.dropped) return 'dropped';
  if (t.state !== 'delivery_unknown') return t.state;
  const last = b.attempts.filter(a => a.taskId === t.id && a.planHash === t.planHash).at(-1);
  return !last || b.inbox.some(e => e.type === 'needs_owner' && e.attemptId === last.id) ? t.state : 'sending';
}
const stopped = (b: Base, t: any) => STOPPED.includes(stateNow(b, t));
/** The state a screen says for a task of any plan: of the plan in force as it is now; of an older one as it was left. */
const stateOn = (b: Base, t: any, current: boolean): string =>
  current ? stateNow(b, t) : t.state === 'abandoned' && t.dropped ? 'dropped' : (str(t.state, 30) ?? '');
/** 0.16: what the mandate or the owner's list did with a task, when the record says so; nothing otherwise. */
const taskMarks = (t: any) => ({
  ...(t.entry ? { entry: String(t.entry).slice(0, 60) } : {}),
  ...(Array.isArray(t.answers) && t.answers.length ? { answers: list(t.answers, 20, 60) } : {}),
  ...(byMandate(t) ? { aside: true } : {})
});
/** What a task waits for: a stop, said by its reason; or, held under the mandate, its line of the owner's list. */
function waitOfTask(p: Project, d: Reader, b: Base, t: any, planKey: string, now: number): Wait | null {
  if (stopped(b, t)) return taskWait(d, b, t, planKey);
  if (!isHeld(t) && !t.taking) return null;
  const s = summary(p, now);
  return (
    [...(s.waits ?? []), ...(s.stops ?? [])].find(
      (w: Wait) => ['held', 'taking'].includes(w.kind) && w.taskId === t.id
    ) ?? null
  );
}
const ABANDON: Say = {
  ...L('ألغِ الخطة', 'Abandon the plan'),
  note: L('لتُكتب خطة جديدة بحدود أو مهمة أضيق', 'so that a new plan is written, with other limits or a narrower task')
};
function taskWait(d: Reader, b: Base, t: any, planKey: string): Wait {
  const known = Object.hasOwn(WHY, t.reason),
    since =
      b.inbox
        .filter(e => e.taskId === t.id && e.planHash === t.planHash && [...STOPPED, 'needs_owner'].includes(e.type))
        .at(-1)?.time ?? null,
    accept = d.acceptOffer(t),
    // A reason that is not in the engine's table is a worker's own words: a question. The plan may answer it, and then the manager does.
    tier: Wait['tier'] =
      t.state === 'blocked_external' &&
      (MANAGER_FIRST.includes(t.reason) || !known) &&
      !['input_required', 'team_unavailable'].includes(t.reason)
        ? 'manager'
        : 'owner',
    does: L[] = [],
    say: Say[] = [];
  let hint: L | undefined;
  if (t.reason === 'repair_limit' || t.reason === 'run_limit') {
    if (accept)
      say.push(
        d.holdsMandate(t) // v0.17.3: both in one answer, or the mandate stops at the next plan
          ? {
              ...L(
                `اقبل ${t.id} كما هي، ويستمر التفويض وأنا على علم بالملاحظة`,
                `Accept ${t.id} as it is, and the mandate goes on: I know of the finding`
              ),
              note: L(
                'الملاحظة أمنية أو تمس البيانات. القبول وحده يُبقي التفويض موقوفًا عن خطط هذه المرحلة',
                'the finding is about security or data. Accepting alone leaves the mandate stopped for the plans of this stage'
              )
            }
          : {
              ...L(`اقبل ${t.id} كما هي`, `Accept ${t.id} as it is`),
              note: L(
                'تبقى ملاحظة المراجع مسجّلة، والفحوص الآلية ناجحة',
                'the reviewer’s finding stays on record; the machine checks pass'
              )
            }
      );
    say.push(ABANDON);
  } else if (['source_drift', 'protected_changed', 'git_changed'].includes(t.reason)) {
    does.push(L('راجع ما في التفاصيل قبل أن تقرر', 'Review what the detail names before you decide'));
    say.push(L(`اقبل ${t.id}`, `Accept ${t.id}`), L('ألغِ الخطة', 'Abandon the plan'));
  } else if (t.reason === 'input_required')
    does.push(
      L(
        'افتح جلسة الوكيل في T3 وأجب سؤاله هناك؛ العمل يكمل بعدها وحده',
        'Open the agent’s session in T3 and answer its question there; the work goes on by itself after that'
      )
    );
  else if (t.reason === 'team_unavailable')
    say.push({
      ...L('استخدم بدله: …', 'Use this one instead: …'),
      note: L('أكملها باسم الوكيل أو الموديل الذي تختاره', 'finish it with the agent or model you choose')
    });
  else if (tier === 'manager')
    hint = known
      ? L(
          'الخطوة للمدير: يعيد المحاولة حين يزول السبب. إن طال الوقوف فاسأله',
          'The manager’s move: it retries once the cause is gone. If it stands long, ask it'
        )
      : L(
          'الخطوة للمدير: يجيب إن كانت الخطة تجيب، وإلا ينقل لك السؤال. إن طال الوقوف فاسأله',
          'The manager’s move: it answers when the plan does, and otherwise brings you the question. If it stands long, ask it'
        );
  else if (['review_inconclusive', 'check_interrupted'].includes(t.reason))
    say.push(L(`أعد المحاولة على ${t.id}`, `Retry ${t.id}`));
  else
    say.push({
      ...L(`اقرأ جلسة ${t.id} في T3 وقل لي ما جرى`, `Read the session of ${t.id} in T3 and tell me what happened`),
      note: L(
        'ثم احسم معه: انتهى العمل، أو توقف، أو لم يصل',
        'then settle it with the manager: the work ended, it stopped, or it never arrived'
      )
    });
  const why =
      (known && WHY[t.reason]) ||
      (t.state === 'delivery_unknown'
        ? WHY.delivery_unknown
        : t.state === 'awaiting_owner'
          ? L('تنتظر قرارك', 'waits for your decision')
          : L('متوقفة، وهذا ما قاله الوكيل', 'stopped, and this is what the agent said')),
    text = known
      ? Array.isArray(t.detail)
        ? list(t.detail, 3, 400).join('\n') || null
        : str(t.detail, 600)
      : str(t.reason, 1200);
  return {
    kind: 'task',
    key: `task:${planKey}:${t.id}`,
    tier,
    title: L(`${t.id}: ${why.ar}`, `${t.id}: ${why.en}`),
    body: text ? [{ text }] : [],
    since,
    does,
    say,
    ...(hint ? { hint } : {}),
    exit: exitPair(t, d),
    taskId: t.id,
    planKey
  };
}
/** A decision under the mandate (0.15) as the page says it: the conditions that did not hold, each in words, with what the record gives for it. */
function decisionBody(x: any): Wait['body'] {
  const failed = Object.entries(x?.criteria ?? {}).filter(([, c]: any) => c?.verdict === 'fail');
  return failed.map(([k, c]: any) => ({
    label: L(`لم يتحقق شرط «${critOf(k).ar}»`, `Not met, “${critOf(k).en}”`),
    text: str(c.evidence, 600) ?? '—'
  }));
}
/**
 * What the engine itself answers about a project where work goes on without the owner (0.15, 0.16): its list (`./director list`) and its
 * mandate (`./director mandate`). Asked only of a record that has a mandate, an entry of the list or a question: no other record pays for it,
 * and no other record is said anything of it. The page has no second logic for what waits: the engine is right, and the page follows.
 */
type Onward = { list: any; now: any; m: any; alone: boolean; stopped: boolean };
function onwardOf(p: Project): Onward | null {
  return cached(p, 'onward', d => {
    const m = d.get('mandate'),
      has = (kind: string) => !!d.db.prepare('SELECT 1 FROM records WHERE kind=? LIMIT 1').get(kind);
    if (!m && !has('review-list') && !has('question')) return null;
    const c = d.get('control') ?? {},
      stopped = !!c.ownerStop || (!!c.paused && !!c.approved && c.approved === d.get('plan')?.hash);
    // A record of these kinds that the engine could not have written (a field it always writes is missing) is read as far as it goes.
    const or = <T>(f: () => T, none: T): T => {
      try {
        return f();
      } catch (e: any) {
        if (/locked|busy/i.test(String(e?.message))) throw e;
        return none;
      }
    };
    return {
      list: or(() => d.listNow(), { waits: [], review: [], fixes: [], settled: [], answered: [], stages: [] }),
      now: or(() => d.mandateNow(), null),
      m: m ?? null,
      // The condition of everything in 0.16 (`alone` in src/director.ts): the mandate stands, for this main plan, and the owner has not stopped the work.
      alone: m?.state === 'active' && d.mainPlan()?.hash === m.mainPlan && !stopped,
      stopped
    };
  });
}
/** Where a plan or an addition that waits for approval stands under a mandate in force, by the engine's own answers. null: no mandate decides it. */
function underMandate(d: Reader, on: Onward | null, hash: string) {
  if (!on?.m || !['active', 'suspended'].includes(on.m.state)) return null;
  const last = d.standing(hash),
    run = d.decidingRun(),
    want = d.get('decision-wanted', hash);
  return {
    last,
    run,
    want,
    state: (last?.outcome === 'owner'
      ? 'owner'
      : run
        ? 'deciding'
        : last?.outcome === 'back'
          ? 'back'
          : last?.outcome === 'go'
            ? 'passed'
            : 'wanted') as 'owner' | 'deciding' | 'back' | 'passed' | 'wanted',
    since: (run?.createdAt ?? last?.at ?? want?.at ?? null) as string | null
  };
}
const RISK_SAID: Record<string, L> = {
  security: L('خطر أمني', 'a security risk'),
  data_loss: L('خطر على البيانات', 'a risk to data'),
  other: L('بلا خطر أمني أو على البيانات', 'no risk to security or data'),
  unsaid: L('لم يُذكر خطرها', 'its risk was not said')
};
const riskSaid = (r: unknown): L =>
  typeof r === 'string' && Object.hasOwn(RISK_SAID, r) ? RISK_SAID[r] : RISK_SAID.unsaid;
/** An entry of the owner's list as the page shows it: what it is about, the finding, and the two things he can say of it. */
function entryRow(e: any, all: PlanRow[], main: any) {
  const id = String(e.id).slice(0, 60),
    taskId = str(e.taskId, 60);
  return {
    id,
    taskId,
    planKey: all.find(x => x.chain.includes(e.planHash))?.key ?? null,
    stage: e.stage != null ? stageSaid(main, String(e.stage).slice(0, 40)) : null,
    goal: str(e.goal, 600),
    finding: findingText(e.finding),
    risk: Object.hasOwn(RISK_SAID, e.risk) ? e.risk : 'unsaid',
    failed: e.failed === 'checks' ? 'checks' : 'review',
    at: str(e.at, 40),
    held: !!e.held,
    say: [
      {
        ...L(`أصلِح ${id}`, `Put ${id} right`),
        note: L(
          `يُعاد عمل ${taskId ?? 'المهمة'} في مهمة جديدة`,
          `the work of ${taskId ?? 'the task'} is done again in a new task`
        )
      },
      {
        ...L(`أبقِ ${id} كما هي`, `Keep ${id} as it is`),
        note: L('عملها على الفرع وفحوصها ناجحة', 'its work is on the branch and its checks pass')
      }
    ] as Say[],
    exit: L(`list --decide ${id} --fix|--keep --owner-said "…"`, `list --decide ${id} --fix|--keep --owner-said "…"`),
    decided: e.decided
      ? { as: str(e.decided.as, 10), said: str(e.decided.said, 600), at: str(e.decided.at, 40) }
      : null,
    result: str(e.result, 20)
  };
}
function waitsOf(d: Reader, b: Base, all: PlanRow[], on: Onward | null): { waits: Wait[]; deciding: any; checks: any } {
  const out: Wait[] = [],
    cur = all.find(p => p.current) ?? null,
    lastOf = (type: string, hash?: string) =>
      b.events.filter(e => e.type === type && (!hash || e.hash === hash)).at(-1)?.time ?? null,
    orChange = L('أو قل ما تغيّره فيها', 'or say what to change in it'),
    texts = (...x: (string | null | [L, string | null])[]): Wait['body'] =>
      x.flatMap(v => (Array.isArray(v) ? (v[1] ? [{ label: v[0], text: v[1] }] : []) : v ? [{ text: v }] : []));
  let deciding: any = null,
    // A plan the mandate did not pass: the engine lists it last among what waits (`waiting()`), so it is kept until the list is said.
    planWait: Wait | null = null;
  /** A plan or an addition that waits for approval: the owner's, or the mandate's (and then said as what is happening, or as one wait). */
  const asked = (what: 'plan' | 'amendment', hash: string, plain: Wait) => {
    const u = underMandate(d, on, hash);
    if (!u) return void out.push(plain);
    const it = what === 'plan' ? L('الخطة', 'The plan') : L('الإضافة', 'The addition'),
      key = plain.planKey ? { planKey: plain.planKey } : {};
    if (on!.stopped && u.state !== 'owner') {
      out.push({
        ...plain,
        kind: 'stopped',
        key: `stopped:${short(hash)}`,
        title: L('أوقفتَ العمل، فلا يُقرَّر شيء حتى تقول', 'You stopped the work, so nothing is decided until you say so'),
        say: [L('استأنف', 'Resume')],
        exit: exitOf('mandate_stopped'),
        since: lastOf('paused') ?? plain.since
      });
      return;
    }
    if (u.state === 'owner') {
      const none = !!u.last.noJudgement;
      planWait = {
        ...plain,
        kind: 'decision',
        key: `decision:${String(u.last.id).slice(0, 60)}`,
        title: none
          ? L(
              `${it.ar} تنتظر قرارك: لم يُصدر المقرِّر حكمًا بعد كل محاولاته`,
              `${it.en} waits for your decision: the decider gave no judgement after all its tries`
            )
          : what === 'plan'
            ? L('خطة لم يُجِزها التفويض، والقرار لك', 'A plan the mandate did not pass; the decision is yours')
            : L('إضافة لم يُجِزها التفويض، والقرار لك', 'An addition the mandate did not pass; the decision is yours'),
        body: [
          ...plain.body,
          ...decisionBody(u.last),
          ...(none && u.want?.last
            ? texts([L('آخر ما قاله تشغيل المقرِّر', 'What its last run said'), str(u.want.last, 500)])
            : [])
        ],
        since: str(u.last.at, 40) ?? plain.since,
        exit: exitOf(none ? 'mandate_no_judgement' : 'mandate_decision', { hash })
      };
      return;
    }
    if (u.state === 'deciding' && u.run.stuck?.owner)
      out.push({
        kind: 'decider',
        key: `decider:${String(u.run.id).slice(0, 60)}`,
        tier: 'owner',
        title: L(
          'المقرِّر واقف في جلسة المراجع وينتظرك',
          'The decider stands in the reviewer’s session and waits for you'
        ),
        body: texts(str(u.run.stuck.why, 600)),
        since: str(u.run.createdAt, 40),
        does: [
          L(
            'افتح جلسة المراجع في T3: إن كانت تسأل فأجب، وإن كانت تعمل فانتظر',
            'Open the reviewer’s session in T3: if it asks, answer; if it works, wait'
          )
        ],
        say: [],
        exit: exitOf('decision_unsettled', { id: String(u.run.id) }),
        ...key
      });
    if (u.state === 'back')
      out.push({
        kind: 'decision_back',
        key: `back:${String(u.last.id).slice(0, 60)}`,
        tier: 'manager',
        title: L(
          `عادت ${it.ar} إلى المدير بقرار التفويض`,
          `${it.en} went back to the manager by the mandate’s decision`
        ),
        body: [...plain.body, ...decisionBody(u.last)],
        since: str(u.last.at, 40),
        does: [],
        say: [],
        hint: L(
          'الخطوة للمدير: يصحّحها ويعرضها من جديد. لا شيء ينتظرك فيها',
          'The manager’s move: it puts it right and submits it again. Nothing in it waits for you'
        ),
        exit: exitOf('mandate_back', { hash }),
        ...key
      });
    if (u.state === 'passed' && on!.m.state === 'active' && u.want?.applying)
      out.push({
        kind: 'applying',
        key: `applying:${String(u.last.id).slice(0, 60)}`,
        tier: 'manager',
        title: L(
          `أجاز التفويض ${it.ar} ولم يمكن تنفيذ اعتمادها بعد`,
          `The mandate passed ${it.en.toLowerCase()}, and its approval cannot be made yet`
        ),
        body: [...plain.body, ...texts([L('السبب', 'Why'), str(u.want.applying, 600)])],
        since: str(u.last.at, 40),
        does: [],
        say: [],
        hint: L(
          'يُعاد وحده في كل دورة؛ وإن طال فالمخرج تحته',
          'It is tried again by itself at every cycle; if it stands long, the way out is below'
        ),
        exit: exitOf('mandate_applying', { hash }),
        ...key
      });
    if (u.state === 'wanted' && on!.m.state === 'active')
      out.push({
        kind: 'wanted',
        key: `wanted:${short(hash)}`,
        tier: 'manager',
        title: L(`${it.ar} تنتظر قرار التفويض`, `${it.en} waits for the mandate’s decision`),
        body: [
          ...plain.body,
          ...(u.want?.last ? texts([L('لم يصدر حكم بعد', 'No judgement yet'), str(u.want.last, 500)]) : [])
        ],
        since: str(u.want?.at, 40) ?? plain.since,
        does: [],
        say: [],
        hint:
          u.want?.retryAt && (ms(u.want.retryAt) ?? 0) > Date.now()
            ? L(
                'حصة المقرِّر لم تعد بعد؛ لا شيء متأخر حتى تعود',
                'The decider’s allowance is not back yet; nothing is late until it is'
              )
            : L(
                'الخطوة للمدير: يطلب القرار. لا شيء ينتظرك فيها',
                'The manager’s move: it asks for the decision. Nothing in it waits for you'
              ),
        exit: exitOf('mandate_waits', { hash }),
        ...key
      });
    deciding = {
      what,
      // Passed, and its approval cannot be made yet: said as that, never as "being recorded".
      state: u.state === 'passed' && u.want?.applying ? 'stuck' : u.state,
      since: u.since,
      planKey: plain.planKey ?? null,
      ...(u.want?.retryAt ? { retryAt: str(u.want.retryAt, 40) } : {}),
      ...(u.want?.tries ? { tries: Number(u.want.tries) } : {})
    };
  };
  const draft = d.mainPlanDraft();
  if (draft)
    out.push({
      kind: 'main_plan',
      key: `main_plan:${short(draft.hash)}`,
      tier: 'owner',
      title: L('خطة رئيسية تنتظر موافقتك', 'A main plan waits for your approval'),
      body: texts(str(draft.title, 300)),
      since: lastOf('main_plan_prepared', draft.hash),
      does: [],
      say: [
        {
          ...L('موافق على الخطة الرئيسية', 'I approve the main plan'),
          note: L('أو قل ما تغيّره في المراحل أو ترتيبها', 'or say what to change in the stages or their order')
        }
      ]
    });
  if (b.plan && cur) {
    const tasks = d.currentTasks(),
      approved = b.control.approved === b.plan.hash,
      abandoned =
        tasks.length > 0 && tasks.every(t => CLOSED.includes(t.state)) && tasks.some(t => t.state === 'abandoned');
    if (!approved && !abandoned)
      asked('plan', b.plan.hash, {
        kind: 'plan',
        key: `plan:${cur.key}`,
        tier: 'owner',
        title: L('خطة تنتظر موافقتك', 'A plan waits for your approval'),
        body: texts(cur.title),
        // An approval taken back starts a new wait: it is not dated from when the plan was first shown.
        since: [cur.prepared, lastOf('revoked')].filter(Boolean).sort().at(-1) ?? null,
        does: [],
        say: [{ ...L('موافق على الخطة', 'I approve the plan'), note: orChange }],
        planKey: cur.key
      });
    const am = d.amendment();
    if (am) {
      const added = list(am.added, 12, 40);
      asked('amendment', am.hash, {
        kind: 'amendment',
        key: `amendment:${short(am.hash)}`,
        tier: 'owner',
        title: L(
          `إضافة إلى الخطة تنتظر موافقتك: ${added.join('، ')}`,
          `An addition to the plan waits for your approval: ${added.join(', ')}`
        ),
        body: [],
        since: lastOf('amendment_prepared', am.hash),
        does: [],
        say: [{ ...L('موافق على الإضافة', 'I approve the addition'), note: orChange }],
        planKey: cur.key
      });
    }
    if (approved && b.control.paused && tasks.some(t => !CLOSED.includes(t.state)))
      out.push({
        kind: 'paused',
        key: `paused:${cur.key}`,
        tier: 'owner',
        title: L(
          'الخطة متوقفة مؤقتًا، ولا يُرسل شيء حتى تُستأنف',
          'The plan is paused, and nothing is sent until it is resumed'
        ),
        body: [],
        since: lastOf('paused'),
        does: [],
        say: [L('استأنف', 'Resume')],
        planKey: cur.key
      });
    const dl = d.deliveryRecord();
    if (dl?.blocked)
      out.push({
        kind: 'delivery',
        key: `delivery:${cur.key}`,
        tier: 'owner',
        title: L('التسليم (Git) متوقف، ولم يضِع عمل', 'Delivery (Git) is stopped; no work was lost'),
        body: [
          { label: L('السبب', 'Why'), ours: causeOf(dl.blocked.cause) },
          ...texts(list(dl.blocked.detail, 3, 500).join('\n'))
        ],
        since: str(dl.blocked.at, 40),
        does: [L('أصلح السبب بيدك في المستودع', 'Fix the cause yourself, in the repository')],
        say: [
          {
            ...L('أكمل التسليم', 'Go on with the delivery'),
            note: L('بعد أن تصلح السبب', 'once you have fixed the cause')
          }
        ],
        exit: exitPair({ state: 'awaiting_owner', reason: 'delivery_blocked' }),
        planKey: cur.key
      });
    if (approved) {
      for (const t of tasks.filter(t => stopped(b, t) && !(t.reason === 'delivery_blocked' && dl?.blocked)))
        out.push(taskWait(d, b, t, cur.key));
      // The owner took a held task as it is: the engine puts its work back and runs its checks. Nobody's wait but the engine's.
      for (const t of tasks.filter(t => t.taking))
        out.push({
          kind: 'taking',
          key: `taking:${cur.key}:${t.id}`,
          tier: 'manager',
          title: L(`${t.id}: ${WHY.taking_back.ar}`, `${t.id}: ${WHY.taking_back.en}`),
          body: texts([L('ما قلته', 'What you said'), str(t.taking.said, 600)], str(t.taking.why, 600)),
          since: null,
          does: [],
          say: [],
          hint: L(
            'يعيد المحرّك عملها ويشغّل فحوصها وحده؛ إن فشلت عادت إلى قائمتك',
            'The engine puts its work back and runs its checks by itself; if they fail it comes back to your list'
          ),
          exit: exitOf('taking_back'),
          taskId: t.id,
          planKey: cur.key
        });
      // The engine told the owner that a task has no session to go to, and left the task as it was: it waits until that task is sent.
      const told = new Set<string>();
      for (const e of [...b.inbox].reverse()) {
        if (e.type !== 'needs_owner' || e.reason !== 'no_eligible_session' || typeof e.taskId !== 'string') continue;
        if (!cur.chain.includes(e.planHash) || told.has(e.taskId)) continue;
        told.add(e.taskId);
        const t = tasks.find(x => x.id === e.taskId),
          after = ms(e.time) ?? 0;
        if (!t || CLOSED.includes(t.state) || stopped(b, t)) continue;
        if (b.attempts.some(a => a.taskId === t.id && cur.chain.includes(a.planHash) && (ms(a.createdAt) ?? 0) > after))
          continue;
        out.push({
          kind: 'session',
          key: `session:${cur.key}:${t.id}`,
          tier: 'owner',
          title: L(`${t.id}: ${WHY.no_eligible_session.ar}`, `${t.id}: ${WHY.no_eligible_session.en}`),
          body: texts(list(e.detail, 5, 400).join('\n') || null),
          since: str(e.time, 40),
          does: [
            L(
              'افتح في T3 جلسة لهذا المشروع للدور الناقص، أو أعد للجلسة الموجودة ما يمنعها',
              'Open a session in T3 for this project for the role that is missing, or clear what keeps the present one out'
            )
          ],
          say: [
            {
              ...L('سجّل الجلسة الجديدة وأرسل المهمة', 'Register the new session and send the task'),
              note: L('بعد أن تفتحها', 'once you have opened it')
            }
          ],
          taskId: t.id,
          planKey: cur.key
        });
      }
      const runs = d.runs();
      if (runs?.short && tasks.some(t => !CLOSED.includes(t.state)) && (runs.left === 0 || !d.spent())) {
        const c = d.acceptChoice(runs);
        out.push({
          kind: 'runs',
          key: `runs:${cur.key}`,
          tier: 'owner',
          title: L(
            `التشغيلات الباقية لا تكفي الخطة: الباقي ${runs.left} من ${runs.max}، والمطلوب ${runs.needed}`,
            `The runs left cannot cover the plan: ${runs.left} of ${runs.max} left, ${runs.needed} needed`
          ),
          body: [],
          since: b.inbox.filter(e => e.reason === 'runs_short' && e.planHash === b.plan.hash).at(-1)?.time ?? null,
          does: [],
          say: [
            ...(runs.left > 0
              ? [
                  {
                    ...L('اصرف الباقي', 'Spend what is left'),
                    note: L('يُرسل ما يكفيه الباقي ثم تقف الخطة', 'what the rest covers is sent, then the plan stops')
                  }
                ]
              : []),
            ...(c
              ? [
                  {
                    ...L(`اقبل ${c.id} كما هي`, `Accept ${c.id} as it is`),
                    ...(c.rest > runs.left
                      ? { note: L('ويبقى الباقي غير كافٍ بعدها', 'and what is left still does not cover the rest') }
                      : {})
                  }
                ]
              : []),
            {
              ...L('ألغِ الخطة', 'Abandon the plan'),
              note: L('لتُكتب خطة جديدة بحدّ أعلى', 'so that a new plan is written with a higher limit')
            }
          ],
          planKey: cur.key
        });
      }
      // Under a mandate that stands, a complete plan is not told to the owner: the stage closes by its checks, or the list says what is theirs.
      if (
        tasks.length &&
        tasks.every(t => SETTLED.includes(t.state)) &&
        !am &&
        !on?.alone &&
        !(on?.m && d.approvedBy(b.plan.hash) === 'mandate')
      ) {
        const main = d.mainPlan(),
          stage = main?.stages.find((s: any) => s.id === cur.stage?.id),
          pr = dl?.pr,
          prState = String(pr?.state ?? '').toLowerCase(),
          does: L[] = [],
          say: Say[] = [];
        let link: string | null = null;
        if (dl && webUrl(pr?.url) && prState === 'closed') {
          link = webUrl(pr.url);
          does.push(
            L(
              'طلب الدمج أُغلق دون دمج، والعمل ما زال على فرعه: أعد فتحه وادمجه إن أردت العمل، أو قل للمدير ما يُفعل به',
              'The pull request was closed without merging, and the work is still on its branch: reopen it and merge it if you want the work, or tell the manager what to do with it'
            )
          );
        } else if (dl && webUrl(pr?.url) && prState !== 'merged') {
          link = webUrl(pr.url);
          does.push(
            L(
              'الدمج قرارك: راجع طلب الدمج وادمجه بيدك',
              'The merge is yours: review the pull request and merge it yourself'
            )
          );
        } else if (dl && !webUrl(pr?.url) && dl.branch)
          does.push(
            L(
              `الدمج قرارك: العمل على الفرع ${String(dl.branch).slice(0, 120)}، ولا يُدمج شيء إلا بيدك`,
              `The merge is yours: the work is on the branch ${String(dl.branch).slice(0, 120)}, and nothing merges but by your hand`
            )
          );
        if (stage && !stage.closed)
          say.push({
            ...L(`أقفل المرحلة ${stageSaid(main, stage.id)}`, `Close stage ${stageSaid(main, stage.id)}`),
            note: L(
              'إقفال المرحلة قرارك: قلها إن تحقق شرطها',
              'closing the stage is yours: say it if its condition is met'
            )
          });
        // With no merge and no stage that is the owner's, a finished plan asks nothing of the owner: the page says that it is finished, and since when.
        if (does.length || say.length)
          out.push({
            kind: 'complete',
            key: `complete:${cur.key}`,
            tier: 'owner',
            title: L('اكتملت الخطة، ولا خطة بعدها', 'The plan is complete, and no plan follows it'),
            body: texts(
              stage && !stage.closed ? [L('شرط المرحلة', 'The stage ends when'), str(stage.exit, 600)] : null
            ),
            since: cur.completed,
            does,
            say,
            hint: L('ثم قل للمدير ما التالي', 'Then tell the manager what comes next'),
            ...(link ? { link } : {}),
            planKey: cur.key
          });
      }
    }
  }
  // 0.15 and 0.16, by the engine's own answers: said only of a record that has them.
  const m = on?.m,
    main = d.mainPlan(),
    hashNow = d.decisionTarget()?.hash ?? b.plan?.hash,
    stageOf = (x: any, en = false) =>
      x?.stage != null ? ` (${en ? 'stage' : 'المرحلة'} ${stageSaid(main, String(x.stage).slice(0, 40))})` : '';
  let checks: any = null;
  if (m?.state === 'suspended')
    out.push({
      kind: 'mandate',
      key: 'mandate',
      tier: 'owner',
      title: L(
        'التفويض معلّق، والخطة لا تُرسل شيئًا حتى يعود',
        'The mandate is suspended, and the plan sends nothing until it is back'
      ),
      body: texts(str(m.why, 800)),
      since: str(m.at, 40),
      does: [
        L(
          'أعد للجلسات عزلها (أو قل للمدير إنها على جهاز خاص بها)، ويكمل العمل وحده',
          'Give the sessions their isolation back (or tell the manager they run on a machine of their own); the work then goes on by itself'
        )
      ],
      say: [],
      exit: exitOf('mandate_suspended', { hash: hashNow })
    });
  else if (m && m.state !== 'active' && d.underMandate(true))
    out.push({
      kind: 'mandate_over',
      key: 'mandate_over',
      tier: 'owner',
      title: L(
        'مضت هذه الخطة بالتفويض، والتفويض ليس ساريًا الآن، فلا يُرسل شيء',
        'This plan went on under the mandate, and the mandate is not in force now, so nothing is sent'
      ),
      body: texts(str(m.why, 800)),
      since: str(m.at, 40),
      does: [],
      say: [
        {
          ...L('موافق على الخطة', 'I approve the plan'),
          note: L('فتمضي بموافقتك أنت', 'and it goes on by your own approval')
        },
        L('أعطِ التفويض من جديد', 'Give the mandate again'),
        L('ألغِ الخطة', 'Abandon the plan')
      ],
      exit: exitOf('mandate_not_active', { hash: b.plan?.hash }),
      ...(cur ? { planKey: cur.key } : {})
    });
  if (on) {
    const job = d.exitJobOpen();
    if (job)
      out.push({
        kind: 'exit_process',
        key: `exit_process:${String(job.id).slice(0, 60)}`,
        tier: 'owner',
        title: L(
          'فحص نهاية مرحلة ترك عملية ما زالت تعمل، فلا يُرسل شيء حتى تنتهي',
          'An exit check of a stage left a process running, so nothing is sent until it ends'
        ),
        body: texts(list(b.inbox.findLast(e => e.reason === 'exit_check_process')?.detail, 3, 400).join('\n') || null),
        since: b.inbox.findLast(e => e.reason === 'exit_check_process')?.time ?? null,
        does: [L('أوقف العملية بيدك، أو انتظر انتهاءها', 'Stop the process yourself, or wait for it to end')],
        say: [],
        exit: exitOf('exit_check_process')
      });
    // The one message: what waits only for the owner's word, in the engine's order (`waiting()`), then the review list as one line.
    for (const w of on.list.waits as any[]) {
      if (w.kind === 'held') {
        const e = w.entry,
          id = String(e.id).slice(0, 60),
          task = str(e.taskId, 60) ?? '?',
          again: Say = {
            ...L(`أعد ${task} في مهمة جديدة`, `Have ${task} done again in a new task`),
            note: L('تخرج من هذه الخطة مع ما يعتمد عليها', 'it leaves this plan, with what depends on it')
          };
        out.push({
          kind: 'held',
          key: `entry:${id}`,
          tier: 'owner',
          title: L(
            `${task} محجوزة لقرارك: ${e.failed === 'checks' ? 'فحوصها الآلية لا تنجح' : 'ملاحظة المراجع قائمة'} بعد كل إصلاحاتها (${riskSaid(e.risk).ar})`,
            `${task} is held for your decision: ${e.failed === 'checks' ? 'its machine checks do not pass' : 'the reviewer’s finding stands'} after all its repairs (${riskSaid(e.risk).en})`
          ),
          body: texts(
            [L('المطلوب منها', 'What was asked of it'), str(e.goal, 600)],
            [L('الملاحظة', 'The finding'), findingText(e.finding)],
            [L('أخذتها من قبل وعادت', 'You took it before and it came back'), str(e.returned, 600)],
            w.recommend ? [L('توصية المدير', 'The manager recommends'), str(w.recommend, 800)] : null,
            w.waitsWith?.length ? [L('تنتظر معها', 'Waiting with it'), list(w.waitsWith, 20, 60).join(', ')] : null,
            w.built?.length ? [L('وما بنته محفوظ في', 'What it built is kept in'), str(w.builtIn, 400)] : null
          ).concat(
            w.recommend
              ? []
              : [{ label: L('توصية المدير', 'The manager recommends'), ours: L('لم يكتبها بعد', 'not written yet') }]
          ),
          since: str(e.at, 40),
          does: [],
          say: w.takes
            ? [
                {
                  ...L(`خذ ${task} كما هي`, `Take ${task} as it is`),
                  note: L(
                    'يعود عملها إلى المشروع وتُشغَّل فحوصها من جديد',
                    'its work comes back into the project and its checks run again'
                  )
                },
                again
              ]
            : [
                again,
                {
                  ...L(`اترك ${task} خارج الخطة`, `Leave ${task} out of the plan`),
                  note: L(
                    'مع ما يعتمد عليها: فحص فاشل لا يُقبل',
                    'with what depends on it: a failed check is never accepted'
                  )
                }
              ],
          exit: exitOf(w.takes ? 'held' : 'held_failing', { entry: id }),
          taskId: task,
          ...(cur ? { planKey: cur.key } : {})
        });
      } else if (w.kind === 'question') {
        const q = w.question,
          id = String(q.id).slice(0, 60),
          about = str(q.taskId, 60),
          withTask = (on.list.waits as any[]).some(x => x.kind === 'held' && x.entry.id === q.entry),
          engine = q.by === 'engine';
        out.push({
          kind: 'question',
          key: `question:${id}`,
          tier: 'owner',
          title: L(
            `${engine ? 'سؤال من المحرّك' : 'سؤال من المدير'}${about ? ` عن ${about}` : ''}${stageOf(q)}`,
            `${engine ? 'A question from the engine' : 'A question from the manager'}${about ? ` about ${about}` : ''}${stageOf(q, true)}`
          ),
          body: texts(str(q.text, 1500), [L('التوصية', 'Recommended'), str(q.recommend, 800)]),
          since: str(q.at, 40),
          does: [],
          say: [],
          hint: withTask
            ? L(`يُجاب بقرارك في ${about} نفسها`, `It is answered by your decision on ${about} itself`)
            : L('أجب المدير في المحادثة بكلماتك', 'Answer the manager in the chat, in your own words'),
          ...(withTask
            ? {}
            : {
                exit: exitOf(q.exit ? 'exit_rounds' : 'question', {
                  question: id,
                  stage: q.exit ? String(q.exit) : undefined
                })
              }),
          ...(about ? { taskId: about } : {}),
          ...(about && cur ? { planKey: cur.key } : {})
        });
      } else if (w.kind === 'close') {
        const s = w.stage;
        out.push({
          kind: 'close',
          key: `close:${String(s.id).slice(0, 40)}`,
          tier: 'owner',
          title: L(
            `المرحلة ${stageSaid(main, s.id)}: نجحت فحوصها، وإقفالها لك`,
            `Stage ${stageSaid(main, s.id)}: its checks passed, and closing it is yours`
          ),
          body: texts(
            [L('لماذا لك', 'Why it is yours'), str(w.run?.his, 600)],
            [L('تنتهي إذا', 'It ends when'), str(s.exit, 600)]
          ),
          since: str(w.run?.endedAt ?? w.run?.at, 40),
          does: [],
          say: [
            {
              ...L(`أقفل المرحلة ${stageSaid(main, s.id)}`, `Close stage ${stageSaid(main, s.id)}`),
              note: L('وإن أردت عملًا آخر فيها فقل ما هو', 'and if you want more work in it, say what')
            }
          ],
          exit: exitOf('stage_close', { stage: String(s.id) })
        });
      } else if (planWait) out.push(planWait);
    }
    const review = (on.list.review as any[]).map(e => entryRow(e, all, main));
    if (review.length)
      out.push({
        kind: 'review_list',
        key: 'review_list',
        tier: 'owner',
        soft: true,
        title: L(`قائمة المراجعة، متى شئت: ${review.length}`, `The review list, whenever you like: ${review.length}`),
        body: [],
        since:
          review
            .map(e => e.at)
            .sort()
            .at(-1) ?? null,
        does: [],
        say: [],
        hint: L(
          'وُضعت جانبًا بالتفويض بعد كل إصلاحاتها: عملها على الفرع وفحوصها الآلية ناجحة. لا شيء يقف عليها',
          'Set aside by the mandate after all their repairs: their work is on the branch and their machine checks pass. Nothing stands on them'
        ),
        entries: review
      });
    // What the manager owes, as the report says it: an entry the owner wants put right, and the next plan of an open stage.
    for (const e of on.list.fixes as any[])
      out.push({
        kind: 'fix',
        key: `fix:${String(e.id).slice(0, 60)}`,
        tier: 'manager',
        title: L(
          `قررتَ إصلاح ${e.id} (${e.taskId}) ولم تأخذها مهمة بعد`,
          `You decided that ${e.id} (${e.taskId}) be put right, and no task has taken it up yet`
        ),
        body: texts([L('ما قلته', 'What you said'), str(e.decided?.said, 600)]),
        since: str(e.decided?.at, 40),
        does: [],
        say: [],
        hint: L('الخطوة للمدير: يضيف مهمة لها', 'The manager’s move: it adds a task for it'),
        exit: exitOf('list_fix', { entry: String(e.id) })
      });
    const tasks = d.currentTasks(),
      stage = main ? main.stages.find((s: any) => !s.closed) : null,
      run = stage ? d.exitRunNow(stage) : null;
    if (run)
      checks = {
        stage: stagePos(main, stage!.id),
        said: stageSaid(main, stage!.id),
        commit: short(run.commit),
        state: run.state === 'done' ? (run.passed ? 'passed' : 'failed') : 'unsure',
        failed: list(run.failed, 20, 200),
        round: typeof run.round === 'number' ? run.round : null,
        tries: typeof run.tries === 'number' ? run.tries : null,
        why: str(run.why, 400),
        at: str(run.endedAt ?? run.at, 40)
      };
    else if (stage?.exitChecks && tasks.length && tasks.every(finished)) {
      const why = d.stageWorkOpen(stage);
      if (why)
        checks = {
          stage: stagePos(main, stage!.id),
          said: stageSaid(main, stage!.id),
          state: 'cannot',
          why: str(why, 400)
        };
    }
    if (
      on.alone &&
      stage &&
      tasks.length &&
      tasks.every(finished) &&
      !on.list.waits.length &&
      !d.exitJobOpen() &&
      !d.decisionTarget()
    )
      out.push({
        kind: 'next_plan',
        key: `next:${String(stage.id).slice(0, 40)}`,
        tier: 'manager',
        title: L(
          `اكتملت الخطة والمرحلة ${stageSaid(main, stage.id)} مفتوحة: على المدير أن يكتب الخطة التالية`,
          `The plan is complete and stage ${stageSaid(main, stage.id)} is open: the manager writes the next plan`
        ),
        body: [],
        since: cur?.completed ?? null,
        does: [],
        say: [],
        hint: L('إن سكت المدير فافتح جلسته', 'If the manager stays silent, open its session'),
        exit: exitOf('manager_next')
      });
  }
  return { waits: out, deciding, checks };
}
const RISK: Record<string, L> = {
  security: L('خطر أمني', 'a security risk'),
  data_loss: L('خطر فقد بيانات', 'a risk of data loss'),
  other: L('خطر آخر', 'another risk'),
  unsaid: L('الخطر لم يُذكر', 'risk not said')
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
  role:
    a.kind === 'review' ? 'reviewer' : a.kind === 'execute' ? 'executor' : a.kind === 'decide' ? 'decider' : 'other',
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
      flying = b.attempts.filter(
        a => UNSETTLED.includes(a.state) && (!cur || cur.chain.includes(a.planHash) || a.kind === 'decide')
      ),
      checking = d.all('check-job').filter(j => ['prepared', 'started'].includes(j.state)).length,
      on = onwardOf(p),
      { waits, deciding, checks } = waitsOf(d, b, all, on),
      unfinished =
        !!cur && b.control.approved === b.plan?.hash && !b.control.paused && tasks.some(t => !CLOSED.includes(t.state)),
      // 0.16: the relay stays while the mandate stands and a stage is open, so that a manager between two plans is woken.
      watched = unfinished || (!!on?.alone && at >= 0),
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
            stage: stagePos(main, cur.stage?.id),
            // Each task of the open plan and its state now, for the small cells of the home card.
            tasks: tasks.map(t => ({ id: str(t.id, 60), state: stateNow(b, t) })),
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
            state: !b.relay.alive ? 'dead' : b.outage ? 'stuck' : 'alive', // v0.17.2: alive, and T3 does not answer it
            pid: b.relay.pid,
            by: b.relay.by,
            startedAt: b.relay.startedAt,
            needed: watched
          }
        : { state: 'off', needed: watched },
      waits: waits.filter(w => w.tier === 'owner'),
      stops: waits.filter(w => w.tier === 'manager'),
      // Under a mandate: a plan or an addition that the mandate decides, and where that stands. Not a wait for the owner.
      ...(deciding ? { deciding } : {}),
      // An approved plan with open work, nothing in flight and nothing waiting for the owner: time is passing and the record does not say why.
      idle: unfinished && !flying.length && !checking && !waits.some(w => !w.soft) ? { since: lastWork } : null,
      // A plan that ended (complete or abandoned) with none after it: nothing runs, by the record.
      ended:
        cur && ['complete', 'abandoned'].includes(cur.state)
          ? { state: cur.state, since: cur.completed ?? cur.abandoned?.at ?? null }
          : null,
      lastChange: last,
      // The last thing the work itself recorded, in any plan. `lastChange` also moves when the manager folder is refreshed or a relay starts.
      lastWork: stamps([
        ...b.attempts.flatMap(a => [a.createdAt, a.end]),
        ...b.inbox.map(e => e.time),
        ...b.events.filter(e => WORK_EVENTS.has(e.type)).map(e => e.time)
      ]),
      ...(m
        ? {
            mandate: {
              state: str(m.state, 20),
              at: str(m.at, 40),
              // The owner's words at their last act on it, and what went on under this grant, as `./director mandate` says them.
              said: str(m.said, 600),
              why: str(m.why, 400),
              machineIsolated: !!m.machineIsolated,
              plans: Number(on?.now?.plans) || 0,
              additions: Number(on?.now?.additions) || 0,
              ...(m.state === 'shadow' || on?.now?.shadow?.answered || on?.now?.shadow?.waiting
                ? {
                    shadow: {
                      agreed: Number(on!.now.shadow.agreed) || 0,
                      answered: Number(on!.now.shadow.answered) || 0,
                      waiting: Number(on!.now.shadow.waiting) || 0
                    }
                  }
                : {})
            }
          }
        : {}),
      // The exit checks of the stage that is open, as the report says them: passed, failed (and the round), judged nothing, or why they cannot run.
      ...(checks ? { stageChecks: checks } : {})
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
    stage: stagePos(d.mainPlan(), pl.stage?.id),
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
/**
 * A decision under the mandate: the five conditions, who judged each and what was read. In shadow the engine keeps what the decider said until
 * the owner has answered, so that the two can be compared: the page shows that it is on record, and nothing of it.
 */
function decisionRow(x: any, all: PlanRow[], on: Onward | null) {
  const hidden = !!x.shadow && !x.owner;
  return {
    id: str(String(x.id), 60),
    planKey: all.find(pl => pl.chain.includes(x.planHash))?.key ?? null,
    stage: x.stage != null ? String(x.stage).slice(0, 40) : null,
    at: str(x.at, 40),
    outcome: hidden ? null : str(x.outcome, 10),
    shadow: !!x.shadow,
    ...(hidden ? { hidden: true } : {}),
    ...(x.noJudgement ? { noJudgement: true } : {}),
    owner: str(x.owner, 20),
    criteria: hidden
      ? []
      : Object.entries(x.criteria ?? {})
          .slice(0, 8)
          .map(([k, c]: any) => ({
            name: k.slice(0, 40),
            verdict: str(c?.verdict, 10),
            by: str(c?.by, 10),
            evidence: str(c?.evidence, 800)
          }))
  };
}
/** What went on without the owner, for the project's screen: the plans the mandate approved, the stages the engine closed, and what happened since he last spoke. */
function onwardRows(d: Reader, b: Base, all: PlanRow[], main: any, on: Onward) {
  const passed = b.events.filter(e => e.type === 'plan_approved' && e.via === 'mandate'),
    words = b.events.findLast(e => typeof e.ownerSaid === 'string' && e.ownerSaid),
    after = (e: any) => !words || String(e.time) > String(words.time);
  return {
    decided: passed.map(e => {
      const x = typeof e.decision === 'string' ? d.get('decision', e.decision) : null,
        pl = all.find(q => q.chain.includes(e.hash));
      return {
        planKey: pl?.key ?? null,
        title: pl?.title ?? null,
        stage: stagePos(main, x?.stage ?? pl?.stage?.id),
        at: str(e.time, 40),
        added: !!e.amends,
        decision: x ? decisionRow(x, all, on) : null
      };
    }),
    closed: (main?.stages ?? [])
      .map((s: any, i: number) => ({ s, i }))
      .filter(({ s }: any) => s.closed?.via === 'mandate')
      .map(({ s, i }: any) => {
        const run = typeof s.closed.run === 'string' ? d.get('exit-run', s.closed.run) : null;
        return {
          index: i + 1,
          id: str(s.id, 40),
          said: stageSaid(main, s.id),
          title: str(s.title, 300),
          usable: str(s.usable, 600),
          at: str(s.closed.at, 40),
          evidence: str(s.closed.evidence, 2000),
          commit: short(s.closed.commit ?? run?.commit),
          branch: str(run?.branch, 200),
          checks: (Array.isArray(run?.results) ? run.results : []).slice(0, 40).map((r: any) => ({
            id: str(r.id, 300),
            ok: r.exitCode === 0 && !r.timedOut,
            ms: typeof r.ms === 'number' ? r.ms : null
          }))
        };
      }),
    // For a person who was away: since the last words of theirs on record, what went on.
    away: {
      since: str(words?.time, 40),
      said: str(words?.ownerSaid, 300),
      act: str(words?.type, 60),
      plans: passed.filter(e => after(e) && !e.amends).length,
      additions: passed.filter(e => after(e) && e.amends).length,
      tasks: b.inbox.filter(e => e.type === 'verified_done' && after(e)).length,
      stages: b.events.filter(e => e.type === 'stage_closed' && e.via === 'mandate' && after(e)).length,
      aside: b.events.filter(e => e.type === 'owner_accepted_findings' && e.via === 'mandate' && after(e)).length,
      held: b.events.filter(e => e.type === 'task_held' && after(e)).length
    }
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
        on = onwardOf(p),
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
              prState: prStateOf(dl.pr?.state)
            }
          : null,
        // The owner's list, as `./director list` gives it: every entry with what it is about and what he can say of it.
        reviewList: d.all('review-list').map(r => ({
          ...entryRow(r, all, main),
          // An entry he wanted put right is open until a task names it; then it says which.
          by: r.decided?.as === 'fix' ? str(d.answeredBy(r)?.id, 60) : null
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
        decisions: d.all('decision').map(x => decisionRow(x, all, on)),
        ...(on?.m ? { onward: onwardRows(d, b, all, main, on) } : {}),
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
  // A reason of the engine's is said in words; only an agent's or the owner's own words go as they are.
  if (whyOf(e.reason)) {
    delete o.reason;
    o.why = whyOf(e.reason);
  }
  if (e.cause != null) o.cause = causeOf(e.cause);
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
  RELAY_EVENTS = ['relay_died', 'relay_launchd', 'relay_error', 'relay_recovered'],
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
const WORK_EVENTS = new Set([...OWNER_EVENTS, ...MANAGER_EVENTS, ...ENGINE_EVENTS]);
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
/**
 * The mandate's decision on a plan, for its own row before the plan's first task: each run of the decider (it is a run like any other: sent,
 * ended, or ended with no judgement and why), and what was decided, with the five conditions. Nothing when no decision was ever asked for it.
 */
function decisionOf(d: Reader, b: Base, pl: PlanRow, all: PlanRow[], on: Onward | null): { decision?: any } {
  if (!on?.m) return {};
  const runs = b.attempts.filter(a => a.kind === 'decide' && pl.chain.includes(a.decides)),
    rows = d.all('decision').filter(x => x && pl.chain.includes(x.planHash));
  if (!runs.length && !rows.length) return {};
  const failed = new Map(
    b.events.filter(e => e.type === 'decision_run_failed' && e.attemptId).map(e => [String(e.attemptId), e])
  );
  return {
    decision: {
      runs: runs.map((a, i) => {
        const took = rows.find(x => x.attemptId === a.id),
          no = failed.get(a.id),
          running = UNSETTLED.includes(a.state);
        return {
          i,
          attemptId: a.id,
          a: ms(a.createdAt),
          b: ms(a.end) ?? ms(took?.at) ?? ms(no?.time),
          ...(running ? { running: true } : {}),
          ...roleName(b, a),
          added: a.decides !== pl.root,
          result: running
            ? 'running'
            : a.outcome === 'not_sent'
              ? 'not_sent'
              : took && !took.noJudgement
                ? 'decided'
                : 'no_judgement',
          ...(took && !took.noJudgement
            ? { outcome: took.shadow && !took.owner ? null : str(took.outcome, 10), id: str(took.id, 60) }
            : {}),
          // Why a run judged nothing, in the engine's own sentence; and what it waits for when it stands in its session.
          ...(no ? { why: str(no.why, 600) } : a.stuck_why ? { why: str(a.stuck_why, 600) } : {})
        };
      }),
      rows: rows.map(x => decisionRow(x, all, on)),
      // What code settled with no run at all (a failure the law's code can name goes back at once).
      byCode: rows.filter(x => !x.attemptId).length
    }
  };
}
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
        { checksOf, kept, passed } = stepFacts(p),
        waited = ownerWaits(b, pl),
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
                prState: prStateOf(dl.pr?.state)
              }
            : pl.delivery,
          from: pl.from,
          to: pl.to,
          open: pl.open
        },
        items: items.filter(i => i.a !== null).sort((x, y) => x.a - y.a),
        ...decisionOf(d, b, pl, plans(p), onwardOf(p)),
        // What runs now and whether anything watches it, on the plan in force only.
        live: pl.current
          ? (({ running, checking, relay, idle, ended, deciding }) => ({
              running,
              checking,
              relay,
              idle,
              ended,
              ...(deciding ? { deciding } : {}),
              plan: { state: pl.state }
            }))(summary(p, now))
          : null,
        tasks: tasks.map(t => {
          const r = runsOf(t.id),
            w = pl.current ? waitOfTask(p, d, b, t, pl.key, now) : null;
          return {
            id: str(t.id, 60),
            goal: str(t.goal, 400),
            state: stateOn(b, t, pl.current),
            ...taskMarks(t),
            reason: str(t.reason, 300),
            repairs: typeof t.repairs === 'number' ? t.repairs : 0,
            runs: r.length,
            dependsOn: list(t.dependsOn, 20, 60),
            verification: str(t.verification?.kind, 40),
            // The time agents and checks spent on it, as the engine saw the ends; not the time it waited.
            worked: r.reduce((n, a) => n + (ms(a.end) !== null ? Math.max(0, ms(a.end)! - ms(a.createdAt)!) : 0), 0),
            unwatched: r.some(a => a.unwatched),
            story: storyOf(b, pl, t, mine, waited, checksOf, kept),
            wait: w ? { tier: w.tier, title: w.title } : null
          };
        })
      };
    })
  };
}
/**
 * One task as the plan screen draws it: a group for each round (the execution or repair, its machine checks, its review), and between or
 * after them what waited for the owner, joined with the decision that ended it. Every step is named for what the record says it was.
 */
export type Step = {
  i: number;
  /** execute: the first send. repair: after a review or checks that failed. answer: after a run that stopped with a question. retry: any other new send. */
  type: 'execute' | 'repair' | 'answer' | 'retry' | 'checks' | 'review';
  attemptId: string;
  a: number;
  b: number | null;
  running?: boolean;
  endBy?: string | null;
  unwatched?: boolean;
  role?: string;
  model?: string | null;
  /**
   * What it came to, by the engine's own notice for the run. `asked`: it stopped with the agent's own words (in `reason`). `stopped`: with a
   * reason of the engine's (in `why`, in words). `settled`: the owner settled it (`resolved` says as what); a review so settled gave no
   * verdict. `none`: no result on record. A review is `pass` or `fail` only when the engine took it as one.
   */
  result: 'running' | 'reported' | 'asked' | 'stopped' | 'settled' | 'pass' | 'fail' | 'not_sent' | 'none';
  reason?: string | null;
  why?: L;
  /** A review that failed: how many of its findings block. null when this version of the record kept no findings for that round; never 0 for "not kept". */
  blocking?: number | null;
  resolved?: string | null;
  checks?: { all: number; failed: number; ms: number | null };
};
export type Group =
  | { kind: 'round'; n: number; steps: Step[] }
  | { kind: 'wait'; a: number; b: number | null }
  | {
      kind: 'owner';
      a: number;
      b: number;
      waited: number | null;
      decision: 'accepted';
      said: string | null;
      was: string | null;
      via: string | null;
    };
type Outcome = Pick<Step, 'result' | 'reason' | 'why' | 'blocking' | 'resolved'>;
const STOPS = [...STOPPED, 'needs_owner'];
/**
 * What a run came to, said once for the row, the panel and the task's own page. It is the engine's own notice for that run that says it
 * (the task's state when the run ended): `verified_done` is a pass; `needs_fix`, or a stop at the repair limit, is a review that failed; any
 * other stop is a stop, with its reason, whatever the reviewer's reply said (a pass the engine refused is not a pass). A run the owner
 * settled has no verdict. What a version kept of the reply (the task's last review, the attempt's result) only adds the count of findings.
 */
function outcomeOf(
  b: Base,
  a: any,
  t: any,
  kept: Map<string, { status: string | null; blocking: number | null }>
): Outcome {
  if (UNSETTLED.includes(a.state)) return { result: 'running' };
  if (a.outcome === 'not_sent') return { result: 'not_sent' };
  const told: any[] = b.toldOf.get(a.id) ?? [],
    own =
      b.ownOf.get(a.id) ??
      told.find(e =>
        ['verified_done', 'needs_fix', 'reported_done', 'accepted', 'held', ...STOPPED].includes(e.type)
      ) ??
      null,
    stop = (own && STOPS.includes(own.type) ? own : null) ?? told.find(e => STOPS.includes(e.type)) ?? null,
    settled = a.resolution_as ? { result: 'settled' as const, resolved: str(a.resolution_as, 20) } : null,
    said = (e: any): Outcome =>
      whyOf(e.reason)
        ? { result: 'stopped', why: whyOf(e.reason)! }
        : typeof e.reason === 'string' && e.reason
          ? { result: a.kind === 'review' ? 'stopped' : 'asked', reason: str(e.reason, 1200) }
          : { result: 'stopped' };
  if (a.kind === 'review') {
    if (own?.type === 'verified_done') return { result: 'pass' };
    if (
      own &&
      // 0.16: at the repair limit under a mandate the task is set aside (`accepted`) or held (`held`): the review failed either way.
      (['needs_fix', 'accepted', 'held'].includes(own.type) ||
        (STOPS.includes(own.type) && own.reason === 'repair_limit'))
    ) {
      const k =
        kept.get(a.id) ??
        (t?.lastReview?.attemptId === a.id
          ? { status: str(t.lastReview.status, 20), blocking: blockingOf(t.lastReview.findings) }
          : null);
      return { result: 'fail', blocking: k && k.status !== 'pass' ? k.blocking : null };
    }
    return settled ?? (stop ? said(stop) : { result: 'none' });
  }
  if (told.some(e => e.type === 'reported_done')) return { result: 'reported' };
  return settled ?? (stop ? said(stop) : { result: 'none' });
}
function storyOf(
  b: Base,
  pl: PlanRow,
  t: any,
  mine: any[],
  waits: Span[],
  ev: Map<string, { n: number; bad: number; ms: number | null }>,
  kept: Map<string, { status: string | null; blocking: number | null }>
): Group[] {
  const flat: (Step | { solo: Group; a: number })[] = [];
  let prev: Step | null = null,
    failed = false;
  for (const a of mine.filter(x => x.taskId === t.id && ms(x.createdAt) !== null)) {
    const running = UNSETTLED.includes(a.state),
      common = {
        i: 0,
        attemptId: a.id,
        a: ms(a.createdAt)!,
        b: ms(a.end),
        ...(running ? { running: true } : {}),
        endBy: a.endBy,
        ...(a.unwatched ? { unwatched: true } : {}),
        ...roleName(b, a)
      },
      o = outcomeOf(b, a, t, kept);
    if (a.kind === 'review') {
      const step: Step = { ...common, type: 'review', ...o };
      failed = step.result === 'fail';
      flat.push((prev = step));
      continue;
    }
    const type: Step['type'] = !prev ? 'execute' : failed ? 'repair' : prev.result === 'asked' ? 'answer' : 'retry',
      step: Step = { ...common, type: a.kind === 'execute' ? type : 'retry', ...o };
    failed = false;
    flat.push((prev = step));
    const c = ev.get(a.id);
    // A run with no machine check has no checks step: nothing ran, so nothing passed and nothing failed.
    if (c && c.n > 0) {
      // The checks of this run: after its end, for as long as the checks themselves took.
      const chk: Step = {
        ...common,
        type: 'checks',
        a: (ms(a.end) ?? ms(a.createdAt)!) + 1,
        b: null,
        result: c.bad ? 'fail' : 'pass',
        checks: { all: c.n, failed: c.bad, ms: c.ms }
      };
      delete chk.running;
      delete chk.unwatched;
      failed = c.bad > 0;
      flat.push(chk);
    }
  }
  // The stops of this task that waited for the owner, merged where they overlap, each joined with the decision that ended it.
  const merged: { a: number; b: number | null }[] = [];
  for (const w of waits.filter(w => w.why === 'stop' && w.ref === t.id).sort((x, y) => x.a - y.a)) {
    const l = merged.at(-1);
    if (l && w.a <= (l.b ?? Infinity)) l.b = l.b === null || w.b === null ? null : Math.max(l.b, w.b);
    else merged.push({ a: w.a, b: w.b });
  }
  const acc = ms(t.acceptance?.at),
    owner = (w: { a: number; b: number } | null): Group => ({
      kind: 'owner',
      a: w?.a ?? acc!,
      b: acc!,
      waited: w ? w.b - w.a : null,
      decision: 'accepted',
      said: str(t.acceptance.reason, 800),
      was: str(t.acceptance.was, 40),
      via: str(t.acceptance.via, 20)
    });
  let joined = false;
  for (const w of merged) {
    const ends = acc !== null && w.b !== null && Math.abs(w.b - acc) < 120000;
    joined = joined || ends;
    flat.push({ a: w.a, solo: ends ? owner({ a: w.a, b: w.b! }) : { kind: 'wait', a: w.a, b: w.b } });
  }
  if (acc !== null && !joined) flat.push({ a: acc, solo: owner(null) });
  // The runs keep the order the record has them in (two runs can carry one moment); a wait or a decision goes where its moment falls among them.
  let at = -Infinity;
  const keyed = flat.map((x, n) => ({ x, n, k: 'solo' in x ? x.a : (at = Math.max(at, x.a)) }));
  keyed.sort((p, q) => p.k - q.k || Number('solo' in p.x) - Number('solo' in q.x) || p.n - q.n);
  flat.splice(0, flat.length, ...keyed.map(e => e.x));
  const groups: Group[] = [];
  let n = 0,
    i = 0;
  for (const x of flat) {
    if ('solo' in x) {
      groups.push(x.solo);
      continue;
    }
    x.i = i++;
    const last = groups.at(-1);
    if (x.type !== 'checks' && x.type !== 'review') groups.push({ kind: 'round', n: ++n, steps: [x] });
    else if (last?.kind === 'round') last.steps.push(x);
    else groups.push({ kind: 'round', n: ++n, steps: [x] });
  }
  return groups;
}
/** Read once per change of the record and shared by every plan screen: on a record of 110 MB this is the costly part (every evidence row). */
const stepFacts = (p: Project) =>
  cached(p, 'stepFacts', d => {
    // For the steps of each task: how many checks a run had, how many failed and how long they took, counted in SQLite (the file list
    // beside them is never read); and the result a version kept on the attempt itself (0.14).
    const checksOf = new Map(
        d.db
          .prepare(
            `SELECT json_extract(e.value,'$.attemptId') att, json_extract(e.value,'$.passed') passed, count(r.key) n,
                 coalesce(sum(r.key IS NOT NULL AND (json_extract(r.value,'$.exitCode') IS NOT 0 OR coalesce(json_extract(r.value,'$.timedOut'),0)
                   OR json_extract(r.value,'$.spawnError') IS NOT NULL)),0) bad,
                 sum(coalesce(json_extract(r.value,'$.ms'),json_extract(r.value,'$.elapsedMs'))) ms
               FROM records e LEFT JOIN json_each(e.value,'$.results') r
               WHERE e.kind='evidence' GROUP BY e.rowid ORDER BY e.rowid`
          )
          .all()
          .map(r => [
            String(r.att),
            { n: Number(r.n), bad: Number(r.bad), ms: typeof r.ms === 'number' ? r.ms : null, passed: r.passed }
          ])
      ),
      passed = new Map([...checksOf].map(([k, v]) => [k, v.passed])),
      kept = new Map(
        d.db
          .prepare(
            `SELECT id, json_extract(records.value,'$.result.status') st,
                 CASE WHEN json_type(records.value,'$.result.findings')='array' THEN (SELECT count(*) FROM json_each(records.value,'$.result.findings') f
                   WHERE json_extract(f.value,'$.severity')='blocking') END bl
               FROM records WHERE kind='attempt' AND json_type(records.value,'$.result')='object'`
          )
          .all()
          .map(r => [String(r.id), { status: str(r.st, 20), blocking: typeof r.bl === 'number' ? r.bl : null }])
      );
    return { checksOf, kept, passed };
  });
const blockingOf = (f: unknown): number | null =>
  Array.isArray(f) ? f.filter((x: any) => x?.severity === 'blocking').length : null;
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
const TEXTS = `SELECT id, json_extract(value,'$.taskId') task, substr(json_extract(value,'$.prompt'),1,${PROMPT_MAX}) prompt,
    length(json_extract(value,'$.prompt')) n, json_extract(value,'$.direction') direction, json_extract(value,'$.team.how') how,
    json_extract(value,'$.result') result, json_extract(value,'$.resolution') resolution
  FROM records WHERE kind='attempt'`,
  // The check results of every round, with a bounded end of each output. The file list beside them is never read.
  EVIDENCE = `SELECT json_extract(e.value,'$.taskId') task, json_extract(e.value,'$.attemptId') att, json_extract(e.value,'$.passed') passed,
    (SELECT json_group_array(json_object('id',json_extract(r.value,'$.id'),'exitCode',json_extract(r.value,'$.exitCode'),
      'timedOut',json_extract(r.value,'$.timedOut'),'ms',coalesce(json_extract(r.value,'$.ms'),json_extract(r.value,'$.elapsedMs')),
      'spawnError',json_extract(r.value,'$.spawnError'),
      'out',substr(json_extract(r.value,'$.stdout'),-2000),'outN',length(json_extract(r.value,'$.stdout')),
      'err',substr(json_extract(r.value,'$.stderr'),-2000),'errN',length(json_extract(r.value,'$.stderr'))))
     FROM json_each(e.value,'$.results') r) results
  FROM records e WHERE e.kind='evidence'`;
/** The bounded part of each prompt, cut in SQLite: the whole text never leaves the record. */
const attemptTexts = (d: Reader, id: string) =>
    new Map<string, any>(
      d.db
        .prepare(`${TEXTS} AND json_extract(value,'$.taskId')=?`)
        .all(id)
        .map(r => [String(r.id), r])
    ),
  evidenceRows = (d: Reader, id: string): any[] =>
    d.db.prepare(`${EVIDENCE} AND json_extract(e.value,'$.taskId')=? ORDER BY e.rowid`).all(id);
/** The same for every task at once: one pass over the runs and one over the evidence, where a pass per task read the whole record each time. */
const taskFacts = (p: Project) =>
  cached(p, 'taskFacts', d => {
    const evidence = new Map<string, any[]>();
    for (const r of d.db.prepare(`${EVIDENCE} ORDER BY e.rowid`).all())
      evidence.set(String(r.task), [...(evidence.get(String(r.task)) ?? []), r]);
    return {
      texts: new Map<string, any>(
        d.db
          .prepare(TEXTS)
          .all()
          .map(r => [String(r.id), r])
      ),
      evidence
    };
  });
export function shapeTask(p: Project, key: string, id: string, now = Date.now()): any {
  if (!p.reader) return null;
  const pl = plans(p).find(x => x.key === key);
  if (!pl) return null;
  return cached(p, `task:${key}:${id}`, d => {
    const t = d.get('task', `${pl.tip}:${id}`);
    if (!t) return null;
    const b = base(p),
      mine = b.attempts.filter(a => a.taskId === id && pl.chain.includes(a.planHash)),
      { kept } = stepFacts(p),
      // Asked for this task alone; a snapshot, which shapes every task, reads them all in one pass first (taskFacts).
      all = p.cache.get('taskFacts') as ReturnType<typeof taskFacts> | undefined,
      texts = all ? all.texts : attemptTexts(d, id),
      evidence = (all ? (all.evidence.get(id) ?? []) : evidenceRows(d, id)).filter(r => mine.some(a => a.id === r.att)),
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
          // What the run came to: the same answer the plan screen gives for it.
          came: outcomeOf(b, a, t, kept),
          resolution:
            res && typeof res === 'object'
              ? { as: str(res.as, 20), basis: str(res.basis, 20), reason: str(res.reason, 800) }
              : null,
          checks: a.kind === 'execute' ? checksOf(a.id) : null
        };
      if (a.kind === 'execute' || !rounds.length) rounds.push({ n: rounds.length + 1, runs: [row] });
      else rounds.at(-1).runs.push(row);
    }
    const since = t.changedAll && typeof t.changedAll === 'object' ? t.changedAll : null,
      w = pl.current ? waitOfTask(p, d, b, t, pl.key, now) : null,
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
      state: stateOn(b, t, pl.current),
      ...taskMarks(t),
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
      ...(since
        ? {
            changedAll: {
              names: list(since.files, 200, 300),
              more: Number(since.more) || 0,
              outsidePlan: list(since.outsidePlan, 100, 300),
              unreported: list(since.unreported, 100, 300)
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
  "default-src 'none'; script-src 'self'; style-src 'self'; font-src 'self'; connect-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'";
const asset = (name: string) => readFileSync(join(HERE, name), 'utf8');
/** The page's fonts: IBM Plex Sans Arabic (SIL Open Font License 1.1, src/view/plex-OFL.txt), Arabic and Latin subsets in the two weights used. */
export const FONTS = ['plex-arabic-400.woff2', 'plex-arabic-600.woff2', 'plex-latin-400.woff2', 'plex-latin-600.woff2'];
/**
 * The fonts are kept as text: src/view/fonts.json holds each woff2 in base64, in lines of 120 characters, because the upgrade is applied with
 * `patch`, which carries no binary file. They are decoded once and served under their names, and embedded in the snapshot, exactly as files were.
 */
let decoded: Map<string, Buffer> | null = null;
export function fontBytes(): Map<string, Buffer> {
  if (!decoded) {
    const kept = JSON.parse(asset('fonts.json'));
    decoded = new Map(FONTS.map(f => [f, Buffer.from((kept[f] as string[]).join(''), 'base64')]));
  }
  return decoded;
}
export type Served = { url: string; port: number; server: Server; projects: Project[]; close: () => Promise<void> };
export async function serve(o: { files: string[]; port?: number; trust?: boolean; pollMs?: number }): Promise<Served> {
  const ps = projectsOf(o.files, { trust: o.trust }),
    streams = new Set<ServerResponse>(),
    files = { 'index.html': asset('index.html'), 'view.css': asset('view.css'), 'view.js': asset('view.js') },
    fonts = fontBytes();
  let port = 0,
    version = 0,
    // A read that met a lock: the next look tells the page to read again, whether or not the record changed meanwhile.
    again = false;
  const look = () => {
    let changed = false;
    for (const p of ps) changed = refresh(p) || changed;
    if (changed || again) version++;
    const tell = changed || again;
    again = false;
    return tell;
  };
  look();
  const send = (
    res: ServerResponse,
    code: number,
    type: string,
    body: string | Buffer,
    extra: Record<string, string> = {}
  ) => {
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
    // The fonts are four files named here; no other file of the folder is ever served.
    if (path.length === 1 && fonts.has(a))
      return send(res, 200, 'font/woff2', fonts.get(a)!, { 'Cache-Control': 'max-age=86400' });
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
    // Timer ticks tell the streams; a look made for a request must not swallow a change they have not been told.
    if (look()) for (const s of streams) s.write(`data: ${version}\n\n`);
    const p = b === 'p' ? ps.find(x => x.slug === c) : undefined;
    try {
      if (b === 'home' && path.length === 2) return json(res, { v: version, ...shapeHome(ps) });
      if (b !== 'p' || !p) return json(res, null);
      if (path.length === 3) return json(res, { v: version, ...shapeProject(p) });
      // A project that cannot be read answers each of its addresses with itself: the page then says why, on that screen.
      if (dd === 'plan' && path.length === 5) return json(res, p.reader ? shapePlan(p, e) : shapeProject(p));
      if (dd === 'plan' && f === 'task' && path.length === 7)
        return json(res, p.reader ? shapeTask(p, e, g) : shapeProject(p));
      return json(res, null);
    } catch (err: any) {
      // The record was written under the read, or is held: said once, the page keeps what it showed, and it is told to read again.
      if (/locked|busy/i.test(String(err?.message))) {
        again = true;
        return send(res, 503, 'application/json; charset=utf-8', '{"error":"locked"}');
      }
      // A record that opened and cannot be read further: its own screen says the cause, as the home screen does.
      if (p) {
        broken(p, err);
        return json(res, shapeProject(p));
      }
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
      if (p.reader) {
        taskFacts(p);
        for (const pl of plans(p)) {
          const plan = shapePlan(p, pl.key, now),
            tasks: any = {};
          for (const t of plan?.tasks ?? []) tasks[t.id] = shapeTask(p, pl.key, t.id, now);
          plansOut[pl.key] = { plan, tasks };
        }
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
  // The fonts go inside the file as data, so that the picture on another device is the one the owner saw here.
  const css = asset('view.css').replace(/url\((plex-[a-z]+-\d+\.woff2)\)/g, (_m, f) =>
      FONTS.includes(f) ? `url(data:font/woff2;base64,${fontBytes().get(f)!.toString('base64')})` : 'url()'
    ),
    js = asset('view.js'),
    block = JSON.stringify(data)
      .replace(/</g, '\\u003c')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029'),
    csp = `default-src 'none'; script-src ${sha(js)}; style-src ${sha(css)}; font-src data:; base-uri 'none'; form-action 'none'`;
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
