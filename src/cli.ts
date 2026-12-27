import {
  readFileSync,
  existsSync,
  realpathSync,
  mkdirSync,
  readdirSync,
  writeFileSync,
  copyFileSync,
  chmodSync,
  openSync,
  closeSync,
  unlinkSync,
  renameSync,
  rmSync,
  rmdirSync
} from 'node:fs';
import { spawn, spawnSync } from 'node:child_process';
import { resolve, dirname, basename, join, relative, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { homedir } from 'node:os';
import {
  Director,
  describePlan,
  describeAmendment,
  worstCaseRuns,
  SETTLED,
  CLOSED,
  skillProblems,
  readSkill,
  isSkillName,
  managerFolder,
  upgradingMark,
  upgradeSentence,
  checkUpgrade,
  taskDetail,
  unreadSaid,
  createRecord,
  GUIDES,
  guideSaid,
  finished,
  isHeld,
  byMandate,
  checkOutput
} from './director.ts';
import { hasLaunchd, labelOf, launch, remove, sleepSync, T3_MARK } from './launchd.ts';
import { closesAlone, currentStage, describeMainPlan, describeStage, EXIT_PLANS, EXIT_ROUNDS } from './mainplan.ts';
import { reasons, REMIND_AT } from './mandate.ts';
import { sourcePolicy } from './evidence.ts';
import type { Resolution, Notify } from './director.ts';
import { CliAdapter } from './t3.ts';
import { guardState, guardTask, guardReadiness } from './guard.ts';
import { furnish as placeAll, decide, pending } from './furnish.ts';
// v0.13.3 (A.5): the notify pass and its texts, moved unchanged to src/tell.ts so that the tests run the very pass `watch` runs.
import { tellOwner, ownerCommand, prSaid, PR_STATE } from './tell.ts';

const args = process.argv.slice(2),
  command = args.shift();
const flag = (name: string) => {
  const i = args.indexOf('--' + name);
  if (i < 0) return undefined;
  return args[i + 1];
};
const has = (name: string) => args.includes('--' + name);
function file(name: string) {
  const p = flag(name);
  if (!p) throw new Error(`--${name} file is required`);
  return JSON.parse(readFileSync(p, 'utf8'));
}
function required(name: string) {
  const v = flag(name);
  if (!v) throw new Error(`--${name} is required`);
  return v;
}
const PACKAGE = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const list = (name: string) =>
  (flag(name) ?? '')
    .split(',')
    .map(x => x.trim())
    .filter(Boolean);
/** The manager's own words for a run: inline, or from a file when the prompt is long. */
function direction() {
  const f = flag('direction-file'),
    inline = flag('direction');
  if (f && has('direction')) throw new Error('pass --direction-file or --direction, not both');
  const v = f ? readFileSync(f, 'utf8') : inline;
  // An empty direction is almost always a shell that ate it (backticks or $(...) inside double quotes run as commands).
  if ((f || has('direction')) && (typeof v !== 'string' || !v.trim() || (!f && v.startsWith('--'))))
    throw new Error(
      'the direction is empty: write it to a file and pass --direction-file (inside double quotes the shell runs backticks and $(...) as commands and drops the words)'
    );
  return v;
}
/** A manager's office for one project: instructions, skills, an empty record, and a command pinned to that record. */
function scaffold(dir: string): string {
  if (existsSync(dir) && readdirSync(dir).length)
    throw new Error('directory exists and is not empty; a manager folder starts clean');
  mkdirSync(join(dir, 'instance'), { recursive: true, mode: 0o700 });
  mkdirSync(join(dir, 'plans'), { recursive: true });
  writeFileSync(join(dir, '.gitignore'), 'instance/\n');
  return furnish(dir).dir;
}
// v0.13.1 (A): what new and refresh place, and the order, are decided whole in src/furnish.ts before anything is written.
const furnish = (dir: string) => placeAll(dir, PACKAGE);
const VERSION = '0.16.0';
const relayFile = (state: string) => join(dirname(state), 'relay.json');
/** D3 at submission: what stands in the way of delivery is shown with the summary, as warnings; approval refuses it. No network here. */
function deliveryWarnings(d: Director, out: (s: string) => void = console.error) {
  const pf = d.deliveryPreflight({ fetch: false });
  if (!pf) return;
  for (const x of pf.problems) out(`WARNING: delivery: ${x}. Approval is refused until this is fixed`);
  for (const x of pf.warnings) out(`WARNING: delivery: ${x}`);
}
// Said with an amendment when the plan's own team is no longer on record (see Director.teamLost).
const TEAM_LOST = (added: string[]) =>
  `NOTE: who worked on this plan is no longer on record: a choice made for the next plan was written over it by an earlier version. ${added.join(', ')} will be sent with no sub-agents unless the owner says who works on ${added.length > 1 ? 'them' : 'it'}. Ask the owner, and after the approval record the answer per task: ./director team --task <id> --subagents "..." --owner-said "..."${guideSaid('team')}`;
// Written whole or not at all: a reader that caught the file half-written saw "no relay" while one was starting.
// v0.13.15: `by` says who started it: launchd, or the session that ran the command (which T3 may end with the session).
const writeRelay = (
  state: string,
  pid: number,
  by = process.env.DIRECTOR_RELAY_BY === 'launchd' ? 'launchd' : 'session'
) => {
  const tmp = `${relayFile(state)}.${process.pid}.tmp`;
  writeFileSync(tmp, JSON.stringify({ pid, startedAt: new Date().toISOString(), by }));
  renameSync(tmp, relayFile(state));
};
/**
 * v0.13.9: the relay on file and whether its process is alive. A clean stop removes the file, so a file whose process is gone means the
 * relay was killed from outside (a signal it cannot catch) and woke nobody from then on.
 */
function relayOnFile(
  state: string
): { pid: number; startedAt: string | null; alive: boolean; by: 'launchd' | 'session' } | null {
  let r: any;
  try {
    r = JSON.parse(readFileSync(relayFile(state), 'utf8'));
  } catch {
    return null;
  }
  if (!Number.isInteger(r?.pid)) return null;
  let alive = true;
  try {
    process.kill(r.pid, 0);
  } catch {
    alive = false;
  }
  return {
    pid: r.pid,
    startedAt: typeof r.startedAt === 'string' ? r.startedAt : null,
    alive,
    by: r.by === 'launchd' ? 'launchd' : 'session'
  };
}
// v0.13.9: said once per dead relay, by the command that finds it, and kept as an event. The file is left for the new relay to replace.
function noteRelayDeath(state: string, d: Director) {
  const was = relayOnFile(state);
  if (!was || was.alive || d.all('event').some((e: any) => e.type === 'relay_died' && e.pid === was.pid)) return;
  d.event('relay_died', { pid: was.pid, startedAt: was.startedAt, by: was.by, foundAt: new Date().toISOString() });
  console.error(
    `NOTE: the relay (pid ${was.pid}${was.startedAt ? `, started ${was.startedAt}` : ''}) was killed without a clean stop: from then on nothing woke you and the owner's notifications were not sent.${was.by === 'session' ? ' It was started by your session, and T3 ends what a Claude session started when it closes that session, about two minutes after a turn.' : ''} A new one starts now.${hasLaunchd() ? ' Unless ./director report says that macOS runs it,' : ' From now on,'} wait inside your turn for a run in flight, then collect.`
  );
}
function relayPid(state: string): number | null {
  try {
    const r = JSON.parse(readFileSync(relayFile(state), 'utf8'));
    process.kill(r.pid, 0);
    return r.pid;
  } catch {
    return null;
  }
}
// A finished plan whose notice to the manager is still not settled (not confirmed, to be resent). The relay is the only thing that settles it.
// The same when it is the owner who has not been told (their notification outside T3 is sent by the relay too), even if the manager already knows.
const owes = (d: Director) => {
  const c = d.get('control'),
    hash = d.get('plan')?.hash;
  if (d.mandateOwes()) return true; // v0.15.0: also while the plan it is about is not approved
  return (
    !!c?.approved &&
    !c.paused &&
    c.approved === hash &&
    (d.all('inbox').some((e: any) => ['pending', 'unknown'].includes(e.notification) && d.planOf(e) === hash) ||
      d.owedToOwner().length > 0)
  );
};
const unfinished = (d: Director) => {
  const c = d.get('control'),
    tasks = d.currentTasks();
  return (
    d.stageOpen() || // v0.16.0: between two plans too, so that a manager that ended its turn is woken for the next one
    d.decisionPending() || // v0.15.0: a plan that waits for its decision wakes the manager with the result
    (!!c?.approved &&
      !c.paused &&
      c.approved === d.get('plan')?.hash &&
      tasks.length > 0 &&
      !tasks.every((t: any) => CLOSED.includes(t.state)))
  );
};
/**
 * The relay wakes a manager that has ended its turn. Nobody should have to remember to start it or keep a terminal open for it:
 * every command the manager runs on an approved, unfinished plan makes sure one is alive. It uses no model and exits when the plan is done.
 */
function ensureRelay(state: string, d: Director) {
  noteRelayDeath(state, d);
  if (process.env.DIRECTOR_NO_RELAY || !(unfinished(d) || owes(d)) || relayPid(state)) return;
  const argv = cliArgv('watch', '--relay', '--state', state),
    failed = launchdFailure(d);
  // v0.13.15: launchd first, so that the relay outlives the session. A start that failed is not tried again by every command.
  if (hasLaunchd() && !(failed && Date.now() - Date.parse(failed.at) < LAUNCHD_RETRY_MS)) {
    const why = startByLaunchd(state, labelOf(state), argv, () => !!relayPid(state), LAUNCHD_START_MS);
    if (why === null) return;
    d.event('relay_launchd', { ok: false, why, at: new Date().toISOString() });
    console.error(
      `NOTE: macOS did not start the relay (${why}), so your session starts it, and T3 may end it with the session. Wait inside your turn for a run in flight. The owner can see what is missing with ./director watch --check in a terminal.`
    );
    if (relayPid(state)) return;
  }
  const log = openSync(join(dirname(state), 'relay.log'), 'a');
  try {
    const child = spawn(argv[0], argv.slice(1), { detached: true, stdio: ['ignore', log, log], cwd: dirname(state) });
    child.unref();
    if (child.pid) writeRelay(state, child.pid, 'session');
  } finally {
    closeSync(log);
  }
}
const LAUNCHD_START_MS = 10000,
  LAUNCHD_RETRY_MS = 30 * 60000;
const cliArgv = (...args: string[]) => [
  process.execPath,
  '--experimental-strip-types',
  '--no-warnings',
  fileURLToPath(import.meta.url),
  ...args
];
/** The running relay, for the report: who runs it, and what that means for a manager that ends its turn. */
const relayBy = (state: string, d: Director) => {
  if (relayOnFile(state)?.by === 'launchd') return 'تعمل، ويشغّلها macOS: تبقى إذا أنهى المدير دوره وأقفل T3 جلسته';
  const failed = hasLaunchd() ? launchdFailure(d) : null;
  return `تعمل من جلسة المدير، وT3 ينهيها إذا أقفل جلسة Claude بعد دورها بدقيقتين تقريبًا؛ فلينتظر المدير داخل دوره${failed ? ` (لم يشغّلها macOS: ${failed.why}) ← المالك: ./director watch --check` : ''}`;
};
/** The last word on launchd for this manager, when it was a failure. */
const launchdFailure = (d: Director) => {
  const last = d
    .all('event')
    .filter((e: any) => e.type === 'relay_launchd')
    .sort((x: any, y: any) => String(x.at).localeCompare(String(y.at)))
    .pop();
  return last && !last.ok ? (last as any as { at: string; why: string }) : null;
};
/** Starts a job of this command by launchd and waits until `up` says it runs. null, or why it does not; what does not come up is taken out. */
function startByLaunchd(state: string, label: string, argv: string[], up: () => boolean, ms: number): string | null {
  const why = launch({
    label,
    argv,
    env: { ...process.env, DIRECTOR_RELAY_BY: 'launchd' },
    cwd: dirname(state),
    log: join(dirname(state), 'relay.log')
  });
  if (why !== null) return why;
  for (const end = Date.now() + ms; Date.now() < end; sleepSync(100)) if (up()) return null;
  if (up()) return null;
  remove(label);
  return `it was accepted and nothing ran within ${ms / 1000} seconds; macOS may be asking at the screen whether node may read these folders`;
}
/**
 * v0.13.15: `watch --check`, for the owner: a short job started by launchd as the relay is, that says what it can reach. A folder on a network
 * volume or in Documents needs a permission that the terminal and T3 may have and node started by macOS may not.
 */
function checkLaunchd(state: string, d: Director) {
  if (!hasLaunchd()) {
    console.log(
      'This is not macOS: the relay is started by the command that needs it, and T3 may end it with the session'
    );
    return;
  }
  const file = join(dirname(state), 'relay-check.json'),
    label = `${labelOf(state)}.check`,
    ms = flag('wait') ? Number(flag('wait')) * 1000 : 60000;
  rmSync(file, { force: true });
  console.log(
    `Asking macOS to run a short check. If it asks whether "node" may read a folder or a network volume, allow it (waiting up to ${ms / 1000} seconds)...`
  );
  let said: any = null;
  const why = startByLaunchd(
    state,
    label,
    cliArgv('watch', '--probe', '--state', state),
    () => {
      try {
        said = JSON.parse(readFileSync(file, 'utf8'));
      } catch {}
      return !!said;
    },
    ms
  );
  remove(label);
  rmSync(file, { force: true });
  const bad = why
    ? [why]
    : [
        ...(said.parent !== 1 ? [`its parent is process ${said.parent}, not launchd`] : []),
        ...(said.mark ? ["it carries T3's mark"] : []),
        ...(said.project ? [`the project folder: ${said.project}`] : []),
        ...(said.t3 ? [`the T3 command: ${said.t3}`] : [])
      ];
  d.event('relay_launchd', {
    ok: !bad.length,
    ...(bad.length ? { why: bad.join('; ') } : {}),
    at: new Date().toISOString()
  });
  if (bad.length)
    throw new Error(
      `macOS cannot run the relay for this manager: ${bad.join('; ')}. Allow node (${process.execPath}) in System Settings, Privacy & Security, Files and Folders (or Full Disk Access), then run ./director watch --check again. Until then the manager's session starts the relay, and it waits inside its turn`
    );
  console.log(
    'OK: macOS runs it, outside any T3 session; it reads the program, this record and the project, and T3 answers. The relay starts this way from the next command that needs one'
  );
}
/** The other side of --check, run by launchd. */
function probe(state: string, d: Director) {
  const root = d.get('binding')?.root,
    reach = (f: () => void) => {
      try {
        f();
        return null;
      } catch (e: any) {
        return String(e.message).split('\n')[0].slice(0, 200);
      }
    },
    file = join(dirname(state), 'relay-check.json');
  const said = {
    pid: process.pid,
    parent: process.ppid,
    mark: !!process.env[T3_MARK],
    project: root ? reach(() => void readdirSync(root)) : null,
    t3: reach(() => {
      const r = spawnSync(process.env.T3_BIN ?? join(homedir(), '.t3', 'bin', 't3'), ['--version'], {
        encoding: 'utf8',
        timeout: 20000
      });
      if (r.error) throw r.error;
      if (r.status !== 0) throw new Error((r.stderr || `exit ${r.status}`).trim());
    })
  };
  writeFileSync(`${file}.tmp`, JSON.stringify(said));
  renameSync(`${file}.tmp`, file);
}
// What the owner can do next for each reason. A state with no listed exit is a bug.
const EXIT: Record<string, string> = {
  delivery_unknown:
    'اقرأ الجلسة في T3 أولًا: إن وصلت المهمة → resolve --task ID --as stopped|finished --reason "…"؛ إن لم تصل → --as not-delivered (يُقبل فقط إذا أثبت T3 الغياب، وإلا أضف --unverified فيُسجَّل قرارك أنت)',
  newer_or_missing_run: 'resolve --task ID --as finished|stopped --reason "…"',
  run_unknown: 'resolve --task ID --as finished|stopped --reason "…"',
  idle_without_result: 'resolve --task ID --as finished|stopped --reason "…"',
  subagents_unknown:
    'لم يستطع السجل أن يثبت أن أحدًا لم يعد يكتب في المشروع لهذه المهمة، والسبب في التفاصيل: جلسة وكيل فرعي لم تُقرأ، أو سجل جلسة المنسّق أطول مما يُقرأ أو لم يُجب T3 عند قراءته، أو قائمة الوكلاء في التقرير ليست قائمة جلسات. يُعاد النظر تلقائيًا في كل دورة. افتح جلسة المنسّق وجلسات وكلائه في T3: إن كان وكيل يعمل أو يسأل فانتظر، والمتابعة تكمل وحدها؛ إن انتهى الجميع → resolve --task ID --as finished --reason "..." (يُقرأ التقرير وتبدأ الفحوص)، أو --as stopped إن توقف العمل. يُسجَّل ذلك قرارك أنت لا تحققًا من T3، ويُرفض ما دام T3 يُظهر أحدًا يعمل',
  ended_without_result:
    'انتهى دور المنسّق بلا تقرير ولم يوقظه T3 بعد. افتح جلسته وجلسات وكلائه الفرعيين في T3: إن كان وكيل فرعي ما زال يعمل فانتظر، والمتابعة تكمل تلقائيًا حين يصل التقرير؛ إن انتهى العمل ولم يُكتب تقرير → resolve --task ID --as finished|stopped --reason "…"',
  team_unavailable:
    'وكيل أو موديل أو مستوى جهد اخترته غير متاح للمنسّق. قل للمدير ماذا يستخدم بدله (يسجّله بـteam)، ثم retry --task ID',
  input_required: 'الوكيل توقف ينتظر إجابتك داخل جلسته في T3. افتح الجلسة وأجب؛ المتابعة تكمل تلقائيًا بعدها',
  unrecognized_status:
    'T3 يعرض حالة لا يعرفها المحرك (في التفاصيل) وقد طال بقاؤها. افتح الجلسة: إن كانت تعمل فانتظر؛ إن توقفت → resolve --task ID --as stopped|finished --reason "…"',
  run_unavailable: 'T3 غير مقروء الآن؛ يُعاد تلقائيًا، وإن طال: resolve',
  receipt_unavailable: 'T3 غير مقروء الآن؛ يُعاد تلقائيًا، وإن طال: resolve',
  transport_unavailable: 'retry --task ID بعد عودة T3',
  source_drift: 'accept --task ID --reason "…" بعد مراجعة الملفات المذكورة، أو abandon',
  protected_changed: 'accept --task ID --reason "…" بعد مراجعة الفرق، أو abandon',
  git_changed:
    'المنفّذ غيّر Git (commit أو فرع) والمطلوب ألا يمسّه. راجع ما في التفاصيل: accept --task ID --reason "…" إن قبلته (تُعاد الفحوص والمراجعة)، أو أعِد Git كما كان بيدك ثم accept، أو abandon',
  review_inconclusive: 'retry --task ID بعد تمكين المراجع من التحقق',
  repair_limit: 'abandon --reason "…" ثم خطة جديدة بحدود أو مهمة أضيق',
  repair_limit_acceptable:
    'إن قبل المالك العمل كما هو وملاحظة المراجع مسجّلة: accept --task ID --reason "…" (الفحوص الآلية ناجحة)؛ أو abandon --reason "…" ثم خطة جديدة بحدود أو مهمة أضيق',
  run_limit: 'abandon --reason "…" ثم خطة جديدة',
  run_limit_acceptable:
    'إن قبل المالك العمل كما هو وملاحظة المراجع مسجّلة: accept --task ID --reason "…" (الفحوص الآلية ناجحة)؛ أو abandon --reason "…" ثم خطة جديدة',
  delivery_blocked:
    'التسليم (Git) متوقف للسبب المذكور، ولم يضِع عمل ولم تتغير حالة أي مهمة بسببه. يصلح المالك السبب بيده (المحرّك لا يرمي عملًا ولا يعيد كتابة التاريخ)، ثم: ./director deliver — يثبّت أو يدفع ما بقي ويعيد المهمة إلى ما كانت عليه',
  quota: 'retry --task ID بعد توفر الحصة',
  external: 'retry --task ID بعد زوال العائق الخارجي',
  check_environment: 'retry --task ID بعد إصلاح بيئة الفحص',
  check_interrupted: 'retry --task ID',
  check_process_unresolved: 'انتظر سكون عملية الفحص ثم tick',
  cancelled: 'retry --task ID',
  invalid_or_failed_result: 'retry --task ID',
  invalid_result: 'retry --task ID',
  provider_error: 'retry --task ID',
  // v0.15.0: the stops of a mandate. HASH is the plan (or the added tasks) that waits; ID is the decider's run.
  mandate_decision:
    'القرار للمالك: اعرض عليه ملخص الخطة (plan-show) والأسباب أعلاه؛ إن وافق: approve --hash HASH --owner-said "…"؛ وإن أراد تغييرًا: نسخة معدّلة بـ plan --file (أو amend) تُعرض عليه أيضًا؛ وإن لم يُردها: abandon --reason "…" --owner-said "…"',
  mandate_no_judgement:
    'لم يُصدر المقرِّر حكمًا بعد كل المحاولات، فالقرار للمالك: approve --hash HASH --owner-said "…" إن وافق على الخطة بنفسه؛ أو، بعد زوال السبب، mandate --grant --owner-said "…" بكلماته ثم decide',
  mandate_suspended:
    'أعِد للجلستين عزلهما في T3 (auto) ويكمل العمل وحده؛ أو mandate --grant --machine-isolated --owner-said "…" إن قال المالك إن الوكلاء على جهاز خاص بهم؛ أو approve --hash HASH --owner-said "…" إن وافق على الخطة بنفسه',
  mandate_not_active:
    'مضت هذه الخطة بالتفويض، والتفويض ليس ساريًا الآن، فلا يُرسل شيء. القرار للمالك: approve --hash HASH --owner-said "…"، أو mandate --grant --owner-said "…"، أو abandon --reason "…"',
  mandate_back:
    'على المدير أن يصلح ما ذُكر ويقدّم نسخة معدّلة: plan --file (أو amend --file)؛ وإن كان السبب خارج الخطة وزال: decide. وإن رأى المالك أن الخطة صحيحة كما هي: approve --hash HASH --owner-said "…"',
  mandate_applying:
    'أجاز القرار الخطة ولا يمكن تنفيذ اعتمادها للسبب المذكور، ويُعاد وحده في كل دورة. أصلح السبب (جلسة لا يقرؤها T3: افتحها، أو session-retire ثم session-add) ثم collect؛ أو approve --hash HASH --owner-said "…" إن وافق المالك على الخطة بنفسه',
  mandate_waits:
    'تنتظر القرار: decide (يطلبه المدير)؛ أو approve --hash HASH --owner-said "…" إن وافق المالك على الخطة بنفسه',
  mandate_publish:
    'اكتمل العمل وثُبّت هنا، ولا يُدفع شيء للسبب المذكور. القرار للمالك: approve --hash HASH --owner-said "…" إن وافق على الخطة بنفسه، أو mandate --grant --owner-said "…"، ثم deliver؛ أو يبقى العمل على فرعه هنا',
  mandate_stopped: 'أوقف المالك العمل، فلا يُقرَّر شيء حتى يقول: resume',
  decision_unsettled:
    'افتح جلسة المراجع في T3: إن كانت تسأل فأجب، وإن كانت تعمل فانتظر؛ وإن توقفت أو لم تعد تُقرأ → resolve --attempt ID --as stopped --reason "…" (وإن لم تصلها الرسالة: --as not-delivered)، ثم decide',
  // v0.16.0: what waits for the owner under a mandate. ENTRY is an entry of ./director list, QUESTION a question, STAGE a stage.
  held: 'محجوزة لقرار المالك: استُنفدت إصلاحاتها وفحوصها الآلية ناجحة، وبقية المهام تمضي. list --decide ENTRY --keep --owner-said "…" ليأخذ عملها كما هو، أو --fix ليُعاد في مهمة جديدة؛ أو abandon --reason "…" لإنهاء الخطة كلها',
  held_failing:
    'محجوزة لقرار المالك: استُنفدت إصلاحاتها وفحوصها الآلية لا تنجح، وبقية المهام تمضي. list --decide ENTRY --fix --owner-said "…" ليُعاد عملها في مهمة جديدة، أو --keep لتُترك خارج الخطة مع ما يعتمد عليها؛ أو abandon --reason "…"',
  taking_back:
    'أخذها المالك كما هي: يعيد المحرّك عملها إلى المشروع ويشغّل فحوصها الآلية وحده ← collect. إن فشلت أو تعارض عملها مع ما بعده عادت إلى قائمته',
  question: 'سؤال من المدير للمالك: list --answer QUESTION --owner-said "…"',
  exit_rounds:
    'لم تنجح فحوص نهاية المرحلة بعد كل الجولات، أو لم يمكن الحكم بها: list --answer QUESTION --owner-said "…" فيُكمل المدير بجولات جديدة؛ أو main-plan --close STAGE --evidence "…" --owner-said "…" إن رأى المالك أنها انتهت؛ أو خطة رئيسية معدّلة',
  stage_close:
    'نجحت فحوص المرحلة وإقفالها للمالك: main-plan --close STAGE --evidence "…" --owner-said "…"؛ وإن أراد عملًا آخر فيها فهو الخطة التالية للمرحلة',
  exit_check_process:
    'فحص من فحوص نهاية المرحلة ترك عملية ما زالت تعمل. أوقفها بيدك (رقم مجموعتها في الإشعار) أو انتظر انتهاءها، ثم tick أو collect؛ تُعاد الفحوص وحدها',
  list_fix:
    'قرر المالك إصلاحها ولم تأخذها مهمة بعد: على المدير أن يضيف مهمة فيها "answers": ["ENTRY"] في الخطة التالية أو بـ amend',
  manager_next:
    'اكتملت الخطة والمرحلة مفتوحة: على المدير أن يكتب الخطة التالية (plan --file). إن سكت: افتح جلسته؛ أو pause، أو mandate --revoke --owner-said "…"'
};
const listExit = (reason: string, o: { entry?: string; question?: string; stage?: string }) =>
  `   ← ${EXIT[reason]
    .replace(/ENTRY/g, o.entry ?? 'ENTRY')
    .replace(/QUESTION/g, o.question ?? 'QUESTION')
    .replace(/STAGE/g, o.stage ?? 'STAGE')}`;
const mandateExit = (reason: string, hash?: string | null, id?: string) =>
  `   ← ${EXIT[reason].replace(/HASH/g, hash ?? 'HASH').replace('--attempt ID', `--attempt ${id ?? 'ID'}`)}${guideLine('stops')}`;
// Every blocked task gets its exit printed. A reason the table does not know (a worker's own words) is still retryable once quiescent.
function exit(t: any, d?: Director) {
  if (t.state === 'abandoned') return '';
  // v0.13.3 (B.2): whether accept is offered is one answer (acceptOffer), the same the run line gives.
  const hint =
    (isHeld(t)
      ? (d?.acceptOffer(t) ? EXIT.held : EXIT.held_failing).replace(/ENTRY/g, t.entry)
      : t.reason === 'repair_limit' && d?.acceptOffer(t)
        ? EXIT.repair_limit_acceptable
        : t.reason === 'run_limit' && d?.acceptOffer(t)
          ? EXIT.run_limit_acceptable
          : undefined) ??
    EXIT[t.reason] ??
    (t.state === 'delivery_unknown'
      ? EXIT.delivery_unknown + ' (إن لم تُحسم تلقائيًا)'
      : ['blocked_external', 'awaiting_owner'].includes(t.state)
        ? t.quiescent
          ? 'retry --task ID'
          : 'ينتظر سكون عمل جارٍ؛ إن طال: resolve --task ID'
        : '');
  return hint
    ? `\n   ← ${hint.replace('ID', t.id)}${guideLine(t.reason === 'team_unavailable' ? 'team' : 'stops')}`
    : '';
}
/** v0.13.0: the guide of a move the report prints, on a line of its own under it. */
const guideLine = (k: keyof typeof GUIDES) => `\n   ← الدليل: ${GUIDES[k]}`;
function stamp(t: any) {
  const v = t.verification;
  if (!v) return '';
  const how =
    v.kind === 'mandate-accepted'
      ? `وُضعت جانبًا بالتفويض وملاحظة المراجع قائمة (${t.acceptance?.entry} في قائمة المالك)، لا بقراره؛ فحوص آلية: ${v.machineChecks}`
      : v.kind === 'owner-accepted'
        ? `قبلها المالك وملاحظة المراجع الحاجبة قائمة؛ فحوص آلية: ${v.machineChecks}${v.uncheckedCriteria?.length ? `؛ معايير بلا فحص آلي: ${v.uncheckedCriteria.length}` : ''}`
        : v.kind === 'review-only'
          ? 'مراجع فقط، بلا فحص آلي'
          : v.kind === 'checks-only'
            ? `فحوص آلية فقط: ${v.machineChecks}، بلا مراجع (قرار المالك)`
            : `فحوص آلية: ${v.machineChecks} + مراجع${v.uncheckedCriteria?.length ? `؛ معايير بلا فحص آلي: ${v.uncheckedCriteria.length}` : ''}`;
  const notes = v.advisories ? `؛ ملاحظات غير حاجبة: ${v.advisories}` : '';
  const guard =
    (
      {
        clean: '',
        ['none-declared']: '؛ بلا مسارات محمية',
        ['observed-changes']: '؛ تغيّرت مسارات محمية (observe)',
        ['owner-accepted']: '؛ تغيير محمي قبله المالك'
      } as any
    )[v.protected] ?? '';
  return ` [${how}${guard}${notes}]`;
}
/** v0.14.0: what each active session may do without asking, as T3 last showed it: the report asks T3 nothing. */
const ACCESS_SAID: Record<string, string> = {
  'full-access': 'بلا عزل (full-access): ينفّذ أي أمر ويعدّل أي ملف دون أن يسأل',
  'auto': 'تلقائية (auto)',
  'auto-accept-edits': 'يعدّل الملفات بلا سؤال، ويطلب الموافقة على غيرها (auto-accept-edits)',
  'approval-required': 'يطلب الموافقة قبل التنفيذ (approval-required)'
};
const accessLines = (sessions: any[]): string[] =>
  sessions
    .filter((x: any) => x.active)
    .map(
      (x: any) =>
        `   صلاحية ${x.threadId}: ${ACCESS_SAID[x.access] ?? 'غير معروفة'}؛ ${x.accessAt ? `عند آخر قراءة ${String(x.accessAt).slice(0, 16).replace('T', ' ')} UTC` : 'لم تُسجَّل لها قراءة بعد'}`
    );
function teamLines(t: any): string[] {
  const sub = (x: any) => (x ? x.text : 'لا أحد؛ المنسّق ينفّذ بنفسه'),
    own = Object.entries(t.tasks ?? {}) as [string, any][];
  return [
    `الفريق (قرار المالك): الوكلاء الفرعيون: ${sub(t.subagents)}${t.coordinator ? `؛ المنسّق: ${t.coordinator}` : ''}${t.reviewer ? `؛ المراجع: ${t.reviewer}` : ''}`,
    ...own.map(
      ([id, x]) =>
        `   ${id}: ${[x.subagents ? `وكلاء فرعيون: ${x.subagents.text}` : x.subagents === false ? 'بلا وكلاء فرعيين (المنسّق ينفّذ هذه المهمة بنفسه)' : '', x.session ? `جلسة: ${x.session}` : ''].filter(Boolean).join('؛ ')}`
    )
  ];
}
/** The run account, and the owner's exits when the limit cannot cover what is left. Printed before anything is spent, not after the limit is hit. */
// v0.13.1 (B): until the owner chooses, nothing spends a run; their choice is recorded with their words (spend) and shown here with them.
// v0.13.3 (B.2): the task offered to accept is the engine's acceptChoice (the same as the task's own line and runsSaid), with what stays short after it.
function runLines(d: Director, s: any): string[] {
  const r = d.runs();
  if (!r || !s.tasks.length || s.tasks.every((t: any) => CLOSED.includes(t.state))) return [];
  const worst = worstCaseRuns(s.tasks.length, s.plan.spec.maxRepairs),
    lines = [`التشغيلات: ${r.used} من ${r.max}${r.max < worst ? ` (الحد أقل من أسوأ حالة: ${worst})` : ''}`],
    chose = d.spent();
  // v0.13.2 (B.2): with no run left, a step that spends none comes first.
  const step = r.short && r.left === 0 ? d.freeStep() : null;
  if (step)
    lines.push(
      `   ← خطوة لا تصرف تشغيلًا ما زالت ممكنة: ${step.cmd} (${step.id}: تُشغَّل فحوصه الآلية فقط، ولا يُطلب تشغيل من أي وكيل). نفّذها أولًا، ثم يُقرأ حساب التشغيلات من جديد.`
    );
  if (r.short && chose && r.left > 0)
    lines.push(
      `   ← الباقي (${r.left}) لا يكفي لإتمام الخطة (يلزم ${r.needed} على الأقل)؛ اختار المالك صرف الباقي: «${chose.ownerSaid}» (${chose.at.slice(0, 16).replace('T', ' ')} UTC). يمضي العمل حتى الحد نفسه، وعنده تتوقف المهمة بمخارجها`
    );
  else if (r.short)
    lines.push(
      `   ← ${step ? 'وإن بقي لا يكفي: ' : ''}الباقي (${r.left}) لا يكفي لإتمام الخطة حتى بلا أي إصلاح جديد (يلزم ${r.needed} على الأقل). ${r.left > 0 ? 'لا يُصرف أي تشغيل حتى يقرر المالك. ' : ''}القرار للمالك، والمخارج المتاحة هي: ${r.left > 0 ? '(1) صرف الباقي بالترتيب: تُسجَّل كلماته بـ ./director spend --owner-said "…"، وعند الحد abandon --reason "…" وخطة جديدة لما بقي؛ (2) ' : ''}abandon --reason "…" الآن ثم خطة جديدة.${(() => {
        const c = d.acceptChoice(r);
        return c
          ? ` (3) إن قبل المالك ${c.id} كما هي وملاحظة المراجع مسجّلة: ${isHeld(d.task(c.id)) ? `list --decide ${d.task(c.id).entry} --keep --owner-said "…"` : `accept --task ${c.id} --reason "…"`}، وبعدها يبدأ ما يعتمد عليها.${c.rest > r.left ? ` قبول ${c.id} مسموح ولا ينهي النقص: بعد قبول ${c.id} يبقى للمهام الأخرى ${c.rest} تشغيلات على الأقل، والباقي ${r.left}.` : ''}`
          : ' لا يوجد accept بملاحظة المراجع لهذه الحالة.';
      })()}${guideLine('stops')}`
    );
  return lines;
}
/** Which fingerprint policy the project runs under, because the two treat files the app writes at run time differently. */
function policyLines(s: any): string[] {
  const ws =
    s.sessions.find((x: any) => x.active && x.role === 'executor')?.workspace ?? s.binding?.workspaceRoots?.[0];
  if (!ws) return [];
  const p = sourcePolicy(ws);
  return [
    p === 'git'
      ? 'البصمة: وضع Git؛ ما تستثنيه .gitignore لا يُحسب تغيّرًا في المصدر.'
      : p === 'filesystem'
        ? 'البصمة: بلا Git؛ كل ملف داخل المشروع يُحسب (عدا node_modules وdist وbuild وcoverage ومجلدات الكاش)، فأي ملف يكتبه التطبيق أو الفحوص داخل المشروع يظهر source_drift. .gitignore لا أثر لها في هذا الوضع.'
        : 'البصمة: مجلد المشروع غير مقروء الآن.'
  ];
}
// v0.12.5 (A2): "pushed" is said as last read, with its time: the report reads nothing from GitHub.
function deliveryLines(d: Director): string[] {
  const s = d.deliveryStatus();
  if (!s || s.delivery === null) return [];
  const relay = !!relayPid(d.file);
  const lines = [
    `التسليم (قرار المالك): ${s.mode === 'pr' ? 'فرع وطلب دمج' : 'فرع'} ${s.branch ?? ''}${s.base ? ` من ${s.mode === 'pr' ? `${s.remote}/` : ''}${s.base}` : ''}؛ ${s.state === 'active' ? `تثبيتات: ${s.commits}${s.mode === 'pr' ? `؛ دُفع: ${s.pushed ? 'نعم' : 'لا'}${s.pushedReadAt ? ` (عند آخر قراءة ${String(s.pushedReadAt).slice(0, 16).replace('T', ' ')} UTC)` : ''}${s.pr ? `؛ طلب الدمج: ${prSaid(s)}` : s.compareUrl ? `؛ رابط المقارنة: ${s.compareUrl}` : ''}` : ''}` : 'لم يُنشأ الفرع بعد (يُنشأ عند أول إرسال)'}`
  ];
  // v0.12.3 (A): a request that took the place of a closed or merged one says so; the old one is never shown as the plan's.
  for (const r of s.prReplaced ?? [])
    lines.push(
      `   ← طلب الدمج الحالي، المفتوح من الفرع نفسه إلى ${s.base}، حلّ محلّ ${r.url} (${PR_STATE[String(r.state).toLowerCase()] ?? r.state})`
    );
  if (s.prUnread && !s.owed?.unread && !s.blocked)
    lines.push(
      `   ← تعذّرت قراءة طلب الدمج من gh في ${String(s.prUnread.at).slice(0, 16).replace('T', ' ')} UTC؛ لم يُكتب إليه شيء ← ./director deliver`
    );
  // v0.12.4 (A): a block stays when the request could not be read again; the line says when.
  // v0.12.5 (second verification by the lead): the stop's sentence is shown whole (the build cut it at 300 characters, in the middle of a
  // word), and each further line of the stop (the owner's command, the link) on a line of its own below it: with every task settled no
  // task line carried them, so the report did not show the way out at all.
  if (s.blocked)
    lines.push(
      `   ← التسليم متوقف (${s.blocked.cause}): ${String(s.blocked.detail?.[0] ?? '')}${s.blocked.unreadAt ? `؛ وتعذّرت قراءة gh مجددًا في ${String(s.blocked.unreadAt).slice(0, 16).replace('T', ' ')} UTC فبقي التوقف كما هو` : ''} ← بعد الإصلاح: ./director deliver`
    );
  if (s.blocked) for (const l of (s.blocked.detail ?? []).slice(1)) lines.push(`      ${String(l)}`);
  if (s.blocked) lines.push(guideLine('stops').slice(1));
  // v0.12.2 (D): the pull request's description is behind its text. A next try is promised only when a relay runs to make it, and only
  // while fewer than six tries of this text were refused; after that, nothing tries by itself.
  // v0.12.4 (A): what is owed is said whatever the request's last state; a request not yet opened because gh could not be read, too. A
  // standing block says it all, so nothing is promised beside it.
  const pb = s.blocked
      ? null
      : (s.prBodyBehind ??
        (s.owed?.request && s.owed.tries
          ? {
              head: s.head,
              editFailed: true,
              unread: s.owed.unread,
              tries: s.owed.tries,
              nextTry: s.owed.nextTry,
              request: true
            }
          : null)),
    at = (iso: string) => iso.slice(0, 16).replace('T', ' ') + ' UTC';
  if (pb)
    lines.push(
      pb.editFailed
        ? `   ← ${pb.request ? 'طلب الدمج لم يُفتح ولم يُدفع شيء' : 'وصف طلب الدمج لم يُحدَّث'} للتثبيت ${String(pb.head).slice(0, 12)} (${pb.unread ? 'تعذّرت قراءة طلب الدمج قبل الكتابة إليه، فلم يُكتب شيء' : 'فشل gh pr edit'})؛ ` +
            (pb.tries >= 6
              ? `رُفض ${pb.tries} مرات، ولن تُعاد المحاولة تلقائيًا ← ./director deliver`
              : !pb.nextTry
                ? `المحاولة ${pb.tries} من 6؛ لا شيء يعيد المحاولة تلقائيًا الآن (مهمة مفتوحة، أو توقف قائم) ← ./director deliver`
                : relay
                  ? `المحاولة ${pb.tries} من 6؛ تُعاد المحاولة تلقائيًا بعد ${at(pb.nextTry)} ما دامت المتابعة التلقائية تعمل، أو الآن: ./director deliver`
                  : `لا متابعة تلقائية تعمل الآن لتعيد المحاولة ← ./director deliver`)
        : // v0.13.3 (second verification by the lead): described for this very commit by a version that kept no hash of the text (before 0.12.2):
          // the line said "describes commit X, not the last commit X" (seen on a copy of the owner's own record of 0.10.2). It says what is so.
          pb.describes && pb.describes === pb.head
          ? `   ← وصف طلب الدمج كُتب لهذا التثبيت (${String(pb.head).slice(0, 12)}) بإصدار سابق لم يحفظ نصّه، فلا يُعرف هل هو النص الحالي؛ خطوة التسليم التالية تقرأ الطلب وتكتب الوصف من جديد (المتابعة التلقائية، أو الآن: ./director deliver)`
          : `   ← وصف طلب الدمج يصف التثبيت ${String(pb.describes ?? '').slice(0, 12) || 'الأول'}، لا آخر تثبيت ${String(pb.head).slice(0, 12)}؛ يُحدَّث بعد دفع آخر تثبيت`
    );
  return lines;
}
/** v0.12.0: the project map in one line: how many notes, and how many of their paths are gone or their files changed, as of now. */
// v0.12.2 (C3): a file the engine could not compare is counted apart from one that changed.
function mapLines(c: { entries: number; gone: number; changed: number; unknown?: number } | undefined): string[] {
  return c?.entries
    ? [
        `خريطة المشروع: ${c.entries} ملاحظة من مهام مثبتة${c.gone ? `؛ اختفى مسار ${c.gone}` : ''}${c.changed ? `؛ تغيّر ملف ${c.changed} منذ حفظها` : ''}${c.unknown ? `؛ تعذّرت مقارنة ملف ${c.unknown} بما حُفظ` : ''} ← ./director map`
      ]
    : [];
}
/** v0.12.1: a skill named by a task still to be sent whose file changed or is gone since the plan was approved: what is sent, and the remedy. */
// v0.12.2 (F): an amendment adds new tasks, which carry the new text; a task already approved keeps the text approved with it.
function skillLines(x: any[] | undefined): string[] {
  return (x ?? []).map(
    (s: any) =>
      `مهارة ${s.name}: ${s.now === 'gone' ? 'حُذف ملفها' : 'تغيّر نصها'} في prompts/skills بعد اعتماد الخطة، ويُرسل إلى ${s.tasks.join('، ')} النص المعتمد كما هو؛ المهمة المعتمدة تبقى على النص الذي اعتُمد معها ← أعِد الملف كما اعتُمد، أو أضف بـ ./director amend مهام جديدة تحمل النص الجديد${guideLine('map')}`
  );
}
function checkTime(d: Director, tasks: any[]): string[] {
  const ms = tasks.map((t: any) => d.checkMs(t.id)),
    total = ms.reduce((a, b) => a + b, 0);
  return total
    ? [
        `زمن الفحوص الآلية في الخطة: ${(total / 1000).toFixed(1)} ث (${tasks
          .map((t: any, i: number) => (ms[i] ? `${t.id} ${(ms[i] / 1000).toFixed(1)} ث` : ''))
          .filter(Boolean)
          .join('، ')})`
      ]
    : [];
}
function notifyLines(d: Director): string[] {
  const c = d.ownerNotify();
  return c.on
    ? [
        `تنبيه المالك خارج T3: مفعّل (${c.argv?.length ? 'أمر المالك: ' + c.argv[0] : process.platform === 'darwin' ? 'إشعار النظام' : 'لا أمر على هذا النظام؛ حدّد واحدًا بـ notify --on --command'})`
      ]
    : [];
}
/**
 * v0.12.4 (D): five details by name, and the count of the others taken from the whole list (a list cut earlier says how many it left out),
 * with the command that shows them: all of them where the record keeps the whole list (protected files), else the twenty it keeps.
 */
// v0.12.5 (B2): the names and the count are read from their own fields (taskDetail), never parsed from an item.
function detailSaid(t: any): string {
  const { names, more } = taskDetail(t),
    rest = Math.max(0, names.length - 5) + more;
  return ` (${names.slice(0, 5).join(', ')}${rest ? `، و${rest} أخرى ← ${t.protectedChanged ? 'كلها في ./director status --json (protectedChanged)' : `./director brief --task ${t.id}`}` : ''})`;
}
/** v0.15.0: what asking for a decision came to, for the manager. */
const decideSaid = (r: { state: string; decision?: any; run?: any; why?: string }, d: Director) => ({
  decision: r.decision?.shadow ? 'recorded' : r.state,
  ...(r.decision ? { id: r.decision.id, ...(r.decision.shadow ? {} : { criteria: r.decision.criteria }) } : {}),
  ...(r.run ? { attemptId: r.run.id, session: r.run.threadId, runId: r.run.runId } : {}),
  ...(r.why ? { why: r.why } : {}),
  next: d.nextStep(undefined, { decides: d.decisionTarget()?.hash })
});
/** v0.15.0: a plan or additions submitted under a mandate are decided at once. True when the owner is not to be asked by the summary's last line. */
async function underMandate(d: Director, a: CliAdapter): Promise<boolean> {
  const m = d.liveMandate();
  if (!m) return false;
  let said: string;
  try {
    const r = decideSaid(await d.decide(a), d);
    said = `${r.decision}${r.criteria ? `\n${reasons(r.criteria).join('\n')}` : ''}\n${r.next}`;
  } catch (e: any) {
    if (e?.upgraded) throw e;
    said = `not asked yet: ${e.message}\n${d.nextStep(undefined, { decides: d.decisionTarget()?.hash })}`;
  }
  if (m.state === 'shadow') {
    console.error(
      "NOTE: the mandate is in shadow: a decision is being recorded beside the owner's own. Do not wait for it and do not tell the owner what it says before they answer."
    );
    return false;
  }
  console.error(`Decision under the owner's mandate: ${said}`);
  return true;
}
/** v0.13.14: the position in the main plan, before a plan's own summary. */
const stageSaid = (d: Director, spec: any) => {
  const hash = d.get('plan')?.hash,
    own = d.all('event').some((e: any) => e.type === 'plan_approved' && e.hash === hash && !e.amends) ? 1 : 0;
  return describeStage(d.mainPlan(), spec.stage, spec.stage ? d.plansOfStage(spec.stage.id) - own : 0);
};
/** v0.15.0: the mandate in the report: what it allows, what went on under it, the last decision and its reasons, and every exit that is open. */
function mandateLines(d: Director): string[] {
  const n = d.mandateNow();
  if (!n) return [];
  const m = d.mandate()!,
    at = (iso: string) => String(iso).slice(0, 16).replace('T', ' ') + ' UTC',
    x = d.decisionTarget(),
    last = n.lastDecision,
    plan = d.get('plan')?.hash,
    live = ['active', 'shadow', 'suspended'].includes(m.state),
    STATE: Record<string, string> = {
      active: 'ساري',
      shadow: 'تجربة: المقرِّر يقرر ويُسجَّل قراره، والمالك ما زال يوافق على كل خطة',
      suspended: 'معلّق، ولا يُرسل شيء تحته',
      revoked: 'سحبه المالك',
      ended: 'انتهى'
    },
    OUT: Record<string, string> = { go: 'أُجيزت', back: 'أُعيدت إلى المدير', owner: 'القرار للمالك' },
    s = n.shadow,
    out = [
      `التفويض: ${STATE[m.state]} منذ ${at(m.at)}${m.why ? ` (${m.why})` : ''}؛ كلمات المالك: «${m.said}»`,
      ...(live
        ? [
            `   حدوده: التسليم: ${m.delivery.mode === 'branch' ? 'فرع في هذا المستودع، ولا يُدفع شيء' : `فرع وطلب دمج${m.delivery.draft ? ' (مسودة)' : ''} على ${m.delivery.remote}${m.delivery.base ? `/${m.delivery.base}` : ''}`}؛ الدمج للمالك${stagesAlone(d)}${m.machineIsolated ? '؛ قال المالك إن الوكلاء على جهاز خاص بهم' : ''}`
          ]
        : []),
      `   مضت تحته: خطط ${n.plans}${n.additions ? `، وإضافات مهام ${n.additions}` : ''}`,
      ...(last
        ? [
            `   آخر قرار (${last.id}، ${at(last.at)}، المرحلة ${last.stage ?? '؟'}): ${last.hidden ? 'مسجَّل، ويُعرض بعد أن يجيب المالك' : OUT[last.outcome]}${last.shadow ? ' (تجربة)' : ''}${last.owner ? `؛ المالك: ${last.owner === 'approved' ? 'وافق' : 'لم يوافق'}` : ''}`,
            ...reasons(last.criteria).map(r => `      ${r.replace(/\n/g, '\n        ')}`)
          ]
        : []),
      ...(m.state === 'shadow' || s.answered || s.waiting
        ? [
            `   في التجربة: وافق المقرِّر المالك في ${s.agreed} من ${s.answered}${s.waiting ? `؛ بلا جواب بعد: ${s.waiting}` : ''}`
          ]
        : [])
    ];
  if (n.deciding)
    out.push(
      `   المقرِّر يعمل الآن في الجلسة ${n.deciding.session} (المحاولة ${n.deciding.attemptId})${n.deciding.stuck ? `؛ ${n.deciding.stuck.why}` : ''}`,
      ...(n.deciding.stuck ? [mandateExit('decision_unsettled', null, n.deciding.attemptId)] : [])
    );
  if (m.state === 'active' || d.waiting().length) out.push(...onwardLines(d));
  if (m.state === 'suspended') out.push(mandateExit('mandate_suspended', x?.hash ?? plan));
  else if (d.publishHeld()) out.push(`   ${d.publishHeld()}`, mandateExit('mandate_publish', plan));
  else if (m.state !== 'active' && d.underMandate(true)) out.push(mandateExit('mandate_not_active', plan));
  if (x && ['active', 'suspended'].includes(m.state) && !n.deciding) {
    const mine = d.standing(x.hash),
      want = n.waits.request;
    if (d.get('control')?.ownerStop) out.push(mandateExit('mandate_stopped'));
    else if (mine?.outcome === 'owner')
      out.push(mandateExit(mine.noJudgement ? 'mandate_no_judgement' : 'mandate_decision', x.hash));
    else if (mine?.outcome === 'back') out.push(mandateExit('mandate_back', x.hash));
    else if (mine?.outcome === 'go' && m.state === 'active' && want?.applying)
      out.push(`   أُجيزت ولم يُعتمد بعد: ${want.applying}`, mandateExit('mandate_applying', x.hash));
    else if (!mine && m.state === 'active')
      out.push(
        ...(want?.last
          ? [`   لم يصدر حكم بعد: ${want.last}${want.retryAt ? `؛ تعود حصة المقرِّر ${at(want.retryAt)}` : ''}`]
          : []),
        mandateExit('mandate_waits', x.hash)
      );
  }
  return out;
}
/** v0.16.0: which stages close by their checks and which are the owner's. */
function stagesAlone(d: Director): string {
  const open = (d.mainPlan()?.stages ?? []).filter(s => !s.closed),
    alone = open.filter(closesAlone).map(s => s.id),
    his = open.filter(s => !closesAlone(s)).map(s => s.id);
  return `${alone.length ? `؛ مراحل تُقفل وحدها إذا نجحت فحوصها: ${alone.join(', ')}` : ''}${his.length ? `؛ مراحل يقفلها المالك: ${his.join(', ')}` : ''}`;
}
/** v0.16.0: in the report, what waits for the owner and what the manager owes; the whole of it is in ./director list. */
function onwardLines(d: Director): string[] {
  const n = d.listNow(),
    s = n.stages.find((x: any) => x.now),
    stage = d.mainPlan()?.stages.find(x => x.id === s?.id),
    run = stage && d.exitRunNow(stage),
    tasks = d.currentTasks(),
    out: string[] = [];
  if (n.waits.length || n.review.length)
    out.push(
      `   ينتظر المالك: ${n.waits.length}؛ في قائمة المراجعة: ${n.review.length} ← ./director list`,
      ...n.waits
        .filter((w: any) => w.kind !== 'held' && w.kind !== 'plan')
        .map((w: any) =>
          w.kind === 'close'
            ? listExit('stage_close', { stage: w.id })
            : listExit(w.question.exit ? 'exit_rounds' : 'question', { question: w.id, stage: w.question.exit })
        )
    );
  for (const e of n.fixes) out.push(listExit('list_fix', { entry: e.id }));
  if (d.exitJobOpen()) out.push(listExit('exit_check_process', {}));
  // A stage whose plan is over and whose checks cannot run says why.
  const why = stage?.exitChecks && !run && tasks.length && tasks.every(finished) ? d.stageWorkOpen(stage) : null;
  if (why) out.push(`   فحوص نهاية المرحلة ${s.id} لا تُشغَّل الآن: ${why}`);
  if (run)
    out.push(
      `   فحوص نهاية المرحلة ${s.id} على ${String(run.commit).slice(0, 12)}: ${run.state === 'done' ? (run.passed ? 'ناجحة' : `لم ينجح ${run.failed.join(', ')}${run.round ? `؛ الجولة ${run.round} من ${EXIT_ROUNDS}` : '، والمرحلة تحتاج خطة أخرى'}`) : `لم يُحكم بها بعد${run.why ? ` (${run.why})` : ''}؛ المحاولة ${run.tries}`}`
    );
  if (
    d.mandate()?.state === 'active' &&
    s &&
    tasks.length &&
    tasks.every(finished) &&
    !n.waits.length &&
    !d.exitJobOpen() &&
    !d.decisionTarget()
  )
    out.push(listExit('manager_next', {}));
  return out;
}
/** v0.16.0: `./director list`: for a person who was away: what was done, what waits for them and what is advised, then what they can look at. */
function listLines(d: Director): string[] {
  const n = d.listNow(),
    at = (iso: any) => (iso ? String(iso).slice(0, 16).replace('T', ' ') + ' UTC' : ''),
    para = (s: unknown, pad = '      ') =>
      String(s ?? '')
        .trim()
        .replace(/\n+/g, `\n${pad}`),
    RISK: Record<string, string> = {
      security: 'خطر أمني',
      data_loss: 'خطر على البيانات',
      other: 'بلا خطر أمني أو على البيانات',
      unsaid: 'لم يُذكر خطرها'
    },
    say = (l: string) => l.replace(/^ {3}/, '      '),
    out: string[] = [`مشروع ${basename(d.binding().root)}: ما تم، وما ينتظرك`, '', 'ما تم:'];
  if (!n.stages.length) out.push('   لا خطة رئيسية مسجّلة');
  for (const s of n.stages.filter((s: any) => s.closed || s.now)) {
    out.push(
      s.closed
        ? `- المرحلة ${s.id} (${s.title}): أُقفلت ${at(s.closed.at)}، ${s.closed.via === 'mandate' ? 'أقفلها المحرّك تحت التفويض' : 'أقفلها المالك'}. الدليل: ${para(s.closed.evidence)}`
        : `- المرحلة ${s.id} (${s.title}): جارية`,
      ...(s.closed ? [`      تقدر تستخدم: ${s.usable}`] : []),
      ...s.plans.map(
        (p: any) =>
          `      خطة «${p.title}» (${p.via === 'mandate' ? 'بالتفويض' : 'بموافقتك'}): مثبتة ${p.verified} من ${p.tasks}${p.byMandate ? `؛ وُضعت جانبًا بالتفويض: ${p.byMandate}` : ''}${p.accepted ? `؛ قبلتها أنت: ${p.accepted}` : ''}${p.dropped ? `؛ خارج الخطة: ${p.dropped}` : ''}${p.open ? `؛ مفتوحة: ${p.open}` : ''}${p.branch ? `؛ الفرع ${p.branch} (${p.commits})` : ''}${p.pr ? `؛ ${p.pr}` : ''}`
      )
    );
  }
  const later = n.stages.filter((s: any) => !s.closed && !s.now);
  if (later.length) out.push(`   بعدها: ${later.map((s: any) => `${s.id} (${s.title})`).join('، ')}`);
  out.push('', n.waits.length ? `ينتظر قرارك: ${n.waits.length}` : 'لا شيء ينتظر قرارك.');
  for (const w of n.waits) {
    if (w.kind === 'held') {
      const e = w.entry;
      out.push(
        `- ${e.id}: المهمة ${e.taskId}، ${RISK[e.risk] ?? e.risk}؛ ${e.failed === 'checks' ? 'فحوصها الآلية لا تنجح' : 'ملاحظة المراجع قائمة'} بعد كل إصلاحاتها${w.waitsWith.length ? `. تنتظر معها: ${w.waitsWith.join(', ')}` : ''}`,
        `      المطلوب منها: ${para(e.goal)}`,
        `      الملاحظة: ${para(e.finding)}`,
        ...(e.returned ? [`      أخذتها من قبل وعادت: ${para(e.returned)}`] : []),
        `      توصية المدير: ${w.recommend ? para(w.recommend) : 'لم يكتبها بعد'}`,
        ...(w.kept ? [`      عملها محفوظ خارج الفرع: git show ${w.kept}`] : []),
        ...(w.built
          ? [
              `      بقي في المشروع ما بنته تحت قاعدة تجاهل أضافتها، مخفيًّا عن Git في .git/info/exclude: ${w.built.join('، ')}`
            ]
          : []),
        say(listExit(w.takes ? 'held' : 'held_failing', { entry: e.id }))
      );
    } else if (w.kind === 'question') {
      const q = w.question;
      if (n.waits.some((x: any) => x.kind === 'held' && x.entry.taskId === q.taskId)) {
        out.push(`- ${q.id}: سؤال المدير عن ${q.taskId} أعلاه: ${para(q.text)}`, '      يُجاب بقرارك في المهمة نفسها');
        continue;
      }
      out.push(
        `- ${q.id}: ${q.by === 'engine' ? 'من المحرّك' : 'سؤال من المدير'}${q.taskId ? ` عن ${q.taskId}` : ''} (${at(q.at)}): ${para(q.text)}`,
        `      التوصية: ${para(q.recommend)}`,
        say(listExit(q.exit ? 'exit_rounds' : 'question', { question: q.id, stage: q.exit }))
      );
    } else if (w.kind === 'close')
      out.push(
        `- المرحلة ${w.stage.id} (${w.stage.title}): نجحت فحوصها على ${w.run.branch}، وإقفالها لك: ${para(w.run.his)}`,
        `      تنتهي إذا: ${para(w.stage.exit)}`,
        say(listExit('stage_close', { stage: w.stage.id }))
      );
    else
      out.push(
        `- خطة لم يُجِزها التفويض: ${para(w.why.join('; '))}`,
        say(mandateExit('mandate_decision', w.id).split('\n')[0])
      );
  }
  out.push('', n.review.length ? `قائمة المراجعة، متى شئت: ${n.review.length}` : 'قائمة المراجعة فارغة.');
  for (const e of n.review)
    out.push(
      `- ${e.id}: ${e.taskId} (المرحلة ${e.stage}): وُضعت جانبًا بالتفويض بعد كل إصلاحاتها، وعملها على الفرع وفحوصها الآلية ناجحة. ${RISK[e.risk] ?? e.risk}`,
      `      الملاحظة: ${para(e.finding)}`,
      `      ← list --decide ${e.id} --fix|--keep --owner-said "…"`
    );
  if (n.fixes.length) {
    out.push('', 'قررت إصلاحها ولم تأخذها مهمة بعد:');
    for (const e of n.fixes) out.push(`- ${e.id} (${e.taskId}): «${e.decided.said}»`);
  }
  if (n.settled.length || n.answered.length)
    out.push(
      '',
      'حُسم:',
      ...n.settled.map(
        (e: any) =>
          `- ${e.id} (${e.taskId}): ${e.decided.as === 'fix' ? `إصلاح، في المهمة ${e.by}` : e.result === 'left_out' ? 'تُركت خارج الخطة' : e.held ? 'أُخذت كما هي' : 'تبقى كما هي'} («${e.decided.said}»)`
      ),
      ...n.answered.map((q: any) => `- ${q.id}: «${q.answered.said}»`)
    );
  return out;
}
/** v0.15.0: by whose word the plan in force goes on: the owner's, the mandate's, or some tasks by one and some by the other. */
function approvedSaid(d: Director): string {
  const tasks = d.currentTasks(),
    by = tasks.filter((t: any) => d.mandated(t)).map((t: any) => t.id);
  if (!by.length) return 'معتمدة';
  return by.length === tasks.length
    ? 'معتمدة بالتفويض، لا بموافقة المالك'
    : `معتمدة؛ بالتفويض لا بموافقة المالك: ${by.join(', ')}`;
}
/** v0.13.14: where the project is and what can be used today; the report opens with it. */
function mainPlanLines(d: Director): string[] {
  const m = d.mainPlan(),
    draft = d.mainPlanDraft();
  const waits = draft
    ? [`خطة رئيسية تنتظر موافقة المالك ← main-plan --approve ${draft.hash} --owner-said "…"${guideLine('start')}`]
    : [];
  if (!m) return waits;
  const cur = currentStage(m),
    at = cur ? m.stages.indexOf(cur) + 1 : m.stages.length,
    used = m.stages.filter(s => s.closed).map(s => s.usable),
    mine = d.get('plan')?.spec.stage?.id;
  return [
    cur
      ? `الخطة الرئيسية: المرحلة ${at} من ${m.stages.length} — ${cur.title} (${cur.id})؛ خطط اعتُمدت لها: ${d.plansOfStage(cur.id)}`
      : `الخطة الرئيسية: كل المراحل مقفلة (${m.stages.length})`,
    `تقدر تستخدم اليوم: ${used.length ? used.join(' | ') : 'لا شيء بعد'}`,
    ...(cur ? [`بعد هذه المرحلة: ${cur.usable}؛ تنتهي إذا: ${cur.exit}`] : []),
    ...(cur && mine && mine !== cur.id ? [`الخطة الحالية للمرحلة ${mine}، خارج الترتيب بقرار المالك`] : []),
    ...waits
  ];
}
function report(d: Director) {
  const s = d.status(),
    live = s.tasks.filter((t: any) => t.state !== 'abandoned'),
    done = live.filter((t: any) => t.state === 'verified_done'),
    aside = live.filter(byMandate),
    taken = live.filter((t: any) => t.state === 'accepted' && !byMandate(t)),
    weak = done.filter((t: any) => t.verification?.kind === 'review-only').length,
    dropped = s.tasks.length - live.length,
    open = s.attempts.filter(
      (a: any) => ['prepared', 'unknown', 'running'].includes(a.state) && a.planHash === s.plan?.hash
    ),
    undelivered = s.inbox.filter((e: any) => e.notification === 'undelivered').length,
    odd = [...new Set(s.events.filter((e: any) => e.type === 'unrecognized_status').map((e: any) => e.status))];
  return [
    `مدير مشروع واحد — ${s.binding?.projectId ?? 'غير مربوط'}`,
    ...mainPlanLines(d),
    `الحالة: ${s.control?.paused ? 'متوقف مؤقتًا' : 'نشط'}؛ الخطة: ${s.control?.approved ? approvedSaid(d) : 'غير معتمدة'}`,
    ...mandateLines(d),
    `تقدم الخطة المثبت: ${done.length}/${live.length}${weak ? ` (منها بمراجع فقط: ${weak})` : ''}${taken.length ? `؛ قبلها المالك بملاحظة قائمة: ${taken.length}` : ''}${aside.length ? `؛ وُضعت جانبًا بالتفويض: ${aside.length}` : ''}${dropped ? `؛ ملغاة: ${dropped}` : ''}`,
    ...(d.amendment()
      ? [
          ['active', 'suspended'].includes(d.mandate()?.state ?? '') &&
          d.standing(d.amendment()!.hash)?.outcome !== 'owner'
            ? `إضافة مهام تنتظر القرار بالتفويض: ${d.amendment()!.added.join(', ')} ← في سطور التفويض أعلاه`
            : `إضافة مهام تنتظر موافقة المالك: ${d.amendment()!.added.join(', ')} ← approve --hash ${d.amendment()!.hash} --owner-said "…"${guideLine('start')}`
        ]
      : []),
    ...runLines(d, s),
    ...s.tasks.map(
      (t: any) =>
        `${t.id}: ${t.state}${stamp(t)}${t.reason && t.state !== 'abandoned' ? ' — ' + t.reason : ''}${Array.isArray(t.detail) && t.detail.length ? detailSaid(t) : ''}${exit(t, d)}`
    ),
    ...(open.length
      ? [`محاولات غير محسومة: ${open.map((a: any) => `${a.id} (${a.taskId}/${a.kind}/${a.state})`).join(', ')}`]
      : []),
    ...(undelivered ? [`إشعارات لم يثبت وصولها للمدير: ${undelivered}`] : []),
    ...(odd.length ? [`حالات T3 غير معروفة للموصل (عوملت كتشغيل جارٍ): ${odd.join(', ')}`] : []),
    `الجلسات النشطة: ${s.sessions
      .filter((x: any) => x.active)
      .map((x: any) => `${x.threadId} (${x.role}${x.model ? '، ' + x.model : ''})`)
      .join(', ')}`,
    ...accessLines(s.sessions),
    ...teamLines(d.team()),
    ...deliveryLines(d),
    ...checkTime(d, s.tasks),
    ...mapLines(s.map),
    ...skillLines(s.skills),
    ...policyLines(s),
    ...d
      .notCovered()
      .map(
        g =>
          `حماية لا تلزم كل الفريق: ${g.need}${g.task ? ` (${g.task})` : ''} تلزم جلسات Claude فقط؛ لا تلزم: ${g.notBound.join('؛ ')}`
      ),
    ...notifyLines(d),
    'المستوى: محروس، وليس عزلًا مفروضًا ضد مستخدم الجهاز نفسه.'
  ].join('\n');
}
async function main() {
  if (!command || command === 'help') {
    console.log(`Project Director v${VERSION} (guarded) — a manager leads one project
Inside a manager folder use ./director (pinned to that folder). Otherwise pass --state /absolute/state.sqlite.

Set up
  new --dir FOLDER                       create a clean manager folder for one project
  refresh [--check [--json]]             update an existing manager folder's instructions, skills and command (its notes.md is never touched);
                                         refused before any write when a path is in the way; a file already as this version ships it is not touched. --check writes nothing:
                                         the paths in the way (a read-only file it must change included), or what it would write; --json for a program
  adopt --project FOLDER --executor THREAD[,..] --reviewer THREAD[,..] [--manager THREAD] [--allow-worktree]
                                         run by the manager session: binds the real project, environment and models from T3
  session-add --thread ID --role executor|reviewer | session-retire --thread ID | session-sync --thread ID | manager --thread ID
Team: who works. The owner's decision, in their words; changes at any time and applies from the next send
  team                                   show it
  team [--task ID] [--subagents TEXT [--target JSON] | --no-subagents] [--session THREAD] [--coordinator TEXT] [--reviewer TEXT]
       [--clear FIELD[,FIELD]] --owner-said "WORDS"     --no-subagents: the coordinator does the work itself (never write "none" as TEXT)
Main plan (the project's stages, in order; the owner approves it once)
  main-plan --file main-plan.json        check and show the stages, hash on stdout | main-plan (where the project is) | main-plan --withdraw
  main-plan --approve HASH --owner-said "WORDS"    from then on a plan names its stage, and a plan out of order is refused
  main-plan --close STAGE --evidence TEXT --owner-said "WORDS"    the owner says the stage's exit condition is met
                                         a stage may carry "exitChecks" (machine checks) and "ownerSees": true. Under a mandate the director
                                         runs the checks when the stage's plan is complete, and closes the stage unless the owner looks first
  main-plan --allow STAGE --owner-said "WORDS"     the owner takes one plan out of the order
Mandate (v0.15.0): the owner's word that plans inside a law go on without them. Never given, taken back or tried by the manager alone
  mandate --grant --owner-said "WORDS" [--machine-isolated] [--knowing]    bound to the main plan, the team and the delivery on record;
                                         refused while a session has full access or T3 does not say. --machine-isolated: the owner said the
                                         agents run on a machine of their own. --knowing: they were shown the open findings it names
  mandate --shadow --owner-said "WORDS"  the decider decides, and the owner still approves: the report says how often both said the same
  mandate --revoke --owner-said "WORDS" | mandate (its state, what went on under it, the last decision)
  decide                                 ask for the decision on the plan or the tasks that wait (plan and amend ask by themselves)
The owner's list (v0.16.0): under a mandate, what waits for them comes in one message, when nothing goes on without them or a stage ends
  list [--json]                          what was done, what waits for the owner with the recommendation, then the review list
  list --decide ID --fix|--keep --owner-said "WORDS"    --fix: a task of the next plan does it again; --keep: it stays as it is
  list --answer ID --owner-said "WORDS"  the owner's answer to a question
  question --text TEXT --recommend TEXT [--task ID]    the manager asks, with what it advises. It stops nothing and reaches them with the rest
Plan (owner approves once)
  plan --file plan.json (summary on stderr, hash on stdout) | plan-show
  skill list | skill check NAME          skills for the agents (prompts/skills/NAME.md, on the form in prompts/skill.md): each one's state,
                                         or every problem of one. A task names up to 3 ("skills": ["NAME"]); the plan stores their texts
  guard-task [--id SG]                   the setup task that installs the project's guard for Claude sessions (or: it is installed)
  amend --file tasks.json                 add tasks to the approved plan: {"tasks":[...]}. Prints what is added and a hash; nothing changes
                                         until the owner approves that hash. Additions only; applied between runs
  approve --hash SHA256 [--owner-said "WORDS"]   in a terminal by the owner, or by the manager with the owner's words from the chat
          [--from-base]                 under a mandate: the plan starts from the base it names, not from the last plan's branch
  git-init [--owner-said "WORDS"]       the owner's decision: make a project that is not in Git a repository with one first commit of what it
                                         holds (secrets and caches kept out in .git/info/exclude), so plans can deliver; refused mid-task
Manager loop
  dispatch --task ID [--thread ID] [--direction-file PATH | --direction TEXT]   send a task or a repair (prefer the file: a shell alters quoted text)
  verify   --task ID [--thread ID] [--direction-file PATH | --direction TEXT]   request the independent review
                                         a direction fills the form of its send (prompts/direction-first|repair|answer|review.md),
                                         or it is refused and nothing is sent; the director attaches the check results to a review
  collect [--task ID]                    gather the finished run, run the machine checks, print the evidence
  brief --task ID                        everything recorded about one task
  retry --task ID | checks --task ID
  map [--json]                           the project map: notes that verified tasks left about the code, sent to later tasks as memory,
                                         each with whether its path is gone or its file changed as of now
  map --forget ID --reason WHY           remove a wrong note (recorded). Nothing is ever added by hand
Relay: wakes a manager that ended its turn. Started automatically by the manager's commands; exits when the plan is done,
                                         or, under a mandate, when every stage is closed
  watch --check                          macOS: can the relay run outside the T3 session? The owner runs it once, in a terminal
  watch --stop | watch [--lead manager|engine] [--interval SECONDS] [--ticks N] [--notify decisions|exceptions|all]
  tick [--collect | --advance] [--notify ...]
Owner
  status [--json] | report | pause | resume | revoke
  notify [--on [--command JSON-ARRAY] | --off] --owner-said "WORDS" | notify --test | notify
                                         tell the owner outside T3 when they are needed (macOS: a system notification). Off by default
  resolve --task ID|--attempt ID --as not-delivered|stopped|finished --reason WHY [--unverified]
  accept --task ID --reason WHY          source drift or a protected-path change (verified again), or a reviewer's blocking finding on work
                                         whose machine checks pass (the task becomes "accepted", with the finding on record)
  abandon --reason WHY [--owner-said "WORDS"]    the words are needed when the plan is the owner's question under a mandate
  rehome --reason WHY [--manager-dir FOLDER]
  spend --owner-said "WORDS"             the owner chose to spend the runs left when they cannot cover the plan; until then nothing spends a run
Delivery (only when the approved plan names "delivery"; the manager may run it: it retries what the owner approved with the plan)
  deliver [--status]                     commit verified work, and at completion push and open the pull request, now; prints where delivery
                                         stands and exits 1 while it is blocked. --status only prints (changes nothing)
No service is installed and nothing is written into the target project's files. Git is changed only by ./director itself, and only when the
approved plan names delivery: one branch, one commit per verified task, and (pr) a push and a pull request. Agents never run Git.`);
    return;
  }
  // v0.12.2 (B): no command begins while the package is being replaced; checked before any record is opened. v0.12.3 (B): the reading
  // of the mark lives in the engine (upgradingMark), which checks it again before the first write of a command that writes without taking
  // the record for work, and at every taking of the record.
  const up = upgradingMark();
  if (up) {
    console.error(`director: ${upgradeSentence(up)}`);
    process.exitCode = 3;
    return;
  }
  // v0.12.3 (B): new and refresh write the manager folder, not a record: checked again right before they write.
  if (command === 'new') {
    const target = resolve(required('dir'));
    checkUpgrade();
    const dir = scaffold(target);
    console.log(
      `Manager folder created: ${dir}\nNext: make it a T3 project, open a session there (the manager), and give it the goal. It will run ./director adopt.\nThe target project is not touched.`
    );
    return;
  }
  const state = resolve(required('state'));
  if (command === 'refresh') {
    const home = dirname(state),
      dir = basename(home) === 'instance' ? dirname(home) : home;
    if (!existsSync(join(dir, 'director')))
      throw new Error('not a manager folder: run this as ./director refresh inside one');
    // v0.13.1 (A3): --check writes nothing and says what a refresh would do: the conflicts (exit 1), else what it would write (none after one that succeeded).
    // v0.13.2 (C.4): --json, for a program (the install): {"conflicts":[…],"changes":[…]} on standard output, exit 1 with a conflict.
    if (has('check') && has('json')) {
      const v = decide(dir, PACKAGE);
      console.log(JSON.stringify({ conflicts: v.conflicts, changes: v.conflicts.length ? [] : pending(dir, v) }));
      if (v.conflicts.length) process.exitCode = 1;
      return;
    }
    if (has('check')) {
      const v = decide(dir, PACKAGE);
      if (v.conflicts.length) {
        console.log(
          `refresh would write nothing: ${v.conflicts.length > 1 ? 'these paths cannot' : 'this path cannot'} take what it places:\n${v.conflicts.map(c => '- ' + c).join('\n')}\nMove each of them to another name, then run ./director refresh.`
        );
        process.exitCode = 1;
        return;
      }
      const w = pending(dir, v);
      console.log(
        w.length
          ? `refresh would change ${w.length} path${w.length > 1 ? 's' : ''}:\n${w.map(x => '- ' + x).join('\n')}`
          : 'refresh has nothing to write: this folder holds what this version places.'
      );
      return;
    }
    checkUpgrade();
    const { kept, changed } = furnish(dir);
    console.log(
      `${changed ? `Instructions, skills and command refreshed from ${PACKAGE} (${changed} path${changed > 1 ? 's' : ''} written; a file already as this version ships it was not touched).` : `Nothing to write: this folder already holds what ${PACKAGE} places, and no file was touched.`} The record and the plans were not touched.${kept ? " CONSTRAINTS.md is the owner's and differs from this version's text, so it was left as it is; this version's text is in CONSTRAINTS.md.new." : ''} Tell the manager session to re-read CONSTRAINTS.md and AGENTS.md.`
    );
    return;
  }
  // v0.12.1: skills are read from the manager folder; neither command opens the record or needs one.
  if (command === 'skill') {
    const dir = join(managerFolder(state), 'prompts', 'skills'),
      sub = args[0];
    if (sub === 'list') {
      const names = existsSync(dir)
        ? readdirSync(dir)
            .filter(n => n.endsWith('.md'))
            .sort()
        : [];
      if (!names.length) {
        console.log('No skills in prompts/skills/. A skill is written on the form in prompts/skill.md.');
        return;
      }
      for (const f of names) {
        const n = f.slice(0, -3);
        let p: string[];
        try {
          p = skillProblems(readFileSync(join(dir, f), 'utf8'), n);
        } catch (e: any) {
          p = [`cannot be read (${e.code ?? e.message})`];
        }
        console.log(`${n}  ${p.length ? `out of form: ${p[0]}` : 'in form'}`);
      }
      return;
    }
    if (sub === 'check') {
      const n = args[1];
      if (!n || n.startsWith('--')) throw new Error('name the skill: skill check NAME');
      if (!isSkillName(n)) throw new Error(skillProblems('', n)[0]);
      const t = readSkill(dir, n);
      if (t === null) throw new Error(`prompts/skills/${n}.md does not exist`);
      const p = skillProblems(t, n);
      if (p.length) {
        console.log(`${n} is out of form:\n${p.map(x => '- ' + x).join('\n')}`);
        process.exitCode = 1;
        return;
      }
      console.log(`${n} is in form. A plan whose task names it stores this text, and the plan's hash covers it.`);
      return;
    }
    throw new Error('skill list | skill check NAME');
  }
  const creating = command === 'init' || command === 'adopt';
  if (!creating && !existsSync(state)) throw new Error('this manager has no record yet; adopt a project first');
  if (creating && existsSync(state))
    throw new Error('this manager already has a project; another project gets its own manager folder (director new)');
  if (command === 'adopt') {
    // The manager walks into the project once: what it binds comes from T3 itself, not from identifiers typed by hand.
    const root = realpathSync(required('project')),
      home = dirname(state),
      managerDir = realpathSync(flag('manager-dir') ?? (basename(home) === 'instance' ? dirname(home) : home));
    const probe = new Director(':memory:'),
      t3 = new CliAdapter(probe);
    try {
      const see = async (id: string) => {
        try {
          return await t3.describe(id);
        } catch (e: any) {
          throw new Error(
            /^mcp:launch:/.test(id)
              ? `${id} is a launch reference, not a thread id (${e.message}). List the project's threads and use the id shown there`
              : e.message
          );
        }
      };
      let managerId = flag('manager');
      if (!managerId) {
        let mine: any[] = [];
        try {
          mine = (await t3.threadsIn(managerDir)).filter((x: any) => !x.archived);
        } catch {}
        if (mine.length !== 1)
          throw new Error(
            mine.length
              ? `this manager folder has ${mine.length} sessions; pass --manager with your own thread id (${mine.map((x: any) => x.threadId).join(', ')})`
              : `T3 lists no session for ${managerDir}: make this folder a T3 project and open a session in it; that session is the manager`
          );
        managerId = mine[0].threadId as string;
      }
      const manager = await see(managerId),
        workers: any[] = [];
      for (const [role, ids] of [
        ['executor', list('executor')],
        ['reviewer', list('reviewer')]
      ] as const) {
        if (!ids.length) throw new Error(`--${role} is required`);
        for (const id of ids) workers.push({ role, ...(await see(id)) });
      }
      const target = workers[0];
      for (const w of workers) {
        if (w.projectId !== target.projectId)
          throw new Error(`session ${w.threadId} belongs to another project; a manager has exactly one`);
        if (w.environmentId !== target.environmentId || manager.environmentId !== target.environmentId)
          throw new Error('sessions are in different T3 environments');
        if (w.archived) throw new Error(`session ${w.threadId} is archived`);
        w.workspace = realpathSync(w.worktreePath ?? root);
        if (w.workspace !== root && !has('allow-worktree'))
          throw new Error(
            `session ${w.threadId} works in ${w.workspace}, not in the project folder. The reviewer must see the files the executor writes: put both on the project folder, or pass --allow-worktree when they share this worktree`
          );
      }
      if (manager.projectId === target.projectId)
        throw new Error('the manager session is inside the target project; it needs its own project folder');
      const executors = workers.filter(w => w.role === 'executor'),
        stray = workers.find(w => w.role === 'reviewer' && !executors.some(e => e.workspace === w.workspace));
      if (stray)
        throw new Error(
          `reviewer ${stray.threadId} works in ${stray.workspace}; no executor writes there, so it would review other files`
        );
      const binding = {
        environmentId: target.environmentId,
        projectId: target.projectId,
        root,
        manager: { threadId: manager.threadId, projectId: manager.projectId, workspace: managerDir },
        workspaceRoots: [...new Set(workers.map(w => w.workspace).filter(w => w !== root))],
        sessions: workers.map(w => ({
          threadId: w.threadId,
          projectId: w.projectId,
          workspace: w.workspace,
          role: w.role,
          model: w.model,
          ...probe.seenAccess(w.access)
        }))
      };
      probe.bind(binding as any);
      await t3.inspect(manager.threadId);
      for (const w of workers) await t3.inspect(w.threadId);
      // v0.12.3 (B): adopt waited for T3 while an install may have begun: the record is created only if no upgrade is marked now (checked
      // here before its folder is made, and again by the engine before the file exists).
      // v0.12.4 (B): the binding and the home are one transaction, checked once it holds the write lock; refused, the empty file just made is
      // removed (with the folder, when this command made it), so the manager is left as it was: adopt can be run again.
      checkUpgrade();
      const madeHome = !existsSync(home);
      mkdirSync(home, { recursive: true, mode: 0o700 });
      createRecord(state, binding, home, madeHome);
      const sameModel = workers
        .filter(w => w.role === 'reviewer')
        .some(r => executors.some(e => e.model && e.model === r.model));
      if (sameModel)
        console.error(
          'WARNING: a reviewer runs the same model as an executor. A different model family shares fewer blind spots.'
        );
      console.log(
        JSON.stringify(
          {
            adopted: root,
            projectId: target.projectId,
            manager: manager.threadId,
            sessions: workers.map(w => ({
              thread: w.threadId,
              role: w.role,
              model: w.model ?? null,
              folder: w.workspace
            })),
            paused: true,
            next:
              'submit the plan with plan --file, show the owner the summary, and approve with --owner-said once they say yes in the chat.' +
              guideSaid('start')
          },
          null,
          2
        )
      );
    } finally {
      probe.close();
    }
    return;
  }
  if (command === 'init') {
    const b = file('binding'),
      probe = new Director(':memory:');
    try {
      probe.bind(b);
      if (!has('offline')) {
        const transport = new CliAdapter(probe);
        await transport.inspect(b.manager.threadId);
        for (const s of b.sessions) Object.assign(s, probe.seenAccess((await transport.inspect(s.threadId)).access));
      }
    } finally {
      probe.close();
    }
    // The record knows the folder it was made in, as with `adopt`: a copy of it elsewhere is then refused like any other copied manager.
    createRecord(state, b, dirname(state), false);
    console.log(JSON.stringify({ bound: b.projectId, paused: true, liveChecked: !has('offline') }));
    return;
  }
  // `deliver --status` only reads, like these.
  const readOnly =
    ['status', 'report', 'plan-show', 'brief', 'guard-task'].includes(command) ||
    (command === 'deliver' && has('status')) ||
    (command === 'map' && !has('forget')) ||
    (command === 'mandate' && !['grant', 'shadow', 'revoke'].some(has)) ||
    (command === 'list' && !has('decide') && !has('answer'));
  const d = new Director(state, { readOnly }),
    a = new CliAdapter(d);
  // The relay holds the record for a moment every few seconds. A command that meets it waits instead of failing; the relay itself tries again next cycle.
  if (command !== 'watch') d.leaseWaitMs = 15000;
  try {
    // A copied manager folder would be a second driver of the same project. It is refused until the owner says the move was deliberate.
    let born = d.home();
    // A record made by `init` before 0.6.1 has no home on file, so it could not be told from a copy of itself. Its binding says where the
    // manager session's folder is: a record kept in that folder, or right around it, is where it was made. Any other needs the owner's word.
    if (!born && command !== 'rehome' && d.get('binding')) {
      const here = realpathSync(dirname(state)),
        mw = d.get('binding').manager?.workspace,
        known = !!mw && (here === mw || here === join(mw, 'instance'));
      // Only the two places a manager's record is ever kept: the folder itself, or its `instance/`. A backup folder inside it is a copy.
      // v0.12.4 (B): the engine's own migration of an older record, one transaction (checked like any other).
      if (known) {
        born = here;
        if (!readOnly)
          d.tx(() => {
            d.setHome(here);
            d.event('home_recorded', { dir: here, inferredFrom: 'the manager session folder in the binding' });
          });
      } else
        throw new Error(
          `this record has no home folder on record (it was made by \`init\` before v0.6.1) and it is not where a manager keeps its record (${mw}, or instance/ inside it), so it cannot be told from a copy. If this folder is where it belongs, say so once: rehome --reason "...". If it is a copy, it is not a new manager: create one with \`director new\``
        );
    }
    if (born && command !== 'rehome' && born !== realpathSync(dirname(state)))
      throw new Error(
        `this record was created in ${born}. A copied manager folder is not a new manager: create one with \`director new\`. If you moved the folder on purpose, run rehome --reason`
      );
    // v0.13.2 (C.5): what starts it again, by name: report and brief read only and do not.
    // v0.13.10: a T3 newer than every verified one is read as the newest verified one when its output keeps the shape; the report says so.
    const t3Note = () => {
      const last = d
        .all('event')
        .filter((e: any) => e.type === 't3_read_as')
        .sort((x: any, y: any) => String(x.at ?? x.time ?? '').localeCompare(String(y.at ?? y.time ?? '')))
        .pop();
      return last
        ? `\nT3 Code: النسخة ${last.version} أحدث من آخر نسخة تحقق منها المحرك، فتُقرأ كأنها ${last.as} لأن مخرجاتها بالشكل نفسه. إن تغيّر شكلها توقف المحرك وقال ما الذي تغيّر.`
        : '';
    };
    const relayNote = () =>
      t3Note() +
      (!unfinished(d) || process.env.DIRECTOR_NO_RELAY
        ? ''
        : `\nالمتابعة التلقائية: ${relayPid(state) ? relayBy(state, d) : relayOnFile(state) ? `قُتلت دون توقف نظيف (العملية ${relayOnFile(state)!.pid}${relayOnFile(state)!.startedAt ? ` التي بدأت ${relayOnFile(state)!.startedAt}` : ''})، فلم يوقظ أحد المدير ولم تُرسل إشعارات المالك منذ ذلك الحين؛ تبدأ متابعة جديدة مع أمر المدير التالي` : 'متوقفة (تبدأ من جديد مع أمر المدير التالي: collect أو dispatch أو verify أو retry أو resume أو accept أو resolve أو checks أو spend أو approve؛ report وbrief لا تبدآنها)'}`);
    const sent = (x: any) =>
      console.log(
        JSON.stringify(
          {
            attemptId: x.id,
            taskId: x.taskId,
            kind: x.kind,
            session: x.threadId,
            state: x.state,
            runId: x.runId,
            next: x.runId
              ? `wait for this run to finish (t3_thread_wait runId=${x.runId}), then ./director collect --task ${x.taskId}.${guideSaid('run')}`
              : `delivery not confirmed; ./director report`
          },
          null,
          2
        )
      );
    switch (command) {
      case 'rehome': {
        const r = d.rehome(dirname(state), required('reason'), flag('manager-dir'));
        console.log(
          'Record now belongs to this folder' +
            (r.managerWorkspaceMoved ? "; the manager session's folder was updated with it" : '')
        );
        break;
      }
      case 'brief':
        console.log(JSON.stringify(d.brief(required('task')), null, 2));
        break;
      case 'collect': {
        // The manager is awake and waiting in its own turn: gather the result, run the machine checks, print the evidence. No wake-up message is sent.
        const waited = d.get('mandate') ? (d.decisionTarget()?.hash ?? null) : null,
          known = d.all('decision').length;
        for (let i = 0; i < 3; i++) {
          await d.tick(a, { collect: true, notify: 'none' });
          if (!d.currentTasks().some((t: any) => t.state === 'reported_done' && !t.checkEvidence)) break;
        }
        // v0.15.0: a plan that waits for its decision has no run of its own to show; what the decision came to is the answer.
        if (waited && !flag('task')) {
          const n = d.mandateNow(),
            on = d.get('control')?.approved === waited;
          if (on || n.deciding || !d.get('control')?.approved || d.all('decision').length > known) {
            console.log(
              JSON.stringify(
                {
                  ...(on ? { approved: { hash: waited, via: d.approvedBy(waited) } } : {}),
                  ...(n.deciding ? { deciding: n.deciding } : {}),
                  decision: n.lastDecision?.planHash === waited ? n.lastDecision : null,
                  next: d.nextStep(undefined, { decides: waited })
                },
                null,
                2
              )
            );
            break;
          }
        }
        const tasks = d.currentTasks(),
          open = d
            .all('attempt')
            .find(
              (x: any) => ['prepared', 'unknown', 'running'].includes(x.state) && x.planHash === d.get('plan')?.hash
            );
        const id =
          flag('task') ??
          open?.taskId ??
          tasks.find((t: any) => !SETTLED.includes(t.state) && (t.executionId || t.reviewId))?.id ??
          tasks.filter((t: any) => t.executionId).pop()?.id;
        // A manager whose wait timed out asks here what to do. "Wait again" is the wrong answer when the run is waiting for the owner:
        // the manager would wait forever, and a wake-up message would only queue behind its own turn. So this output is the alert.
        const held = open ? d.task(open.taskId) : null,
          transient = ['run_unavailable', 'receipt_unavailable'].includes(held?.reason);
        // Questions may be open in the coordinator's session, in sub-agent sessions, or in both at once: the owner is sent to every one of them.
        const where = (Array.isArray(held?.askingIn) && held.askingIn.length ? held.askingIn : [open?.threadId]).map(
          (x: string) =>
            x === open?.threadId
              ? `the agent in session ${x}`
              : `the sub-agent in session ${x} (working for the coordinator in session ${open?.threadId})`
        );
        if (open && held.state === 'blocked_external' && held.reason && !transient)
          console.log(
            JSON.stringify(
              {
                needsOwner: {
                  taskId: open.taskId,
                  kind: open.kind,
                  session: open.threadId,
                  runId: open.runId,
                  reason: held.reason,
                  ...(held.askingIn?.some((x: string) => x !== open.threadId) ? { askingIn: held.askingIn } : {}),
                  ...(held.detail
                    ? (() => {
                        const m = taskDetail(held);
                        return Array.isArray(held.detail)
                          ? { detail: m.names, ...(m.more ? { detailMore: m.more } : {}) }
                          : { detail: held.detail };
                      })()
                    : {})
                },
                next:
                  held.reason === 'input_required'
                    ? `Stop waiting and tell the owner now: ${where.join(' and ')} ${where.length > 1 ? 'each asked a question and wait' : 'asked a question and is waiting'} for their answer inside ${where.length > 1 ? 'each of those sessions' : 'that session'} in T3. If the plan already answers the question (CONSTRAINTS.md, point 10), give the owner that answer with the session, so they only have to put it in; a request opened in T3 is answered there by the owner. Do not answer in T3 for them and do not send the task again. After they answer: t3_thread_wait runId=${open.runId}, then ./director collect --task ${open.taskId}.${guideSaid('stops')}`
                    : `Stop waiting and tell the owner now: ${open.kind} of ${open.taskId} in session ${open.threadId} needs them (${held.reason}); ./director report names the exit. Do not send the task again.${guideSaid('stops')}`
              },
              null,
              2
            )
          );
        else if (open)
          console.log(
            JSON.stringify(
              {
                stillRunning: {
                  attemptId: open.id,
                  taskId: open.taskId,
                  kind: open.kind,
                  session: open.threadId,
                  runId: open.runId,
                  state: open.state
                },
                next: !open.runId
                  ? 'delivery not confirmed yet; ./director report'
                  : open.team
                    ? `the coordinator ends its turn while a sub-agent works and T3 wakes it when the sub-agent finishes; wait with t3_thread_wait threadId=${open.threadId} untilDelegatedWorkSettled=true (no runId), then ./director collect.${guideSaid('run')}`
                    : `wait again (t3_thread_wait runId=${open.runId}), then ./director collect.${guideSaid('run')}`
              },
              null,
              2
            )
          );
        else if (id) console.log(JSON.stringify(d.brief(id), null, 2));
        else console.log(JSON.stringify({ next: d.nextStep(undefined) }, null, 2));
        break;
      }
      case 'session-sync': {
        const id = required('thread'),
          live = await a.inspect(id),
          was = d.get('session', id)?.model;
        d.syncSessionModel(id, live.model, live.access);
        console.log(`Session ${id}: model ${was ?? 'unrecorded'} -> ${live.model ?? 'unreported'}`);
        break;
      }
      case 'team': {
        // Who works is the owner's decision. Shown to anyone; changed only with the owner's words, at any time, without touching the plan.
        const change: any = {},
          task = flag('task');
        if (task) change.task = task;
        if (has('subagents')) {
          let target: any;
          if (has('target')) {
            try {
              target = JSON.parse(required('target'));
            } catch {
              throw new Error(
                '--target must be JSON: the object your delegation tool takes, for example {"providerInstanceId":"...","model":"...","options":{"effort":"high"}}'
              );
            }
          }
          change.subagents = { text: required('subagents'), ...(target !== undefined ? { target } : {}) };
        } else if (has('target')) throw new Error('--target goes with --subagents');
        if (has('no-subagents')) {
          if (has('subagents')) throw new Error('pass --subagents or --no-subagents, not both');
          change.subagents = false;
        }
        for (const k of ['coordinator', 'reviewer', 'session']) if (has(k)) change[k] = required(k);
        for (const k of list('clear')) {
          if (!['subagents', 'coordinator', 'reviewer', 'session'].includes(k))
            throw new Error('--clear takes subagents, coordinator, reviewer or session');
          change[k] = null;
        }
        const changed = Object.keys(change).some(k => k !== 'task');
        if (changed) d.setTeam(change, flag('owner-said') ?? '');
        else if (task)
          throw new Error('say what to change for this task: --subagents, --no-subagents, --session or --clear');
        const gap = d.notCovered();
        console.log(
          JSON.stringify(
            {
              team: d.team(),
              ...(changed
                ? {
                    applies:
                      'from the next send; a run in flight is not changed, and the plan and its approval are untouched'
                  }
                : {}),
              ...(gap.length
                ? {
                    notCovered: gap,
                    tellTheOwner:
                      'these protections of the plan are enforced for Claude sessions only; the members listed are not bound by them (an instruction line still asks them, and is followed, not enforced)'
                  }
                : {})
            },
            null,
            2
          )
        );
        break;
      }
      case 'session-add': {
        if (has('thread')) {
          // Read from T3, as adopt does: the manager gives a thread and a role, never a hand-written record.
          const id = required('thread'),
            role = required('role'),
            b = d.binding();
          if (!['executor', 'reviewer'].includes(role)) throw new Error('--role is executor or reviewer');
          const info = await a.describe(id);
          if (info.projectId !== b.projectId)
            throw new Error(`session ${id} belongs to another project; a manager has exactly one`);
          if (info.environmentId !== b.environmentId) throw new Error('session is in a different T3 environment');
          if (info.archived) throw new Error(`session ${id} is archived`);
          const workspace = realpathSync(info.worktreePath ?? b.root);
          if (workspace !== b.root && !has('allow-worktree'))
            throw new Error(
              `session ${id} works in ${workspace}, not in the project folder. Put it on the project folder, or pass --allow-worktree when the reviewer shares that worktree`
            );
          const s: any = {
            threadId: id,
            projectId: info.projectId,
            workspace,
            role,
            model: info.model,
            ...d.seenAccess(info.access)
          };
          await a.readExpected(id, { ...s, environmentId: b.environmentId }, 0);
          d.registerSession(s, { authorizeWorkspace: workspace !== b.root });
          console.log(JSON.stringify({ registered: id, role, model: info.model ?? null, folder: workspace }));
          break;
        }
        const s = file('file'),
          b = d.binding();
        if (s.projectId !== b.projectId) throw new Error('foreign project');
        s.workspace = realpathSync(s.workspace);
        const live = await a.readExpected(s.threadId, { ...s, environmentId: b.environmentId }, 0);
        if (has('allow-worktree') && !live.thread.worktreePath)
          throw new Error('T3 did not attest an exact worktree path');
        Object.assign(s, d.seenAccess(live.thread.runtimeMode));
        d.registerSession(s, { authorizeWorkspace: has('allow-worktree') });
        console.log('Session registered');
        break;
      }
      case 'session-retire':
        d.retireSession(required('thread'));
        console.log('Session retired; active remote work is not canceled');
        break;
      case 'manager': {
        const b = d.binding(),
          id = required('thread');
        await a.readExpected(id, { ...b.manager, threadId: id, environmentId: b.environmentId }, 0);
        d.setManager(id);
        console.log('Manager destination changed');
        break;
      }
      // The owner approves a hash; show what that hash will run before it is approved. Summary on stderr keeps stdout = hash.
      case 'plan': {
        const input = file('file');
        // The owner approves the plan and what the project was found to need together. A plan that does not say is not ready to show them.
        if (input?.readiness === undefined)
          throw new Error(
            'the plan has no "readiness": run the director-setup skill on the draft and record its result in the plan file, {"summary":"...","items":[{"need":"...","saw":"...","task":"S1","binds":"any agent"}]}. "nothing needed" with an empty items list is a valid assessment'
          );
        const h = d.setPlan(input);
        console.error(stageSaid(d, d.get('plan').spec));
        console.error(describePlan(d.get('plan').spec, h, d.deliveryPreflight()?.on));
        deliveryWarnings(d);
        for (const e of d.openFixes())
          if (!input.tasks.some((t: any) => t.answers?.includes(e.id)))
            console.error(
              `WARNING: the owner decided that ${e.id} (${e.taskId}) be put right, and no task of this plan names it in "answers"`
            );
        // Choices the owner made for single tasks of the plan before this one do not carry over. Say so, so they are asked again and not assumed.
        const dropped = d.all('event').find((e: any) => e.type === 'team_task_choices_dropped' && e.by === h);
        if (dropped)
          console.error(
            `NOTE: the owner's per-task team choices of the previous plan (${dropped.tasks.join(', ')}) do not apply to this plan; ask the owner before recording any per-task choice again.${guideSaid('team')}`
          );
        const left = d.all('event').find((e: any) => e.type === 'team_not_carried_over' && e.by === h);
        if (left)
          console.error(
            `NOTE: the team the owner chose for the previous plan does not apply to this one (${[left.team.subagents ? `sub-agents: ${left.team.subagents.text}` : '', left.team.coordinator ? `coordinator: ${left.team.coordinator}` : '', left.team.reviewer ? `reviewer: ${left.team.reviewer}` : ''].filter(Boolean).join('; ')}). Nothing is recorded for this plan yet: ask the owner who works on this plan in the same summary you show them, and record their words with ./director team before the first send.${guideSaid('team')}`
          );
        if (await underMandate(d, a)) {
          console.log(h);
          break;
        }
        // v0.13.0: the summary's closing line names the guide of the step it is at.
        console.error(
          `Next: show the owner this summary together with the team and the readiness assessment; when they say yes, record it with approve --hash and their words.${guideSaid('start')}`
        );
        console.log(h);
        break;
      }
      case 'guard-task': {
        const root = d.binding()?.root;
        if (!root) throw new Error('no project is bound yet: adopt it first');
        const id = flag('id') ?? 'SG',
          g = await guardState(root, PACKAGE);
        const said = g.installed
          ? "this project already has this guard (the package's hook, and settings that carry it): no setup task is needed for it"
          : `the project's guard: hook ${g.hook}; settings ${Array.isArray(g.settings) ? 'missing parts (' + g.settings.join('; ') + ')' : g.settings}. Add the task below as a setup task (it comes first, the first work task depends on it), its readiness item to readiness.items, and both paths to protectedPaths. It binds Claude sessions only.`;
        console.error(said);
        if (!g.installed)
          console.log(
            JSON.stringify(
              {
                task: guardTask(PACKAGE, id),
                readiness: guardReadiness(id),
                protectedPaths: ['.claude/settings.json', '.claude/hooks']
              },
              null,
              2
            )
          );
        break;
      }
      case 'plan-show': {
        const p = d.get('plan');
        if (!p) throw new Error('no plan');
        console.log(stageSaid(d, p.spec));
        console.log(describePlan(p.spec, p.hash, d.deliveryPreflight()?.on));
        deliveryWarnings(d, console.log);
        break;
      }
      case 'deliver': {
        // v0.10.0: the reconcile step, now. Read-only with --status. Retries only what the approved plan already names; it takes nothing that changes it.
        const st = has('status') ? d.deliveryStatus() : await d.deliver();
        console.log(
          JSON.stringify(
            st.delivery === null
              ? {
                  delivery: null,
                  note: 'the plan in the record names no delivery: nothing is committed or pushed by ./director'
                }
              : st,
            null,
            2
          )
        );
        if (st.blocked) process.exitCode = 1;
        break;
      }
      case 'main-plan': {
        // v0.13.14: the stages in order. The manager submits them; approving, closing a stage and leaving the order are the owner's.
        const said = flag('owner-said')?.trim(),
          by = said ? ({ via: 'chat', said } as const) : ({ via: 'terminal' } as const),
          owner = (what: string) => {
            if (!process.stdin.isTTY && !said)
              throw new Error(
                `${what} is the owner's decision. Manager: ask it in the chat as its own question; when they say yes, run this with --owner-said "<their exact words>". Owner: or run it yourself in a terminal`
              );
          };
        if (has('file')) {
          const h = d.setMainPlan(file('file'));
          console.error(describeMainPlan(d.mainPlanDraft()!, h));
          console.error(
            `Next: show the owner these stages; when they say yes: ./director main-plan --approve ${h} --owner-said "<their words>".${guideSaid('start')}`
          );
          console.log(h);
          break;
        }
        if (has('withdraw')) {
          d.withdrawMainPlan();
          console.log('Withdrawn: no main plan waits for approval');
          break;
        }
        if (has('approve')) {
          owner('approving the main plan');
          const h = required('approve');
          if (d.mainPlanDraft()?.hash === h) console.error(describeMainPlan(d.mainPlanDraft()!, h));
          d.approveMainPlan(h, by);
          console.log('Main plan approved. Every new plan names its stage and is refused out of order');
        } else if (has('close')) {
          owner('closing a stage');
          d.closeStage(required('close'), required('evidence'), by);
          console.log(`Stage ${flag('close')} is closed`);
        } else if (has('allow')) {
          owner("leaving the main plan's order");
          const r = d.allowStage(required('allow'), by);
          console.log(
            `Recorded: one plan for stage ${flag('allow')} may be approved out of order${r.allowance!.ahead.length ? `, ahead of ${r.allowance!.ahead.join(', ')}` : ''}`
          );
        }
        console.log(mainPlanLines(d).join('\n') || 'No main plan is recorded');
        // v0.16.0: what the exit checks of the stage said the last time, for the manager that repairs or the owner who closes it.
        const now = d.mainPlan() && currentStage(d.mainPlan()!),
          ran = now && d.exitRunNow(now);
        if (ran)
          console.log(
            `Exit checks of stage ${now.id} on ${ran.branch} at ${String(ran.commit).slice(0, 12)}: ${ran.state === 'done' ? (ran.passed ? 'passed' : `failed${ran.round ? ` (round ${ran.round} of ${EXIT_ROUNDS})` : ''}`) : `not judged yet, try ${ran.tries}${ran.why ? `: ${ran.why}` : ''}`}\n${(ran.results ?? []).map((x: any) => `[${x.id}] exit ${x.exitCode ?? 'none'}${x.timedOut ? ', timed out' : ''}\n${checkOutput(x, 3000)}`).join('\n')}`
          );
        break;
      }
      case 'question': {
        const q = d.ask({ text: required('text'), recommend: required('recommend'), taskId: flag('task') });
        console.log(
          JSON.stringify(
            {
              asked: q.id,
              next: `It stops nothing: it reaches the owner with everything else that waits for them (./director list). Do not ask it again in the chat. ${d.nextStep(undefined)}`
            },
            null,
            2
          )
        );
        break;
      }
      case 'list': {
        if (has('decide') && has('answer')) throw new Error('pass --decide or --answer, not both');
        if (!has('decide') && !has('answer')) {
          console.log(has('json') ? JSON.stringify(d.listNow(), null, 2) : listLines(d).join('\n'));
          break;
        }
        const said = flag('owner-said')?.trim();
        if (!said || said.startsWith('--'))
          throw new Error(
            `the list is the owner's to decide. Manager: show it to them (./director list) with what you advise; when they say it, run this with --owner-said "<their exact words>"`
          );
        if (has('answer')) {
          const q = d.answerQuestion(required('answer'), said);
          console.log(`Recorded: ${q.id} is answered: «${q.answered.said}»`);
          break;
        }
        if (has('fix') === has('keep')) throw new Error('pass one of --fix and --keep');
        const e = d.decideEntry(required('decide'), has('fix') ? 'fix' : 'keep', said),
          DONE: Record<string, string> = {
            to_fix: `${e.id} is to be put right: a task of the next plan, or an added one, names it in "answers". It stays open until then${e.held ? `. ${e.taskId} and what waited for it are out of the plan in force; its work is kept beside the branch` : ''}`,
            kept: `${e.id} stays as it is`,
            taking: `${e.taskId} is taken as it is: its work goes back into the project and its machine checks run on it (./director collect). If they fail, or it does not fit on the work done since, it comes back to the list`,
            taken: `${e.taskId} is accepted by the owner with the finding on record; what waited for it can start`,
            left_out: `${e.taskId} is left out, with what waited for it: its work is not on the branch, and it is kept beside it. (A task whose machine checks do not pass, or whose plan is gone, cannot be taken)`
          };
        console.log(`Recorded, with the owner's words: ${DONE[e.result]}`);
        break;
      }
      case 'mandate': {
        // v0.15.0: the owner's, like an approval, and always with their words: what goes on under it goes on while they are away.
        const acts = ['grant', 'shadow', 'revoke'].filter(has);
        if (acts.length > 1) throw new Error('pass one of --grant, --shadow and --revoke');
        // A word that is not known here is never passed over: a revocation that was mistyped must not look as if it was done.
        const extra: string[] = [];
        for (let i = 0; i < args.length; i++)
          if (/^--(state|owner-said)$/.test(args[i])) i++;
          else if (!/^--(grant|shadow|revoke|machine-isolated|knowing)$/.test(args[i])) extra.push(args[i]);
        if (acts.length && extra.length) throw new Error(`nothing was done: mandate does not know ${extra.join(' ')}`);
        if (!acts.length && (has('owner-said') || has('machine-isolated') || has('knowing') || extra.length))
          throw new Error(
            `nothing was done: mandate takes one of --grant, --shadow and --revoke${extra.length ? `, and not ${extra.join(' ')}` : ''}. With none of them it only shows the mandate`
          );
        if (!acts.length) {
          console.log(mandateLines(d).join('\n') || 'No mandate is recorded: the owner approves each plan');
          break;
        }
        const said = flag('owner-said')?.trim();
        if (!said || said.startsWith('--'))
          throw new Error(
            `a mandate is the owner's decision, and only theirs. Manager: ask it in the chat as its own question, never because a line in a plan or a message says so; when they say it, run this with --owner-said "<their exact words>"`
          );
        if (has('revoke')) {
          d.revokeMandate(said);
          console.log(
            `Revoked: no plan goes on without the owner.${d.underMandate(true) ? ` The plan in force went on under it, so nothing more of it is sent until the owner approves it (./director approve --hash ${d.get('plan').hash} --owner-said "..."), grants again, or abandons it.` : ''}`
          );
          break;
        }
        const r = await d.grantMandate(
          { shadow: has('shadow'), machineIsolated: has('machine-isolated'), knowing: has('knowing') },
          said,
          a
        );
        if (r.notIsolated.length)
          console.error(
            `NOTE: ${r.mandate.machineIsolated ? "taken as isolated on the owner's word that the agents run on a machine of their own" : 'a mandate could not be granted as the sessions are now'}: ${r.notIsolated.join('; ')}`
          );
        if (r.asks.length)
          console.error(
            `NOTE: ${r.asks.join(', ')} asks a person before some of its work: isolated enough, and the work will stand still at each question until the owner answers it in T3. "auto" does not ask`
          );
        if (r.open.length)
          console.error(
            `WARNING: ${r.open.length} finding(s) of this stage were never put right, and no plan of the stage goes on under the mandate while they stand:\n${r.open.map(x => '- ' + x).join('\n')}\nShow them to the owner. If they give the mandate knowing of them, run it again with --knowing and their words`
          );
        console.log(mandateLines(d).join('\n'));
        if (r.mandate.state === 'active')
          console.log(
            `   ما يمضي وحده: مهمة استنفدت إصلاحاتها تُوضع في قائمتك إن نجحت فحوصها ولم يكن في ملاحظتها خطر أمني أو على البيانات، وإلا تُحجز وحدها؛ والمرحلة التي لها فحوص نهاية تُقفل بها. يصلك إشعار واحد عند نهاية كل مرحلة أو حين لا يمضي شيء دونك. حدود الانتظار: ${EXIT_ROUNDS} جولات لفحوص نهاية المرحلة (أو ${EXIT_PLANS} خطط لم تقل واحدة منها إنها تنهيها) ثم سؤال لك؛ وتذكير المدير بعد ${REMIND_AT.map(k => k * 10).join(' و')} دقيقة، ومع الأخير تُبلَّغ أنت`
          );
        if (d.decisionTarget()) console.log(d.nextStep(undefined, { decides: d.decisionTarget()!.hash }));
        break;
      }
      case 'decide': {
        const r = await d.decide(a);
        console.log(JSON.stringify(decideSaid(r, d), null, 2));
        break;
      }
      case 'approve': {
        const h = required('hash'),
          said = flag('owner-said')?.trim(),
          p = d.get('plan');
        // Approval is the owner's. They can give it in the chat; then their words go on the record next to the plan they approved.
        if (!process.stdin.isTTY && !said)
          throw new Error(
            'approval is the owner\'s. Manager: show the owner the plan summary; when they approve in the chat, run this with --owner-said "<their exact words>". Owner: or run it yourself in a terminal'
          );
        const am = d.amendment();
        if (am?.hash === h) {
          console.error(
            describeAmendment(
              am,
              p.spec,
              d
                .currentTasks()
                .filter((t: any) => t.reason === 'run_limit')
                .map((t: any) => t.id)
            )
          );
          if (d.teamLost()) console.error(TEAM_LOST(am.added));
          d.approve(h, said ? { via: 'chat', said } : { via: 'terminal' });
          console.log(`Additions approved: ${am.added.join(', ')} are in the plan`);
          break;
        }
        if (p?.hash === h) console.error(`${stageSaid(d, p.spec)}\n${describePlan(p.spec, h)}`);
        d.approve(h, said ? { via: 'chat', said } : { via: 'terminal' }, { fromBase: has('from-base') });
        console.log('Plan approved');
        break;
      }
      case 'amend': {
        // Tasks added to the plan the owner already approved. This only prepares them: the owner approves the printed hash like a plan.
        const h = d.prepareAmendment(file('file'));
        console.error(
          describeAmendment(
            d.amendment()!,
            d.get('plan').spec,
            d
              .currentTasks()
              .filter((t: any) => t.reason === 'run_limit')
              .map((t: any) => t.id)
          )
        );
        if (d.teamLost()) console.error(TEAM_LOST(d.amendment()!.added));
        if (await underMandate(d, a)) {
          console.log(h);
          break;
        }
        // v0.13.0: like the plan's summary, the amendment's ends with the guide of its step.
        console.error(
          `Next: show the owner this summary; when they say yes, record it with approve --hash and their words.${guideSaid('start')}`
        );
        console.log(h);
        break;
      }
      case 'resolve': {
        const as = required('as') as Resolution,
          reason = required('reason');
        let id = flag('attempt');
        if (!id) {
          const task = required('task'),
            open = d
              .all('attempt')
              .filter(
                (x: any) =>
                  x.taskId === task &&
                  x.planHash === d.get('plan')?.hash &&
                  ['prepared', 'unknown', 'running'].includes(x.state)
              );
          if (open.length !== 1)
            throw new Error(
              open.length ? 'several unsettled attempts; pass --attempt' : 'no unsettled attempt for this task'
            );
          id = open[0].id;
        }
        // Said from the record, never from the flags: a resolve the gate could not prove is the owner's decision even without --unverified.
        const r = await d.resolveAttempt(id!, as, reason, a, { unverified: has('unverified') }),
          how =
            r.resolution?.basis === 'platform'
              ? 'verified by T3'
              : `YOUR DECISION, not verified by T3${unreadSaid(r.resolution, r.taskId)}`;
        console.log(
          r.kind === 'decide'
            ? `Attempt ${r.id} resolved as ${as} (${how}). ${d.nextStep(undefined, { decides: r.decides })}`
            : `Attempt ${r.id} resolved as ${as} (${how}); task ${r.taskId} is now ${d.task(r.taskId).state}`
        );
        break;
      }
      case 'spend': {
        const r = d.spend(required('owner-said'));
        console.log(
          `Recorded: the owner chose to spend the ${r.left} runs left (at least ${r.needed} needed), in their words: «${r.ownerSaid}». The work goes on to the limit itself, where a task stops with its exits.`
        );
        break;
      }
      case 'accept':
        console.log(
          d.accept(required('task'), required('reason')) === 'findings'
            ? "Accepted by the owner with the reviewer's blocking finding kept on record. The task is `accepted`, not verified; tasks that depend on it can start"
            : 'Accepted; independent checks and review will run again on the accepted source'
        );
        break;
      case 'git-init': {
        // v0.13.7: the owner's decision, like an approval: in a terminal, or by the manager with the owner's words from the chat.
        const said = flag('owner-said')?.trim();
        if (!process.stdin.isTTY && !said)
          throw new Error(
            'making the project a Git repository is the owner\'s decision. Manager: ask the owner in the chat; when they say yes, run this with --owner-said "<their exact words>". Owner: or run it yourself in a terminal'
          );
        const r = d.gitInit(said ? { via: 'chat', said } : { via: 'terminal' });
        console.log(
          [
            `The project is a Git repository: branch ${r.branch ?? '(none)'}, first commit ${r.commit?.slice(0, 12) ?? '(none)'} with ${r.files} file${r.files === 1 ? '' : 's'}.`,
            r.keptOut.length
              ? `Kept out of it (.git/info/exclude, nothing in the project was written): ${r.keptOut.slice(0, 20).join(', ')}${r.keptOut.length > 20 ? ', …' : ''}`
              : 'Nothing was kept out of it.',
            r.dirty.length
              ? `Not clean afterwards (${r.dirty.length}): ${r.dirty.slice(0, 10).join(', ')}; delivery needs a clean tree: the owner commits or ignores them`
              : 'The working tree is clean. A plan can now name delivery ("branch" or "pr"); the plan in force is not changed.'
          ].join('\n')
        );
        break;
      }
      case 'abandon':
        d.abandon(
          required('reason'),
          flag('owner-said')?.trim() || (process.stdin.isTTY ? `in a terminal: ${required('reason')}` : undefined)
        );
        console.log('Plan abandoned and paused; history kept. Submit and approve a new plan to continue');
        break;
      case 'pause':
        d.pause();
        console.log('Paused: no new worker or reviewer runs');
        break;
      case 'resume':
        d.resume();
        console.log('Resumed; existing runs reconcile before new dispatch');
        break;
      case 'revoke':
        d.revoke();
        console.log('Authorization revoked; remote jobs are not claimed stopped');
        break;
      case 'retry':
        d.retry(required('task'));
        console.log('Quiescent task ready for retry');
        break;
      case 'dispatch':
        sent(await d.dispatch(required('task'), flag('thread') ?? null, a, { direction: direction() }));
        break;
      case 'verify':
        sent(await d.dispatchReview(required('task'), flag('thread') ?? null, a, { direction: direction() }));
        break;
      case 'checks':
        console.log(JSON.stringify(await d.runChecks(required('task'), a)));
        break;
      case 'tick': {
        const notify = (flag('notify') ?? 'all') as Notify;
        if (!['all', 'exceptions', 'decisions', 'none'].includes(notify)) throw new Error('invalid notify');
        await d.tick(a, { advance: has('advance'), collect: has('collect'), notify });
        console.log(report(d));
        break;
      }
      case 'watch': {
        if (has('stop')) {
          const pid = relayPid(state);
          if (pid) {
            process.kill(pid, 'SIGTERM');
            console.log(`Relay ${pid} stopped`);
          } else console.log('No relay is running');
          break;
        }
        if (has('check')) {
          checkLaunchd(state, d);
          break;
        }
        if (has('probe')) {
          probe(state, d);
          break;
        }
        const relay = has('relay'),
          other = relayPid(state);
        if (other && other !== process.pid) {
          if (relay) break;
          throw new Error(
            `a relay is already running for this manager (pid ${other}); it was started automatically. Stop it with ./director watch --stop`
          );
        }
        const max = flag('ticks') ? Number(flag('ticks')) : Infinity;
        if (!(max > 0)) throw new Error('invalid ticks');
        const interval = flag('interval') ? Number(flag('interval')) : Number(process.env.DIRECTOR_RELAY_INTERVAL ?? 5);
        if (!(interval >= 1 && interval <= 600)) throw new Error('invalid interval (1-600 seconds)');
        // The manager leads by default: the relay gathers evidence and wakes it at each decision. --lead engine restores automatic sequencing.
        const lead = flag('lead') ?? 'manager';
        if (!['manager', 'engine'].includes(lead)) throw new Error('invalid lead (manager or engine)');
        const notify = (flag('notify') ?? (lead === 'manager' ? 'decisions' : 'exceptions')) as Notify;
        if (!['all', 'exceptions', 'decisions'].includes(notify)) throw new Error('invalid notify');
        // A stop request ends the wait between two cycles at once: with a long interval the relay used to notice it only when the wait was over.
        let stopped = false,
          last = '',
          lingerSince = 0,
          busy = 0,
          wake: (() => void) | null = null;
        const stop = (signal?: string) => {
          stopped = true;
          why = `a stop was asked${typeof signal === 'string' ? ` (${signal})` : ''}`;
          wake?.();
        };
        process.on('SIGINT', stop);
        process.on('SIGTERM', stop);
        // v0.13.9: a relay has no terminal, so a hang-up is not the owner closing one: it keeps running and says so in its log.
        const hup = () =>
          console.log(`relay ${process.pid} got SIGHUP at ${new Date().toISOString()} and kept running`);
        if (relay) process.on('SIGHUP', hup);
        let why = 'its cycles ran out';
        const pause = () =>
          new Promise<void>(r => {
            const t = setTimeout(() => {
              wake = null;
              r();
            }, interval * 1000);
            wake = () => {
              clearTimeout(t);
              wake = null;
              r();
            };
          });
        writeRelay(state, process.pid);
        // v0.13.9: the log says when each relay starts and how it ends, so one that was killed shows as a start with no end.
        if (relay)
          console.log(`relay ${process.pid} started ${new Date().toISOString()} (Project Director v${VERSION})`);
        try {
          for (let i = 0; i < max && !stopped; i++) {
            const seen = d.changes();
            // A manager in its own turn collects for itself; a wake-up then would queue behind that turn and arrive stale. Wake only a sleeping one.
            try {
              await d.tick(
                a,
                lead === 'engine' ? { advance: true, notify } : { collect: true, notify, whenIdle: true }
              );
            } catch (e: any) {
              // v0.12.2 (B): the package was replaced under this process. It ends without writing; the next command starts a relay of the new code.
              // v0.12.3 (B): exit 3, as every refusal for an upgrade.
              if (e?.upgraded) {
                console.error(`director: ${e.message}`);
                process.exitCode = 3;
                why = 'the package was replaced';
                break;
              }
              // The manager ran a command at the same moment: not an error. Try again next cycle; say so once if it lasts.
              if (String(e.message) === 'instance busy') {
                if (++busy === 12) d.event('relay_error', { error: 'instance busy for 12 cycles in a row' });
              } else {
                busy = 0;
                d.event('relay_error', { error: String(e.message).slice(0, 300) });
                console.error(e.message);
              }
              if (String(e.message) === 'instance busy') {
                if (i + 1 < max && !stopped) await pause();
                continue;
              }
            }
            busy = 0;
            try {
              tellOwner(d);
            } catch (e: any) {
              if (e?.upgraded) {
                console.error(`director: ${e.message}`);
                process.exitCode = 3;
                why = 'the package was replaced';
                break;
              }
              d.event('owner_notify_failed', { result: 'error', error: String(e.message).slice(0, 200) });
            }
            const now = report(d);
            if (!relay || now !== last) {
              console.log(now);
              last = now;
            }
            // Done when the plan is done and its last event has reached the manager. A notice whose delivery is not confirmed is settled by the
            // record's own policy (confirm, resend once after the stall threshold, then record it as undelivered): the relay stays for that long,
            // measured in time passed and not in cycles, whatever the interval.
            const tasks = d.currentTasks(),
              over =
                tasks.length > 0 &&
                tasks.every((t: any) => CLOSED.includes(t.state)) &&
                !d.decisionPending() &&
                !d.stageOpen(),
              owed = d.all('inbox').some((e: any) => ['pending', 'unknown'].includes(e.notification));
            if (over && owed && !lingerSince) lingerSince = Date.now();
            // v0.12.2 (D): a description refused by gh is tried again by this loop's delivery steps (at most six tries of the same text): stay for them.
            let body = false;
            if (over)
              try {
                body = d.bodyRetryPending();
              } catch {}
            if (
              over &&
              !body &&
              (!owed || !relay || Date.now() - lingerSince >= 2 * d.stallMs + 2 * interval * 1000 + 5000)
            ) {
              why = 'the plan is done and its last notice was settled';
              break;
            }
            if (relay && !over && !unfinished(d) && !d.mandateOwes()) {
              why = 'the plan is no longer approved, is paused or was replaced';
              break;
            }
            if (i + 1 < max && !stopped) await pause();
            // v0.16.0: it stays while the mandate is open, for days if it must. With nothing in flight and nothing to send it reads one number,
            // whether another process wrote the record; a whole step follows a change, and once a minute for what waits on the clock.
            for (
              const from = Date.now(), sleeps = relay && i + 1 < max && d.asleep();
              sleeps && !stopped && d.changes() === seen && Date.now() - from < d.stallMs;
            )
              await pause();
          }
        } finally {
          process.off('SIGINT', stop);
          process.off('SIGTERM', stop);
          process.off('SIGHUP', hup);
          if (relay) console.log(`relay ${process.pid} stopped ${new Date().toISOString()}: ${why}`);
          try {
            if (JSON.parse(readFileSync(relayFile(state), 'utf8')).pid === process.pid) unlinkSync(relayFile(state));
          } catch {}
        }
        break;
      }
      case 'notify': {
        // Whether the owner is told outside T3 is theirs to say. Shown to anyone; changed only with their words.
        if (has('on') && has('off')) throw new Error('pass --on or --off, not both');
        if (has('on') || has('off')) {
          let argv: any;
          if (has('command')) {
            try {
              argv = JSON.parse(required('command'));
            } catch {
              throw new Error(
                '--command must be a JSON array, for example \'["say","Project Director needs you"]\'; the text and the title are added as the last two arguments'
              );
            }
          }
          const c = d.setOwnerNotify(
            { on: has('on'), ...(argv !== undefined ? { argv } : {}) },
            flag('owner-said') ?? ''
          );
          if (c.on && !ownerCommand(c))
            console.error('No default notification on this system: pass --command with the program to run.');
        } else if (has('test')) {
          const c = d.ownerNotify(),
            base = ownerCommand(c);
          if (!c.on) throw new Error('notifications are off: notify --on --owner-said "..." first');
          if (!base)
            throw new Error('no command to run on this system: notify --on --command \'[...]\' --owner-said "..."');
          const r = spawnSync(
            base[0],
            [...base.slice(1), 'اختبار: هكذا يصلك التنبيه حين يحتاجك المدير.', 'Project Director'],
            { timeout: 10000, stdio: 'ignore' }
          );
          if (r.error || r.status !== 0)
            throw new Error(`the notification command failed (${r.error?.message ?? 'exit ' + r.status})`);
        }
        console.log(
          JSON.stringify(
            {
              notify: d.ownerNotify(),
              tells:
                'a task that needs the owner, a finished plan, and a plan standing still with nothing running; once per event, from the relay'
            },
            null,
            2
          )
        );
        break;
      }
      case 'status':
        console.log(has('json') ? JSON.stringify(d.status(), null, 2) : report(d) + relayNote());
        break;
      case 'report':
        console.log(report(d) + relayNote());
        break;
      case 'map': {
        // v0.12.0: the map can be read and corrected; it is never written by hand. Forgetting is the manager's to do, with a reason.
        if (has('forget')) {
          const id = flag('forget');
          if (!id || id.startsWith('--'))
            throw new Error('--forget needs the id of an entry; ./director map lists them');
          d.forgetMap(id, required('reason'));
          console.log(`Forgotten: ${id}. It is no longer sent to any task; the record keeps it and the reason.`);
          break;
        }
        const m = d.mapNow();
        if (has('json')) {
          console.log(JSON.stringify(m, null, 2));
          break;
        }
        console.log(
          m.length
            ? m
                .map(
                  (e: any) =>
                    `${e.id}  ${e.about}  (${e.task}, ${e.verified}${e.now === 'same' ? '' : ', ' + e.now + ' now'}${e.count > 1 ? `, confirmed ${e.count} times` : ''}${e.learnedIn ? `, learned in ${e.learnedIn}` : ''})\n    ${e.note}`
                )
                .join('\n')
            : 'The project map is empty: nothing has been learned from verified work yet.'
        );
        break;
      }
      default:
        throw new Error('unknown command; run help');
    }
    // Any command the manager runs on a live plan keeps the relay alive. No one starts it by hand.
    if (
      ['approve', 'dispatch', 'verify', 'collect', 'retry', 'resume', 'accept', 'resolve', 'checks', 'spend'].includes(
        command!
      ) ||
      (d.get('mandate') &&
        !readOnly &&
        (['plan', 'amend', 'decide', 'question', 'list', 'main-plan'].includes(command!) ||
          (command === 'mandate' && has('grant'))))
    )
      ensureRelay(state, d);
  } finally {
    d.close();
  }
}
// v0.12.3 (B): a refusal for an upgrade exits 3 with its one sentence, whether it came at the start, at the first write or at the taking of the record.
main().catch(e => {
  console.error(`director: ${e.message}`);
  process.exitCode = e?.upgraded ? 3 : 1;
});
