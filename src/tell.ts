// v0.13.3 (A.5): the owner's notify pass and its texts, moved here unchanged from src/cli.ts (0.13.2), so that the tests hand notices over
// through the very function `watch` calls and read what the owner's notify program received ("the receiver is the oracle").
import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { byMandate, Director, isHeld, OUTAGE_TELL_MS } from './director.ts';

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
    const aside = tasks.filter(byMandate).length,
      taken = tasks.filter((t: any) => t.state === 'accepted').length - aside;
    return `اكتملت الخطة: ${tasks.filter((t: any) => t.state === 'verified_done').length} من ${tasks.length} مثبتة${taken ? `، و${taken} قبلتها أنت بملاحظة قائمة` : ''}${aside ? `، و${aside} في قائمة مراجعتك بالتفويض` : ''}.${deliveredText(d)}`;
  }
  // v0.16.0: the one message under a mandate; what it speaks of is in ./director list, as it is when he reads it.
  if (e.type === 'letter') {
    const n = d.listNow(),
      count = (k: string) => n.waits.filter((w: any) => w.kind === k).length,
      waits = [
        count('held') ? `مهام محجوزة تنتظر قرارك: ${count('held')}` : '',
        count('question') ? `أسئلة: ${count('question')}` : '',
        count('close') ? `مرحلة نجحت فحوصها وإقفالها لك: ${n.waits.find((w: any) => w.kind === 'close').id}` : '',
        count('plan') ? 'خطة لم يُجِزها التفويض' : ''
      ].filter(Boolean),
      review = n.review.length ? `للمراجعة متى شئت: ${n.review.length}` : '',
      closed = n.stages.find((x: any) => x.id === e.stage),
      passed = e.passed?.length ? `عمل منجز لا تبدأ منه الخطة التالية (رفضتَه): ${e.passed.join('، ')}` : '',
      rest = [...waits, review, passed].filter(Boolean).join('؛ '),
      where = 'التفاصيل والتوصيات: ./director list';
    if (e.reason === 'work_done')
      return `اكتمل العمل: أُقفلت كل مراحل الخطة الرئيسية وانتهى التفويض. ${rest ? `${rest}. ` : ''}${where}`;
    if (e.reason === 'stage_closed')
      return `أُقفلت المرحلة ${e.stage} (${closed?.title ?? ''}) بفحوصها تحت التفويض، والعمل مستمر. تقدر تستخدم الآن: ${closed?.usable ?? ''}. ${rest ? `${rest}. ` : ''}${where}`;
    return `لا يمضي شيء دونك الآن. ${rest}. ${where}`;
  }
  // v0.17.2: the relay itself: what it met, since when, and what helps.
  if (e.type === 'relay_stuck')
    return `${/T3/.test(String((e.detail ?? [])[0])) ? 'T3 لا يجيب' : 'المتابع لا يقدر يعمل'} منذ أكثر من ${Math.round(OUTAGE_TELL_MS / 60000)} دقائق، والعمل واقف: ${String((e.detail ?? [])[0] ?? '').slice(0, 160)}. افتح T3 على الجهاز، وإن كان معلّقًا فأعد تشغيله. يكمل المتابع وحده بعدها.`;
  if (e.type === 'relay_back')
    return `رجع الاتصال بعد ${e.minutes} دقيقة، والمتابع يعمل. إن انقطع تشغيل في هذه المدة يعرضه عليك المدير.`;
  if (e.reason === 'exit_check_process')
    return `فحص نهاية مرحلة ترك عملية ما زالت تعمل، فلا يُرسل شيء حتى تنتهي (${String((e.detail ?? [])[0] ?? '').slice(0, 120)}). المخرج في ./director report.`;
  if (e.reason === 'delivery_blocked')
    return `التسليم متوقف${e.taskId ? ` عند ${e.taskId}` : ''}: ${String((e.detail ?? [])[0] ?? '').slice(0, 200)}. بعد إصلاح السبب: ./director deliver`;
  if (e.reason === 'runs_short')
    return `الخطة واقفة: الباقي من التشغيلات لا يكفي لإتمامها (${String((e.detail ?? [])[0] ?? '').slice(0, 80)})، ولا يُصرف شيء حتى تقرر. افتح جلسة المدير: المخارج في ./director report.`;
  // v0.15.0: the stops of a mandate; the exits are in the report.
  const why = String((e.detail ?? [])[0] ?? '').slice(0, 200);
  if (e.reason === 'mandate_suspended')
    return `التفويض معلّق: ${why}. لا تُرسل خطته شيئًا، ويكمل وحده إذا عاد عزل الجلسات. المخارج في ./director report.`;
  if (e.reason === 'mandate_decision')
    return `خطة تنتظر قرارك: لم يُجِزها التفويض${why ? ` (${why})` : ''}. افتح جلسة المدير ليعرضها عليك.`;
  if (e.reason === 'mandate_no_judgement')
    return 'خطة تنتظر قرارك: لم يُصدر المقرِّر حكمًا بعد كل محاولاته. افتح جلسة المدير؛ المخارج في ./director report.';
  if (e.reason === 'decision_unsettled')
    return `المقرِّر واقف في جلسة المراجع: ${why}. افتحها في T3؛ المخارج في ./director report.`;
  if (e.type === 'manager_idle' && e.toPlan !== undefined)
    return `العمل واقف بين خطتين: لم يكتب المدير الخطة التالية للمرحلة ${e.stage ?? ''} بعد تذكيره مرتين. افتح جلسته.`;
  if (e.type === 'manager_idle' && e.mandate)
    return e.stands === 'go'
      ? `خطة أجازها التفويض ولم يمكن تنفيذ اعتمادها${why ? `: ${why}` : ''}. يُعاد وحده؛ المخارج في ./director report.`
      : e.stands === 'allowance'
        ? 'خطة تنتظر قرار التفويض: توقف المقرِّر لنفاد حصته، وعادت، ولم يُطلب القرار ثانية. المدير متوقف في جلسته.'
        : e.stands === 'wanted'
          ? 'خطة تنتظر ولا شيء يعمل: لم يُطلب قرار التفويض فيها بعد. المدير متوقف في جلسته.'
          : 'خطة تنتظر ولا شيء يعمل: أعادها قرار التفويض إلى المدير ولم يقدّم نسخة معدّلة. قد يكون ينتظر ردك في جلسته.';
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
  // v0.17.3: the same two, where the finding would go on holding the mandate once it is accepted.
  repair_limit_knowing:
    'إن قبل المالك العمل كما هو وملاحظة المراجع مسجّلة: accept --task ID --reason "…" (الفحوص الآلية ناجحة)؛ لكن الملاحظة أمنية أو تمس البيانات، فيبقى التفويض موقوفًا عن خطط هذه المرحلة إلا إن قال المالك أيضًا إنه يستمر على علم بها: أضف --knowing؛ أو abandon --reason "…" ثم خطة جديدة بحدود أو مهمة أضيق',
  run_limit_knowing:
    'إن قبل المالك العمل كما هو وملاحظة المراجع مسجّلة: accept --task ID --reason "…" (الفحوص الآلية ناجحة)؛ لكن الملاحظة أمنية أو تمس البيانات، فيبقى التفويض موقوفًا عن خطط هذه المرحلة إلا إن قال المالك أيضًا إنه يستمر على علم بها: أضف --knowing؛ أو abandon --reason "…" ثم خطة جديدة',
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
/** The exit for a stopped task, with `ID` where its id goes; '' when it has none to show. A reason the table does not know (a worker's own words) is still retryable once quiescent. */
export function exitHint(t: any, d?: Director): string {
  if (t.state === 'abandoned') return '';
  // v0.13.3 (B.2): whether accept is offered is one answer (acceptOffer), the same the run line gives.
  const hint =
    (isHeld(t)
      ? (d?.acceptOffer(t) ? EXIT.held : EXIT.held_failing).replace(/ENTRY/g, t.entry)
      : t.reason === 'repair_limit' && d?.acceptOffer(t)
        ? d.holdsMandate(t)
          ? EXIT.repair_limit_knowing
          : EXIT.repair_limit_acceptable
        : t.reason === 'run_limit' && d?.acceptOffer(t)
          ? d.holdsMandate(t)
            ? EXIT.run_limit_knowing
            : EXIT.run_limit_acceptable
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
