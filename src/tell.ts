// v0.13.3 (A.5): the owner's notify pass and its texts, moved here unchanged from src/cli.ts (0.13.2), so that the tests hand notices over
// through the very function `watch` calls and read what the owner's notify program received ("the receiver is the oracle").
import { spawnSync } from 'node:child_process';
import { basename } from 'node:path';
import { byMandate, Director } from './director.ts';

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
      rest = [...waits, review].filter(Boolean).join('؛ '),
      where = 'التفاصيل والتوصيات: ./director list';
    if (e.reason === 'work_done')
      return `اكتمل العمل: أُقفلت كل مراحل الخطة الرئيسية وانتهى التفويض. ${rest ? `${rest}. ` : ''}${where}`;
    if (e.reason === 'stage_closed')
      return `أُقفلت المرحلة ${e.stage} (${closed?.title ?? ''}) بفحوصها تحت التفويض، والعمل مستمر. تقدر تستخدم الآن: ${closed?.usable ?? ''}. ${rest ? `${rest}. ` : ''}${where}`;
    return `لا يمضي شيء دونك الآن. ${rest}. ${where}`;
  }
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
