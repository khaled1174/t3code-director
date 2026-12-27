import { spawn } from 'node:child_process';
import { homedir } from 'node:os';
import { join, dirname } from 'node:path';
import { realpathSync } from 'node:fs';
import type { Director, Adapter, Observation, Before, Absence } from './director.ts';
import { knownAccess, retryTime, NotSent } from './director.ts';

/** `text`: the command prints text, not JSON (`t3 --version`); its standard output is returned as it is. */
type Call = (args: string[], input?: string, options?: { text?: boolean }) => Promise<any>;
export function cliCall(binary: string): Call {
  return (args, input, options) =>
    new Promise((resolve, reject) => {
      const p = spawn(binary, args, { shell: false, stdio: ['pipe', 'pipe', 'pipe'] });
      let out = '',
        err = '',
        done = false;
      // Output arrives in chunks cut at any byte. Decoding each chunk alone breaks a character that straddles two of them (seen with Arabic
      // keys); a stream decoder keeps the half until the rest arrives.
      p.stdout.setEncoding('utf8');
      p.stderr.setEncoding('utf8');
      const end = (e?: Error, value?: any) => {
        if (done) return;
        done = true;
        clearTimeout(timer);
        e ? reject(e) : resolve(value);
      };
      const timer = setTimeout(() => {
        p.kill('SIGKILL');
        end(new Error('T3 command timed out; delivery may be unknown'));
      }, 45000);
      p.stdout.on('data', (b: string) => {
        out += b;
        if (out.length > 4 * 1024 * 1024) {
          p.kill();
          end(new Error('T3 response too large'));
        }
      });
      p.stderr.on('data', (b: string) => {
        err = (err + b).slice(-2000);
      });
      p.on('error', (e: any) =>
        end(
          ['ENOENT', 'EACCES', 'ENOTDIR', 'EPERM'].includes(e?.code)
            ? new NotSent(`T3 CLI could not start (${e.code}); nothing was sent`)
            : e
        )
      );
      p.on('close', code => {
        if (code !== 0) {
          end(new Error(`T3 CLI exit ${code}: ${err.replace(/https?:\/\/\S+/g, '[url]').slice(-500)}`));
          return;
        }
        if (options?.text) {
          end(undefined, out);
          return;
        }
        try {
          end(undefined, JSON.parse(out));
        } catch {
          end(new Error('Invalid T3 JSON response'));
        }
      });
      p.stdin.on('error', () => {});
      p.stdin.end(input ?? '');
    });
}
/**
 * The worker's final answer: the last JSON object in the text that carries the task identity and a status.
 * Models often add a sentence or a fence around it; an echoed contract (no status) is not a result.
 */
export function extractResult(text: unknown): any | null {
  if (typeof text !== 'string') return null;
  const ok = (v: any) =>
    v &&
    typeof v === 'object' &&
    !Array.isArray(v) &&
    typeof v.taskId === 'string' &&
    typeof v.attemptId === 'string' &&
    typeof v.status === 'string'
      ? v
      : null;
  try {
    const v = ok(
      JSON.parse(
        text
          .trim()
          .replace(/^```(?:json)?\s*\n?/, '')
          .replace(/\n?```$/, '')
      )
    );
    if (v) return v;
  } catch {}
  const starts: number[] = [];
  for (let i = text.lastIndexOf('{'); i >= 0 && starts.length < 400; i = i ? text.lastIndexOf('{', i - 1) : -1)
    starts.push(i);
  for (const i of starts) {
    let depth = 0,
      str = false,
      esc = false;
    for (let j = i; j < text.length; j++) {
      const c = text[j];
      if (str) {
        if (esc) esc = false;
        else if (c === '\\') esc = true;
        else if (c === '"') str = false;
        continue;
      }
      if (c === '"') str = true;
      else if (c === '{') depth++;
      else if (c === '}' && --depth === 0) {
        try {
          const v = ok(JSON.parse(text.slice(i, j + 1)));
          if (v) return v;
        } catch {}
        break;
      }
    }
  }
  return null;
}
/**
 * The environment id T3 puts in a thread link, whatever the link's shape: https://.../threads/<env>/<thread>,
 * t3code://threads/<env>/<thread>, t3-thread://v2/<env>/<thread>, or the same wrapped as [title](link).
 * It is the path segment just before the thread id.
 */
export function environmentOf(link: unknown, threadId: string): string | null {
  if (typeof link !== 'string') return null;
  // Hosted links percent-encode ids (mcp:… becomes mcp%3A…): every segment is decoded before it is compared, never after.
  const decode = (s: string) => {
    try {
      return decodeURIComponent(s);
    } catch {
      return s;
    }
  };
  const url = (/\]\(([^)]+)\)\s*$/.exec(link)?.[1] ?? link).split(/[?#]/)[0],
    parts = url.split('/').filter(Boolean).map(decode),
    i = parts.lastIndexOf(threadId);
  return i < 1 ? null : parts[i - 1] || null;
}
// Statuses known to mean "still working"; anything else unrecognized keeps the run observed but is surfaced once.
const LIVE = new Set([
  'running',
  'queued',
  'pending',
  'starting',
  'working',
  'streaming',
  'active',
  'in_progress',
  'busy'
]);
// Statuses that would mean the agent stopped to ask the user. None was seen from T3 0.1.13, which reports an open question through
// pendingRequestCount and leaves the status at "running"; these are a guard for other versions.
const ASKING = new Set([
  'waiting',
  'waiting_for_input',
  'awaiting_input',
  'needs_input',
  'requires_action',
  'awaiting_approval'
]);
// Statuses known to mean a thread's work is over. A sub-agent shown in any other status is not known to be finished.
const OVER = new Set(['completed', 'failed', 'error', 'errored', 'interrupted', 'cancelled', 'rolled_back', 'idle']);
const ordinalOf = (runId: unknown) => {
  const m = typeof runId === 'string' ? /^(.+):ordinal:(\d+)$/.exec(runId) : null;
  return m ? { base: m[1], n: Number(m[2]) } : null;
};
// The line a coordinator writes after delegating, so the record can look at the sub-agent thread itself.
const NAMED = /^[ \t]*DELEGATED-THREAD:[ \t]*(\S+)[ \t]*$/gm,
  KID_CAP = 40;
/** One sub-agent session as T3 shows it now, reduced to what matters for "is anyone still writing": nothing is assumed finished. */
type Kid = {
  id: string;
  title: string;
  state: 'working' | 'asking' | 'quiet' | 'unread';
  why?: string;
  items?: number;
};
/**
 * What one `thread show` of a named sub-agent says. A read that comes back without that thread, or shows it under another coordinator
 * or project, proves nothing about the sub-agent the coordinator named: it is "unread", never "finished". The real shape
 * (tests/fixtures/t3-0.1.13/08) has `parentThreadId` equal to the coordinator's thread id and `relationshipToParent: "subagent"`.
 * A top-level `error` beside a thread is that thread's own last error (file 04), not a failed read: the status still decides.
 */
function childState(id: string, y: any, parent: string, projectId: string): Kid {
  const c = y?.thread,
    title = typeof c?.title === 'string' ? c.title.trim().slice(0, 80) : '',
    items = typeof c?.itemCount === 'number' ? { items: c.itemCount as number } : {};
  const unread = (why: string): Kid => ({
    id,
    title,
    state: 'unread',
    why: `sub-agent session ${id} ${why}`,
    ...items
  });
  if (!c || typeof c !== 'object')
    return unread(
      `was not shown by T3${y?.error ? ` (${String(typeof y.error === 'string' ? y.error : JSON.stringify(y.error)).slice(0, 120)})` : ''}`
    );
  if (c.threadId !== id) return unread('was not shown by T3 (another thread came back)');
  if (c.projectId !== projectId) return unread('is shown by T3 in another project');
  if (c.parentThreadId !== parent || (c.relationshipToParent ?? 'subagent') !== 'subagent')
    return unread(
      `is not shown by T3 as a sub-agent of this coordinator (parent: ${typeof c.parentThreadId === 'string' ? c.parentThreadId.slice(0, 80) : 'none'})`
    );
  const p = typeof c.pendingRequestCount === 'number' ? c.pendingRequestCount : null,
    status = typeof c.status === 'string' ? c.status : '';
  // As for the coordinator: where T3 gives the count, it alone says someone is asked; a waiting-like status with none open is working.
  // A thread in a finished status is not asking, whatever count it still carries.
  if (!OVER.has(status) && (p !== null ? p > 0 : ASKING.has(status))) return { id, title, state: 'asking', ...items };
  if (c.activeRunId || LIVE.has(status) || ASKING.has(status)) return { id, title, state: 'working', ...items };
  // Finished turn, background work still pending: not finished.
  if (Array.isArray(c.pendingBackgroundTasks) && c.pendingBackgroundTasks.length)
    return { id, title, state: 'working', why: `sub-agent session ${id} has background work pending`, ...items };
  if (OVER.has(status)) return { id, title, state: 'quiet', ...items };
  return unread(`is in a status the record does not know as finished (${status.slice(0, 40) || 'none'})`);
}
/**
 * v0.13.6: the T3 versions this engine was verified with, each from its source at the release tag (docs/T3-0.1.16-COMPAT.md), and what
 * an absent `pendingBackgroundTasks` and an absent `blockedOnThreadWait` in `t3 thread show --json` mean there. `omitsEmpty`: the version
 * leaves them out when there is none (0.1.16: OrchestratorMcpService.ts, threadDetail, lines 1232-1233), so absent is `[]` and `false`.
 * The others always print both (threadBackgroundWork): absent there is not something they do, and stays unknown. A nightly is listed only
 * when its tag names the same commit as the release. Any other version, or one that could not be read: absent is unknown, as before.
 */
export const T3_VERIFIED: Readonly<Record<string, { omitsEmpty: boolean }>> = {
  '0.1.13': { omitsEmpty: false },
  '0.1.13-nightly.20261126.5305': { omitsEmpty: false },
  '0.1.14': { omitsEmpty: false },
  '0.1.14-nightly.20261205.5772': { omitsEmpty: false },
  '0.1.15': { omitsEmpty: false },
  '0.1.15-nightly.20261208.5887': { omitsEmpty: false },
  '0.1.16': { omitsEmpty: true },
  '0.1.16-nightly.20261212.6106': { omitsEmpty: true },
  // v0.13.10: 0.1.17 builds the thread detail with the same function as 0.1.16, unchanged (docs/T3-0.1.17-COMPAT.md). The nightly is the
  // release's own commit.
  '0.1.17': { omitsEmpty: true },
  '0.1.17-nightly.20261219.6451': { omitsEmpty: true }
};
const VERIFIED_LIST = Object.keys(T3_VERIFIED)
  .filter(v => !v.includes('-'))
  .join(', ');
/**
 * The version `t3 --version` prints: `t3 v0.1.16` (0.1.15 and 0.1.16, cliVersion.ts; it says it prints what Effect's `Command.run` prints,
 * which is what 0.1.13 and 0.1.14 use), with colour codes only on a terminal. Anything else is not a version: null.
 */
export function parseT3Version(text: unknown): string | null {
  if (typeof text !== 'string') return null;
  const m = /^(?:t3[ \t]+)?v?(\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?)$/.exec(text.replace(/\x1b\[[0-9;]*m/g, '').trim());
  return m ? m[1] : null;
}
const triple = (v: string) => v.split('-')[0].split('.').map(Number);
const after = (a: number[], b: number[]) => {
  for (let i = 0; i < 3; i++) if (a[i] !== b[i]) return a[i] > b[i];
  return true;
};
/** The newest verified release: the one a newer T3 is read as when its output keeps the same shape. */
export const T3_NEWEST = Object.keys(T3_VERIFIED)
  .filter(v => !v.includes('-'))
  .reduce((a, b) => (after(triple(b), triple(a)) ? b : a));
/**
 * v0.13.10: the fields the engine reads from `thread show`, with their types. A T3 newer than every verified one whose thread detail still
 * carries all of them is read as the newest verified one; one that lost or changed any of them is a real change and stops as before.
 */
const T3_SHAPE: [string, (x: unknown) => boolean][] = [
  ['threadId', x => typeof x === 'string'],
  ['projectId', x => typeof x === 'string'],
  ['status', x => typeof x === 'string'],
  ['latestRunId', x => x === null || typeof x === 'string'],
  ['activeRunId', x => x === null || typeof x === 'string'],
  ['runCount', x => typeof x === 'number'],
  ['itemCount', x => typeof x === 'number'],
  ['pendingRequestCount', x => typeof x === 'number'],
  ['archived', x => typeof x === 'boolean'],
  ['worktreePath', x => x === null || typeof x === 'string'],
  ['parentThreadId', x => x === null || typeof x === 'string']
];
export function t3ShapeLost(t: any): string[] {
  return T3_SHAPE.filter(
    ([k, ok]) => !t || typeof t !== 'object' || !Object.prototype.hasOwnProperty.call(t, k) || !ok(t[k])
  ).map(([k]) => k);
}
/**
 * v0.13.10: a T3 newer than every verified one, whose thread detail has the shape the engine reads, is read as the newest verified one
 * instead of stopping the project at every T3 update. Its absent `pendingBackgroundTasks` is then read as none, as on the newest.
 */
export function readAsNewest(version: string | null, t: any): string | null {
  if (!version || T3_VERIFIED[version] || !after(triple(version), triple(T3_NEWEST))) return null;
  return t3ShapeLost(t).length ? null : T3_NEWEST;
}
/** Why an absent `pendingBackgroundTasks` is not read as none: one sentence for the manager, naming the version or that it was not read. */
function unverifiedT3(version: string | null, t?: any) {
  const lost =
    version && T3_VERIFIED[version] === undefined && after(triple(version), triple(T3_NEWEST)) ? t3ShapeLost(t) : [];
  return `${
    !version
      ? 'the T3 version could not be read (`t3 --version`)'
      : lost.length
        ? `T3 ${version} is newer than this engine's newest verified version, but its thread detail lost or changed what the engine reads (${lost.join(', ')})`
        : `T3 ${version} is older than this engine's newest verified version and not one it was verified with`
  } (verified: ${VERIFIED_LIST}), so its silence on background work is not read as none: a stop for the owner (update Project Director, or use a verified T3), never a reason to send outside the record or to wrap \`t3\``;
}
const waitingText = (k: Kid) => `sub-agent session ${k.id}${k.title ? ` (${k.title})` : ''} is waiting for the owner`;
export class CliAdapter implements Adapter {
  director: Director;
  call: Call;
  proven = new Map<string, number>();
  private t3: { version: string | null; at: number } | null = null;
  constructor(director: Director, options: { call?: Call; binary?: string } = {}) {
    this.director = director;
    this.call = options.call ?? cliCall(options.binary ?? process.env.T3_BIN ?? join(homedir(), '.t3', 'bin', 't3'));
  }
  expected(threadId: string) {
    const b = this.director.binding();
    if (threadId === b.manager.threadId) return { ...b.manager, environmentId: b.environmentId };
    const s = this.director.get('session', threadId);
    if (!s) throw new Error('unregistered session');
    return { ...s, environmentId: b.environmentId };
  }
  async read(threadId: string, messages = 100) {
    return this.readExpected(threadId, this.expected(threadId), messages);
  }
  async readExpected(threadId: string, expected: any, messages = 100) {
    const x = await this.call(['thread', 'show', threadId, '--messages', String(messages), '--json']);
    const t = x?.thread;
    if (!t || t.threadId !== threadId || t.projectId !== expected.projectId)
      throw new Error('live project or thread mismatch');
    const env = environmentOf(t.link, threadId);
    if (env !== expected.environmentId) throw new Error('live environment unavailable or changed');
    const workspace = realpathSync(t.worktreePath ?? expected.workspace);
    if (workspace !== expected.workspace) throw new Error('live workspace changed');
    const proof = `${threadId}\0${expected.projectId}\0${workspace}`;
    if (!t.worktreePath && !((this.proven.get(proof) ?? 0) > Date.now())) {
      // The base is chosen by the project the thread must belong to, never by which thread id is registered today:
      // a replacement manager session is a new id in the same management project.
      const b = this.director.binding(),
        bases = [
          expected.projectId === b.manager.projectId ? b.manager.workspace : null,
          expected.projectId === b.projectId ? b.root : null
        ];
      if (!bases.includes(workspace)) throw new Error('former worktree is not a verified base workspace');
      const members = await this.call(['thread', 'list', '--project', workspace, '--json']);
      if (
        !Array.isArray(members) ||
        !members.some((m: any) => m.threadId === threadId && m.projectId === expected.projectId)
      )
        throw new Error('base workspace project unavailable');
      try {
        const parent = await this.call(['thread', 'list', '--project', dirname(workspace), '--json']);
        if (!Array.isArray(parent)) throw new Error('parent project unavailable');
        if (parent.some((m: any) => m.projectId === expected.projectId))
          throw new Error('workspace is a subdirectory, not the live project root');
      } catch (e: any) {
        if (!/No T3 Code project matches/.test(e.message)) throw e;
      }
      // Two extra CLI processes per read, every poll, is churn: the proof holds for a minute for the same thread and path.
      this.proven.set(proof, Date.now() + 60000);
    }
    return { ...x, workspace, environmentId: env };
  }
  /**
   * v0.13.6: the version of the \`t3\` this adapter calls, through the same call as everything else. Read once per process, and only when
   * a field whose absence depends on it is absent; a version that could not be read is asked again after a minute (a relay lives long).
   */
  async t3Version(): Promise<string | null> {
    if (this.t3 && (this.t3.version !== null || Date.now() - this.t3.at < 60000)) return this.t3.version;
    let version: string | null = null;
    try {
      version = parseT3Version(await this.call(['--version'], undefined, { text: true }));
    } catch {
      /* a missing binary, a non-zero exit: unknown */
    }
    this.t3 = { version, at: Date.now() };
    return version;
  }
  /**
   * What a \`thread show\` says about the thread's background work. A present field is read as it is on every version. An absent one is none
   * only on a version that leaves it out when empty (T3_VERIFIED); otherwise it is unknown, and \`why\` says so in the manager's words.
   */
  /** v0.13.10: kept once per version, so the report can say which T3 is read as which. */
  private readAs(version: string, as: string) {
    try {
      if (!this.director.all('event').some((e: any) => e.type === 't3_read_as' && e.version === version))
        this.director.event('t3_read_as', { version, as });
    } catch {}
  }
  async background(t: any): Promise<{ live: boolean | null; blocked: any; why?: string }> {
    const has = (k: string) => !!t && typeof t === 'object' && Object.prototype.hasOwnProperty.call(t, k);
    let live: boolean | null = Array.isArray(t?.pendingBackgroundTasks) ? t.pendingBackgroundTasks.length > 0 : null,
      blocked = t?.blockedOnThreadWait ?? null,
      why: string | undefined;
    // The version is asked for only when the field that decides work is absent; for \`blockedOnThreadWait\` alone (it decides nothing that
    // \`pendingRequestCount\` does not, and is kept as what T3 said) a version already read is used, and none is asked for.
    if (!has('pendingBackgroundTasks') || (!has('blockedOnThreadWait') && this.t3?.version)) {
      const version = has('pendingBackgroundTasks') ? this.t3!.version : await this.t3Version(),
        known = version !== null ? T3_VERIFIED[version] : undefined;
      const like = known ? null : readAsNewest(version, t);
      if (known?.omitsEmpty || like) {
        if (!has('pendingBackgroundTasks')) live = false;
        if (!has('blockedOnThreadWait')) blocked = false;
        if (like) this.readAs(version!, like);
      } else if (!has('pendingBackgroundTasks') && !known) why = unverifiedT3(version, t);
    }
    return { live, blocked, ...(why ? { why } : {}) };
  }
  /** What T3 itself says about a thread that is not registered yet: used once, to adopt a project without hand-written identifiers. */
  /** The threads T3 lists for the project rooted at this folder. */
  async threadsIn(folder: string): Promise<any[]> {
    const x = await this.call(['thread', 'list', '--project', folder, '--json']);
    return Array.isArray(x) ? x : [];
  }
  async describe(threadId: string) {
    const x = await this.call(['thread', 'show', threadId, '--messages', '0', '--json']),
      t = x?.thread;
    if (!t || t.threadId !== threadId || typeof t.projectId !== 'string')
      throw new Error(`T3 does not show thread ${threadId}`);
    const env = environmentOf(t.link, threadId);
    if (!env) throw new Error(`T3 did not report an environment for thread ${threadId}`);
    return {
      threadId,
      projectId: t.projectId as string,
      environmentId: env,
      worktreePath: (t.worktreePath ?? null) as string | null,
      model: (typeof t.model === 'string' ? t.model : undefined) as string | undefined,
      status: t.status as string,
      access: knownAccess(t.runtimeMode),
      archived: !!t.archived
    };
  }
  async inspect(threadId: string) {
    const x = await this.read(threadId, 0),
      t = x.thread,
      bg = await this.background(t);
    return {
      threadId: t.threadId,
      projectId: t.projectId,
      environmentId: x.environmentId!,
      workspace: x.workspace,
      status: t.status,
      model: t.model,
      archived: t.archived,
      // v0.14.0: present since 0.1.13; a value this engine does not know is unknown, like an absent one.
      access: knownAccess(t.runtimeMode),
      hasLiveChildren: bg.live,
      ...(bg.why ? { backgroundUnknown: bg.why } : {}),
      // v0.13.6: T3 0.1.16's \`thread send\` answers an open question with the message instead of starting a run (cli/thread.ts, 1173-1188).
      pendingRequestCount: typeof t.pendingRequestCount === 'number' ? t.pendingRequestCount : undefined,
      runCount: typeof t.runCount === 'number' ? t.runCount : undefined,
      latestRunId: typeof t.latestRunId === 'string' ? t.latestRunId : t.latestRunId === null ? null : undefined
    };
  }
  async send(threadId: string, prompt: string, marker: string) {
    try {
      this.expected(threadId);
    } catch (e: any) {
      throw new NotSent(e.message);
    }
    if (!prompt.startsWith(marker + '\n')) throw new NotSent('missing dispatch marker');
    const r = await this.call(['thread', 'send', threadId, '-', '--json'], prompt);
    if (r?.delivery === 'answered')
      throw new Error(
        'T3 took the dispatch as the answer to a question open in the session, not as a new run (T3 0.1.16 does this); read the session in T3'
      );
    if (r.threadId !== threadId || typeof r.runId !== 'string' || !r.runId)
      throw new Error('T3 receipt missing exact run id');
    return { threadId, runId: r.runId };
  }
  /**
   * `known`: sub-agent sessions already seen named by this run. They are looked at whether or not the naming message is still in what is read.
   * `deep`: the record needs to know that the whole history of this run was read (`history` in the answer). `seen`: what an earlier
   * deep look found, and the thread's mark then; unchanged mark, nothing was written since, so it still holds without reading again.
   * `marker`: the attempt's dispatch marker; only the message that carries it proves the history was read back to the send.
   */
  async observe(
    threadId: string,
    runId: string,
    known: string[] = [],
    options: { deep?: boolean; seen?: { mark: string; state: string }; marker?: string } = {}
  ): Promise<Observation> {
    const seenKids = { ids: [...known] },
      o = await this.look(threadId, runId, seenKids, options);
    return seenKids.ids.length ? { ...o, subagents: seenKids.ids } : o;
  }
  private async look(
    threadId: string,
    runId: string,
    seenKids: { ids: string[] },
    options: { deep?: boolean; seen?: { mark: string; state: string }; marker?: string } = {}
  ): Promise<Observation> {
    let x = await this.read(threadId),
      history: Observation['history'],
      deeper = false;
    // The whole history of the run was read when the attempt's own dispatch message is in what was read: every line the run wrote since
    // is there too. Another user message that carries the same run id is not that message, and without the marker nothing proves it.
    const dispatched = (y: any) =>
      !!options.marker &&
      (y.messages ?? []).some(
        (m: any) =>
          m.role === 'user' &&
          m.runId === runId &&
          typeof m.text === 'string' &&
          m.text.startsWith(options.marker + '\n')
      );
    const markOf = (y: any) =>
      typeof y.thread?.latestRunId === 'string' && typeof y.thread?.itemCount === 'number'
        ? `${y.thread.latestRunId}#${y.thread.itemCount}`
        : undefined;
    if (dispatched(x)) history = 'complete';
    else if (options.deep) {
      // An earlier answer holds while the thread is unchanged, and only when this read still reaches the followed run: without its messages
      // the run cannot be followed into the runs T3 started after it, so the long read is made again.
      const linked = x.thread?.latestRunId === runId || (x.messages ?? []).some((m: any) => m.runId === runId);
      if (
        linked &&
        options.seen &&
        options.seen.mark === markOf(x) &&
        (options.seen.state === 'complete' || options.seen.state === 'truncated')
      )
        history = options.seen.state;
      else {
        // Three outcomes, never two: read whole; longer than T3 lets us read (truncated, a fact that does not get better); or the read
        // failed (transient: not spent, asked again at the next look). A refusal for size tries the smaller read; any other failure is "failed".
        deeper = true;
        let failed = false;
        for (const n of [1000, 400]) {
          try {
            x = await this.read(threadId, n);
            history = dispatched(x) ? 'complete' : failed ? 'failed' : 'truncated';
            break;
          } catch (e: any) {
            if (!/too large/i.test(String(e?.message))) failed = true;
            history = failed ? 'failed' : 'truncated';
          }
        }
      }
    }
    // The followed run is not the latest and is not in what was read: read deeper once before concluding anything about later runs.
    if (!deeper && x.thread.latestRunId !== runId && !(x.messages ?? []).some((m: any) => m.runId === runId)) {
      try {
        x = await this.read(threadId, 400);
        if (dispatched(x)) history = 'complete';
      } catch {
        /* history too large to read: nothing more is known */
      }
    }
    const proof = history ? { history, ...(markOf(x) ? { historyMark: markOf(x) } : {}) } : {};
    const t = x.thread,
      msgs: any[] = x.messages ?? [],
      bg = await this.background(t),
      children = bg.live,
      unsaid = bg.why ? { backgroundUnknown: bg.why } : {};
    // While an agent's question or approval card is open, T3 0.1.13 keeps status "running" and the run active; the one field that
    // changes is pendingRequestCount (tests/fixtures/t3-0.1.13, files 01 and 02). Where T3 reports that count it alone says whether
    // someone is being asked: a waiting-like status with no request open is a thread waiting for its delegated work, not for a person
    // (first live delegation, files 07-10). The status is the signal only for a T3 that reports no count. A thread blocked on a thread
    // it is waiting for (file 05) is working, not asking.
    const pending = typeof t.pendingRequestCount === 'number' ? t.pendingRequestCount : null;
    const asking = pending !== null ? pending > 0 : ASKING.has(t.status) && bg.blocked !== true;
    const seen = {
      status: typeof t.status === 'string' ? t.status.slice(0, 60) : null,
      activeRunId: t.activeRunId ?? null,
      latestRunId: t.latestRunId ?? null,
      runCount: typeof t.runCount === 'number' ? t.runCount : null,
      pendingRequestCount: pending,
      blockedOnThreadWait: bg.blocked
    };
    // T3's delegate_task is asynchronous: the coordinator ends its turn and T3 starts a new run in the same thread when the sub-agent
    // finishes ("Completion wakes this thread"). Such a wake run has no user message. Runs after the followed one that nobody
    // prompted are its continuation; a later run that carries a user message is somebody's new instruction and stays the owner's call.
    const runs = new Set<string>([runId]);
    let lost = false;
    if (t.latestRunId !== runId) {
      const from = ordinalOf(runId),
        to = ordinalOf(t.latestRunId),
        first = msgs.findIndex((m: any) => m.runId === runId);
      if (
        !from ||
        !to ||
        from.base !== to.base ||
        to.n <= from.n ||
        first < 0 ||
        msgs.slice(first).some((m: any) => m.role === 'user' && m.runId !== runId)
      )
        lost = true;
      else for (let n = from.n + 1; n <= to.n; n++) runs.add(`${from.base}:ordinal:${n}`);
    }
    const mine = (m: any) => typeof m.runId === 'string' && runs.has(m.runId);
    if (t.activeRunId && !runs.has(t.activeRunId)) lost = true;
    const active = !lost && typeof t.activeRunId === 'string';
    // Sub-agent threads are not in `t3 thread list` (file 09), but T3 shows one by id (file 08). The coordinator is told to name each.
    // Every named one is looked at. Past the cap the rest are not skipped in silence: they are reported as not read. While the coordinator
    // is not running, every look may be a decision, so each sub-agent is read now, never from the few seconds' memory. A run that cannot
    // be followed any more (somebody started another run in the coordinator's session) still has the sub-agents the record knows: they are
    // read like any other, and one at work is work.
    let named = [
      ...new Set([
        ...seenKids.ids,
        ...(lost
          ? []
          : msgs
              .filter((m: any) => m.role === 'assistant' && mine(m))
              .flatMap((m: any) => [...String(m.text ?? '').matchAll(NAMED)].map(k => k[1])))
      ])
    ];
    let kids = named.length ? await this.namedChildren(threadId, t.projectId, named.slice(0, KID_CAP), !active) : [];
    // T3 may list sub-agent sessions under the coordinator (the live trial of 0.7.0 saw them in its own thread list; whether this command
    // line lists them is not known). One it lists is kept with the attempt like a named one, working or asking, and read at every look.
    // Looked for while the coordinator runs, and when it does not and no known sub-agent works or asks: the moments a look can conclude.
    if (!lost && (active || !kids.some(k => k.state === 'working' || k.state === 'asking'))) {
      const extra = (await this.listedChildren(threadId, x.workspace)).filter(id => !named.includes(id)),
        room = Math.max(0, KID_CAP - Math.min(named.length, KID_CAP));
      if (extra.length) {
        kids = [
          ...kids,
          ...(room ? await this.namedChildren(threadId, t.projectId, extra.slice(0, room), !active) : [])
        ];
        named = [...named, ...extra];
      }
    }
    seenKids.ids = named;
    const unread = [
      ...kids.filter(k => k.state === 'unread').map(k => k.why!),
      ...(named.length > KID_CAP
        ? [`${named.length - KID_CAP} more named sub-agent sessions were not looked at (${KID_CAP} at most)`]
        : [])
    ];
    const busy = kids.some(k => k.state === 'working' || k.state === 'asking');
    if (lost)
      return {
        runId,
        status: 'unknown',
        hasLiveChildren: busy ? true : children,
        ...(busy ? {} : unsaid),
        reason: 'newer_or_missing_run',
        seen,
        ...proof,
        ...(unread.length ? { subagentsUnknown: unread } : {})
      };
    // Everyone with a question open is reported: the coordinator's own request and each sub-agent's, side by side (seen live: the coordinator
    // opened its own copy of its sub-agent's question; showing only one hid the other). A sub-agent that asks again keeps the same line in
    // `detail`: its own item count is what moves, so that is its mark. A coordinator with sub-agents has none: T3 adds items to its thread
    // each time a sub-agent asks or finishes while its own request stays open (188, 189, 190 in the live trial). A session that works alone
    // (no sub-agent known in this run) keeps its item count as its mark: nothing else moves it, and that is the only way to tell a second
    // question, asked right after the answer and before the next look, from the first (the owner's own finding in v0.6.1).
    const stuck = kids.filter(k => k.state === 'asking');
    const waitOn = (): Observation => {
      const detail = [
        ...(asking && stuck.length ? [`the coordinator session ${threadId} is waiting for the owner`] : []),
        ...stuck.map(waitingText)
      ];
      return {
        runId,
        status: 'waiting',
        hasLiveChildren: stuck.length ? true : children,
        reason: 'input_required',
        ...(detail.length ? { detail } : {}),
        asking: [...(asking ? [threadId] : []), ...stuck.map(k => k.id)],
        questions: [
          ...(asking
            ? [
                {
                  session: threadId,
                  ...(!named.length && typeof t.itemCount === 'number' ? { mark: t.itemCount } : {})
                }
              ]
            : []),
          ...stuck.map(k => ({ session: k.id, ...(typeof k.items === 'number' ? { mark: k.items } : {}) }))
        ],
        seen
      };
    };
    if (asking || stuck.length) return waitOn();
    if (active) return { runId, status: 'running', hasLiveChildren: children };
    // No run is active. Live delegated work comes first: "a finished turn with live child work is not done", whatever was written.
    if (kids.some(k => k.state === 'working'))
      return { runId, status: 'running', hasLiveChildren: true, reason: 'delegated_work', seen, ...proof };
    if (pending === 0 && ASKING.has(t.status))
      return { runId, status: 'running', hasLiveChildren: null, reason: 'delegated_work', seen };
    // The final answer is the last message of the followed run or its continuation that carries one; earlier progress JSON does not win.
    const answer = msgs
      .filter((m: any) => m.role === 'assistant' && mine(m))
      .map((m: any) => ({ run: m.runId as string, result: extractResult(m.text) }))
      .filter(r => r.result)
      .pop();
    const result = answer?.result ?? undefined,
      resultRunId = answer && answer.run !== runId ? answer.run : undefined;
    // A report was written but cannot be read (seen live: quotes inside the summary left unescaped). That is not a turn that ended in silence.
    const unreadableReport =
      !result &&
      msgs.some(
        (m: any) =>
          m.role === 'assistant' &&
          mine(m) &&
          /"attemptId"\s*:/.test(String(m.text ?? '')) &&
          /"status"\s*:/.test(String(m.text ?? ''))
      )
        ? true
        : undefined;
    const known =
      (
        {
          completed: 'completed',
          failed: 'failed',
          error: 'failed',
          errored: 'failed',
          interrupted: 'interrupted',
          cancelled: 'interrupted',
          rolled_back: 'interrupted'
        } as any
      )[t.status] ?? (ASKING.has(t.status) ? 'waiting' : undefined);
    // "idle" is what the engine itself accepts as not busy, so it must never be read as running.
    const error = typeof x.error === 'string' ? x.error : JSON.stringify(x.error ?? '');
    const idle = !known && t.status === 'idle';
    // Idle with this run's result is finished. Idle with a platform error is failed. Idle with neither is not provable here:
    // the engine waits out its stall threshold (the run may not have started) and then asks the owner.
    if (idle && !result && !x.error)
      return { runId, status: 'unknown', hasLiveChildren: children, ...unsaid, reason: 'idle_without_result', seen };
    const status: Observation['status'] = known ?? (idle ? (result ? 'completed' : 'failed') : 'running'),
      platformStatus =
        !known && !idle && typeof t.status === 'string' && !LIVE.has(t.status) ? t.status.slice(0, 60) : undefined;
    const quota = /quota|usage.?limit|rate.?limit|credits? exhausted|insufficient.?balance|\b429\b/i.test(error);
    return {
      runId,
      status,
      hasLiveChildren: children,
      ...unsaid,
      result,
      resultRunId,
      unreadableReport,
      reason: quota ? 'quota' : x.error ? 'provider_error' : undefined,
      retryAt: retryTime(x.error?.retryAt ?? x.error?.resetAt) ?? undefined,
      platformStatus,
      seen,
      ...proof,
      ...(unread.length ? { subagentsUnknown: unread } : {})
    };
  }
  /**
   * The one search for a dispatch marker. The receipt and the absence proof both use it, so one can never find what the other misses.
   * A small read first (the common case), a deeper one only when the marker is not in it and there is more history to read.
   */
  async locate(threadId: string, marker: string) {
    let x: any = null,
      found = false,
      runs = new Set<string>();
    for (const n of [100, 400]) {
      let y: any;
      try {
        y = await this.read(threadId, n);
      } catch (e: any) {
        if (x && /too large/i.test(String(e?.message))) break;
        throw e;
      }
      x = y;
      const hits = (x.messages ?? []).filter(
        (m: any) => m.role === 'user' && typeof m.text === 'string' && m.text.startsWith(marker + '\n')
      );
      found = hits.length > 0;
      runs = new Set<string>(hits.map((m: any) => m.runId).filter((r: any) => typeof r === 'string'));
      if (found || (x.messages ?? []).length < n) break;
    }
    return { x, found, runs };
  }
  /**
   * Sub-agent threads the coordinator named, as T3 shows them now. `fresh`: read each one now. Without it a look made within five
   * seconds of the same look reuses it: that is only for looks while the coordinator runs, which decide nothing about finishing.
   * A read that fails is "unread", never "finished": the caller holds the result until it can be read.
   */
  private kidCheck = new Map<string, { at: number; kids: Kid[] }>();
  async namedChildren(threadId: string, projectId: string, ids: string[], fresh = false): Promise<Kid[]> {
    const key = [threadId, ...ids].join('\0'),
      seen = this.kidCheck.get(key);
    if (!fresh && seen && Date.now() - seen.at < 5000) return seen.kids;
    const kids: Kid[] = [];
    let failed = false;
    for (const id of ids) {
      let y: any;
      try {
        y = await this.call(['thread', 'show', id, '--messages', '0', '--json']);
      } catch {
        kids.push({ id, title: '', state: 'unread', why: `sub-agent session ${id} could not be read` });
        failed = true;
        continue;
      }
      kids.push(childState(id, y, threadId, projectId));
    }
    if (!failed) this.kidCheck.set(key, { at: Date.now(), kids });
    return kids;
  }
  /**
   * Sub-agent sessions T3 lists under this thread. Best effort by design: T3 0.1.13's command line did not list sub-agent sessions
   * (file 09), and any failure here must not turn a working run into an error. Checked at most every 15 seconds per thread in a
   * long-lived process; one found is kept with the attempt and read directly after that, like a named one.
   */
  private childCheck = new Map<string, { at: number; found: string[] }>();
  async listedChildren(threadId: string, workspace: string): Promise<string[]> {
    const seen = this.childCheck.get(threadId);
    if (seen && Date.now() - seen.at < 15000) return seen.found;
    let found: string[] = [];
    try {
      found = (await this.threadsIn(workspace))
        .filter(
          (k: any) =>
            k?.parentThreadId === threadId &&
            (k.relationshipToParent ?? 'subagent') === 'subagent' &&
            typeof k.threadId === 'string' &&
            !k.archived
        )
        .map((k: any) => k.threadId as string)
        .slice(0, KID_CAP);
    } catch {
      /* not visible from here: nothing is concluded */
    }
    this.childCheck.set(threadId, { at: Date.now(), found });
    return found;
  }
  async reconcile(threadId: string, marker: string) {
    const { runs } = await this.locate(threadId, marker);
    return runs.size === 1 ? { threadId, runId: [...runs][0] } : null;
  }
  /**
   * Whether a send arrived, as far as T3 can prove it. The marker in the thread: delivered. Otherwise absence needs evidence
   * that does not depend on how much history one read returns: no run has started since the send (the run count taken just
   * before it is unchanged), or the messages read reach back to the run that preceded the send, so everything after it was seen.
   */
  async absence(threadId: string, marker: string, before?: Before): Promise<Absence> {
    const { x, found } = await this.locate(threadId, marker),
      t = x.thread,
      messages: any[] = x.messages ?? [];
    if (found) return 'delivered';
    if (typeof before?.runCount === 'number' && typeof t.runCount === 'number' && t.runCount === before.runCount)
      return 'absent';
    if (typeof before?.latestRunId === 'string' && messages.some(m => m.runId === before.latestRunId)) return 'absent';
    return 'unknown';
  }
}
