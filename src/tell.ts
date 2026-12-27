// v0.13.3 (A.5): the owner's notify pass and its texts, moved here unchanged from src/cli.ts (0.13.2), so that the tests hand notices over
// through the very function `watch` calls and read what the owner's notify program received ("the receiver is the oracle").
import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { Director } from './director.ts';

/** The program that tells the owner. Theirs if they gave one; on macOS a system notification; elsewhere none until they give one. */
export function ownerCommand(cfg: any): string[] | null {
  if (cfg.argv?.length) return cfg.argv;
  // The text and the title are passed as arguments to the script's run handler, never spliced into it.
  if (process.platform === 'darwin')
    return [
      'osascript',
      '-e',
      'on run argv',
      '-e',
      'display notification (item 1 of argv) with title (item 2 of argv) sound name "Glass"',
      '-e',
      'end run'
    ];
  return null;
}
export function ownerText(d: Director, e: any): string {
  const tasks = d.currentTasks();
  if (e.type === 'plan_complete') {
    const taken = tasks.filter((t: any) => t.state === 'accepted').length;
    return `اكتملت الخطة: ${tasks.filter((t: any) => t.state === 'verified_done').length} من ${tasks.length} مثبتة${taken ? `، و${taken} قبلتها أنت بملاحظة قائمة` : ''}.${deliveredText(d)}`;
  }
  if (e.reason === 'delivery_blocked')
    return `التسليم متوقف${e.taskId ? ` عند ${e.taskId}` : ''}: ${String((e.detail ?? [])[0] ?? '').slice(0, 200)}. بعد إصلاح السبب: ./director deliver`;
  if (e.reason === 'runs_short')
    return `الخطة واقفة: الباقي من التشغيلات لا يكفي لإتمامها (${String((e.detail ?? [])[0] ?? '').slice(0, 80)})، ولا يُصرف شيء حتى تقرر. افتح جلسة المدير: المخارج في ./director report.`;
  if (e.type === 'manager_idle')
    return `الخطة واقفة عند ${e.taskId ?? 'مهمة'} ولا شيء يعمل. المدير قد يكون ينتظر ردك في جلسته.`;
  if (e.reason === 'input_required') {
    const coordinator = d.get('attempt', e.attemptId ?? '')?.threadId,
      who = Array.isArray(e.askingIn) ? e.askingIn : [];
    return `${e.taskId ?? 'مهمة'}: ${who.length && who.every((x: string) => x === coordinator) ? 'المنسّق نفسه يسأل سؤالًا داخل جلسته' : who.some((x: string) => x === coordinator) ? 'المنسّق ووكيل فرعي يسألان، كلٌّ داخل جلسته' : who.length ? 'وكيل فرعي يسأل سؤالًا داخل جلسته' : 'وكيل يسأل سؤالًا داخل جلسته'} في T3 وينتظر جوابك.`;
  }
  return `${e.taskId ?? 'الخطة'}: تحتاج قرارك (${e.reason ?? 'needs_owner'}). افتح جلسة المدير.`;
}
/** One notification per event, outside T3. A command that fails is recorded and never stops the relay. */
export function tellOwner(d: Director) {
  const cfg = d.ownerNotify();
  if (!cfg.on) return;
  const base = ownerCommand(cfg),
    title = `Project Director — ${basename(d.binding().root ?? '') || d.binding().projectId}`;
  for (const owed of d.owedToOwner()) {
    const e = d.get('inbox', owed.id);
    if (!e || e.ownerNotified) continue; // told already as the twin of an earlier one in this pass
    // v0.12.4 (B): checked before each notice is sent (0.12.3: before the first only), and its receipt is recorded whatever happens after.
    d.checkWrites();
    // v0.13.2 (B.3): checked when it is handed over: a notice of a shortage episode that has ended is not sent, and that is recorded.
    if (d.ownerNoticeEnded(e)) continue;
    const text = ownerText(d, e);
    let result: 'sent' | 'failed' | 'no_command' = 'sent';
    if (!base) result = 'no_command';
    else {
      try {
        const r = spawnSync(base[0], [...base.slice(1), text, title], {
          timeout: 10000,
          stdio: 'ignore',
          env: {
            ...process.env,
            DIRECTOR_NOTIFY_TEXT: text,
            DIRECTOR_NOTIFY_TITLE: title,
            DIRECTOR_NOTIFY_KIND: e.type,
            DIRECTOR_NOTIFY_TASK: e.taskId ?? ''
          }
        });
        if (r.error || r.status !== 0) result = 'failed';
      } catch {
        result = 'failed';
      }
    }
    d.markOwnerNotified(e.id, result);
  }
}
/** v0.10.0: where the plan's work went, for the owner's plan-complete notice. */
// v0.12.5 (A2): the notice is sent after the step that read GitHub, so it says when that reading was made: what it says is as of then.
const readAtSaid = (s: any) => {
  const t = s.prReadAt ?? s.pushedReadAt;
  return t ? `؛ آخر قراءة لـ GitHub: ${String(t).slice(0, 16).replace('T', ' ')} UTC` : '';
};
function deliveredText(d: Director): string {
  const s = d.deliveryStatus();
  if (!s || s.delivery === null) return '';
  if (s.blocked)
    return ` التسليم متوقف: ${s.blocked.cause}: ${String(s.blocked.detail?.[0] ?? '').slice(0, 160)} — بعد الإصلاح: ./director deliver`;
  if (s.mode === 'branch') return ` الفرع: ${s.branch}، وفيه ${s.commits} تثبيت.`;
  if (s.pr) return ` طلب الدمج: ${prSaid(s)}${readAtSaid(s)}`;
  if (s.compareUrl !== null || s.pushed)
    return ` دُفع الفرع ${s.branch}، ولم يُفتح طلب دمج (${s.manualWhy ?? 'gh غير متاح'}). ${s.compareUrl ? `افتحه من: ${s.compareUrl}` : 'افتحه بنفسك من صفحة المستودع البعيد'}`;
  return '';
}
/** v0.10.0: delivery in the report, compact; and V1, the time the machine checks took. */
// v0.12.3 (A): the state of the pull request as last read, in the owner's words.
export const PR_STATE: Record<string, string> = { open: 'مفتوح', closed: 'مغلق', merged: 'مدموج' };
// v0.12.4 (A): a merged request is "delivered" only when merged into the plan's base holding every verified commit; otherwise it says into
// which branch it was merged and that the director does not count it as delivered.
export const prSaid = (s: any) =>
  `${s.pr}${s.prState === 'merged' ? ` (مدموج في ${s.prMergedInto ?? 'فرع لم يذكره gh'} عند آخر قراءة؛ ${s.prDelivered ? `فيه كل ما تحقق منه المدير${s.prForeign ? `، ومعه تثبيت لم يتحقق منه المدير (${String(s.prForeign).slice(0, 12)})` : ''}` : 'لا يعدّه المدير مُسلَّمًا'})` : s.prState && PR_STATE[s.prState] ? ` (${PR_STATE[s.prState]} عند آخر قراءة)` : ''}`;

// v0.17.0: moved here unchanged from src/cli.ts, so that the report and the interface (src/view.ts) give one answer.
// What the owner can do next for each reason. A state with no listed exit is a bug.
export const EXIT: Record<string, string> = {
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
  provider_error: 'retry --task ID'
};
/** The exit for a stopped task, with `ID` where its id goes; '' when it has none to show. A reason the table does not know (a worker's own words) is still retryable once quiescent. */
export function exitHint(t: any, d?: Director): string {
  if (t.state === 'abandoned') return '';
  // v0.13.3 (B.2): whether accept is offered is one answer (acceptOffer), the same the run line gives.
  const hint =
    (t.reason === 'repair_limit' && d?.acceptOffer(t)
      ? EXIT.repair_limit_acceptable
      : t.reason === 'run_limit' && d?.acceptOffer(t)
        ? EXIT.run_limit_acceptable
        : undefined) ??
    (Object.hasOwn(EXIT, t.reason ?? '') ? EXIT[t.reason] : undefined) ??
    (t.state === 'delivery_unknown'
      ? EXIT.delivery_unknown + ' (إن لم تُحسم تلقائيًا)'
      : ['blocked_external', 'awaiting_owner'].includes(t.state)
        ? t.quiescent
          ? 'retry --task ID'
          : 'ينتظر سكون عمل جارٍ؛ إن طال: resolve --task ID'
        : '');
  return hint;
}
