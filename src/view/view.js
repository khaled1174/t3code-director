// Project Director, the interface (v0.17.0). Plain JavaScript, no framework, no build. It only reads: the page asks the local server
// (or, in a snapshot, the data block inside the file) and draws. Every text that came from a record goes in as a text node.
'use strict';
(() => {
  const snapEl = document.getElementById('snapshot'),
    SNAP = snapEl ? JSON.parse(snapEl.textContent) : null,
    main = document.getElementById('main'),
    top = document.getElementById('top');
  const st = { route: null, data: null, error: null, live: !SNAP, offset: 0, loadedFor: null, seq: 0 };

  // ---- small tools -------------------------------------------------------------------------------------------------------------------
  /** h('div.a.b', {attrs}, ...children). `css` sets style properties through the CSSOM (the content policy allows no style attribute). */
  function h(spec, attrs, ...kids) {
    const [tag, ...cls] = spec.split('.'),
      el = document.createElement(tag || 'div');
    if (cls.length) el.className = cls.join(' ');
    for (const [k, v] of Object.entries(attrs || {})) {
      if (v === null || v === undefined || v === false) continue;
      if (k === 'css') for (const [p, x] of Object.entries(v)) el.style.setProperty(p, x);
      else el.setAttribute(k, v === true ? '' : String(v));
    }
    for (const c of kids.flat(Infinity)) if (c !== null && c !== undefined && c !== false) el.append(c.nodeType ? c : document.createTextNode(String(c)));
    return el;
  }
  /** A text written by an agent or taken from the record: its own direction, never markup. */
  const said = (spec, text, attrs) => h(spec, { dir: 'auto', ...(attrs || {}) }, text);
  const ltr = (spec, text, attrs) => h(spec, { dir: 'ltr', ...(attrs || {}) }, text);
  /** Makes `a` what `b` is, keeping the nodes: what is open stays open, the scroll and the focus stay where they are. */
  function morph(a, b) {
    if (a.nodeType !== b.nodeType || a.nodeName !== b.nodeName || (a.dataset && a.dataset.k) !== (b.dataset && b.dataset.k)) {
      a.replaceWith(b);
      return b;
    }
    if (a.nodeType !== 1) {
      if (a.data !== b.data) a.data = b.data;
      return a;
    }
    const keep = n => n === 'style' || (n === 'open' && a.nodeName === 'DETAILS');
    for (const { name, value } of [...b.attributes]) if (!keep(name) && a.getAttribute(name) !== value) a.setAttribute(name, value);
    for (const { name } of [...a.attributes]) if (!keep(name) && !b.hasAttribute(name)) a.removeAttribute(name);
    if (a.style.cssText !== b.style.cssText) a.style.cssText = b.style.cssText;
    if (a.nodeName === 'INPUT') {
      if (document.activeElement !== a && a.value !== b.value) a.value = b.value;
      return a;
    }
    const byKey = new Map();
    for (const n of a.childNodes) if (n.dataset && n.dataset.k) byKey.set(n.dataset.k, n);
    let i = 0;
    for (const nb of [...b.childNodes]) {
      const k = nb.dataset && nb.dataset.k,
        at = a.childNodes[i];
      let na = k ? byKey.get(k) : at && !(at.dataset && at.dataset.k) && at.nodeName === nb.nodeName ? at : null;
      if (na) {
        if (at !== na) a.insertBefore(na, at || null);
        morph(na, nb);
      } else a.insertBefore(nb, at || null);
      i++;
    }
    while (a.childNodes.length > i) a.lastChild.remove();
    return a;
  }
  const now = () => (SNAP ? Date.parse(SNAP.home.now) : Date.now() + st.offset);
  const T = v => (typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN);
  const two = n => String(n).padStart(2, '0');
  /** 3 س 18 د. Real durations only; under a minute in seconds. */
  function dur(msv) {
    if (!Number.isFinite(msv)) return 'غير مسجّل';
    const s = Math.max(0, Math.round(msv / 1000));
    if (s < 60) return `${s} ث`;
    const m = Math.floor(s / 60);
    if (m < 60) return s % 60 && m < 10 ? `${m} د ${s % 60} ث` : `${m} د`;
    const hh = Math.floor(m / 60);
    if (hh < 48) return m % 60 ? `${hh} س ${m % 60} د` : `${hh} س`;
    const d = Math.floor(hh / 24);
    return hh % 24 ? `${d} ي ${hh % 24} س` : `${d} ي`;
  }
  const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
  const clock = v => {
    const d = new Date(T(v));
    return Number.isFinite(d.getTime()) ? `${two(d.getHours())}:${two(d.getMinutes())}` : 'غير مسجّل';
  };
  const day = v => {
    const d = new Date(T(v));
    return Number.isFinite(d.getTime()) ? `${d.getDate()} ${MONTHS[d.getMonth()]}` : '';
  };
  const sameDay = (a, b) => new Date(T(a)).toDateString() === new Date(T(b)).toDateString();
  const when = v => (Number.isFinite(T(v)) ? (sameDay(v, now()) ? clock(v) : `${day(v)} ${clock(v)}`) : 'غير مسجّل');
  const since = v => (Number.isFinite(T(v)) ? `منذ ${dur(now() - T(v))}` : 'منذ وقت غير مسجّل');
  const time = (v, text) => h('time', { datetime: Number.isFinite(T(v)) ? new Date(T(v)).toISOString() : null, title: Number.isFinite(T(v)) ? new Date(T(v)).toLocaleString('ar-u-nu-latn') : null }, text || when(v));
  const count = (n, one, two_, few, many) => (n === 1 ? one : n === 2 ? two_ : n >= 3 && n <= 10 ? `${n} ${few}` : `${n} ${many}`);
  const enc = encodeURIComponent;
  /** A text of ours comes in two languages ({ar, en}); this page is the Arabic one until it is replaced. */
  const tx = v => (v && typeof v === 'object' ? v.ar : v) || '';
  /** Standing still is said in red only after three minutes: a manager between two commands is not a standstill. */
  const stalled = p => !!p.idle && now() - T(p.idle.since) >= 180000;

  // ---- the address: #/p/SLUG/PLAN/t/TASK?q=…&sel=… --------------------------------------------------------------------------------------
  function parse() {
    const raw = location.hash.replace(/^#\/?/, ''),
      [path, query = ''] = raw.split('?'),
      seg = path.split('/').filter(Boolean).map(decodeURIComponent),
      q = Object.fromEntries(new URLSearchParams(query));
    if (seg[0] === 'p' && seg[1]) return { slug: seg[1], plan: seg[2] || null, task: seg[3] === 't' ? seg[4] || null : null, q };
    return { slug: null, plan: null, task: null, q };
  }
  const href = (slug, plan, task, q) => {
    const qs = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v)).toString();
    return '#/' + (slug ? `p/${enc(slug)}` + (plan ? `/${enc(plan)}` + (task ? `/t/${enc(task)}` : '') : '') : '') + (qs ? '?' + qs : '');
  };
  /** Changes one thing in the address without a new history entry (a filter, what is selected), and draws again. */
  function setQ(k, v) {
    const r = parse();
    if (v) r.q[k] = v;
    else delete r.q[k];
    history.replaceState(null, '', href(r.slug, r.plan, r.task, r.q));
    st.route = parse();
    draw();
  }
  const pathOf = r => (r.task ? `p/${enc(r.slug)}/plan/${enc(r.plan)}/task/${enc(r.task)}` : r.plan ? `p/${enc(r.slug)}/plan/${enc(r.plan)}` : r.slug ? `p/${enc(r.slug)}` : 'home');

  // ---- data -----------------------------------------------------------------------------------------------------------------------------
  function fromSnap(r) {
    const P = r.slug ? SNAP.projects[r.slug] : null;
    if (!r.slug) return SNAP.home;
    if (!P) return null;
    if (!r.plan) return P.project;
    const pl = P.plans[r.plan];
    if (!pl) return null;
    return r.task ? pl.tasks[r.task] || null : pl.plan;
  }
  async function load(keep) {
    const r = parse(),
      key = pathOf(r),
      my = ++st.seq;
    if (!keep || st.loadedFor !== key) {
      if (st.loadedFor !== key) st.data = null;
    }
    st.route = r;
    try {
      let data;
      if (SNAP) data = fromSnap(r);
      else {
        const res = await fetch('/api/' + key, { cache: 'no-store' });
        if (res.status === 404) data = null;
        else if (!res.ok) throw new Error(res.status === 503 ? 'السجل مقفل الآن؛ تُعاد القراءة مع أول تغيير' : `تعذّرت القراءة (${res.status})`);
        else data = await res.json();
        if (data && data.now) st.offset = Date.parse(data.now) - Date.now();
      }
      if (my !== st.seq) return;
      st.error = data === null ? 'لا شيء في السجل بهذا العنوان. قد يكون تغيّر، أو أن العنوان قديم.' : null;
      if (data !== null || st.loadedFor !== key) st.data = data;
      st.loadedFor = key;
    } catch (e) {
      if (my !== st.seq) return;
      st.error = String(e.message || e);
    }
    draw();
  }

  // ---- words ----------------------------------------------------------------------------------------------------------------------------
  const STATE = {
    ready: 'لم تبدأ',
    running: 'تعمل',
    reported_done: 'أنهاها المنفّذ، وتنتظر الفحص والمراجعة',
    verifying: 'تُفحص',
    needs_fix: 'أُعيدت للإصلاح',
    verified_done: 'مثبتة',
    accepted: 'قبلها المالك بملاحظة قائمة',
    awaiting_owner: 'تنتظر المالك',
    blocked_external: 'متوقفة',
    delivery_unknown: 'لم يثبت وصولها',
    abandoned: 'ملغاة'
  };
  const PLAN_STATE = { draft: 'تنتظر الموافقة', running: 'جارية', paused: 'متوقفة مؤقتًا', complete: 'مكتملة', abandoned: 'ملغاة', replaced: 'استُبدلت قبل أن تكتمل' };
  const LANES = [
    ['owner', 'المالك'],
    ['manager', 'المدير'],
    ['decider', 'المقرِّر'],
    ['executor', 'المنفّذ'],
    ['checks', 'المحرك'],
    ['reviewer', 'المراجع'],
    ['other', 'تشغيل آخر'],
    ['relay', 'المتابعة']
  ];
  const ROLE = { executor: 'المنفّذ', reviewer: 'المراجع' };
  const CAT = {
    work: 'وكلاء يعملون',
    unwatched: 'تشغيل بلا متابعة حيّة',
    checks: 'فحوص آلية',
    'owner:plan': 'انتظار موافقة المالك على الخطة',
    'owner:amendment': 'انتظار موافقة المالك على إضافة',
    'owner:stop': 'توقف بانتظار قرار المالك',
    'owner:paused': 'إيقاف مؤقت',
    'gap:next': 'خطة اكتملت ولا خطة بعدها',
    other: 'توقف آخر'
  };
  const CAT_NOTE = {
    unwatched: 'نهاية التشغيل هنا هي اللحظة التي رآها المحرك. المتابعة التلقائية وُجدت ميتة، فقد يكون العمل انتهى قبل ذلك ولم يُوقَظ أحد.',
    other: 'لا يقول السجل ماذا كان يُنتظر: بين تشغيلين، أو والمدير لم يتحرك.',
    work: 'من الإرسال إلى اللحظة التي رأى فيها المحرك أن التشغيل انتهى.'
  };
  const WAIT = { plan: 'موافقة على الخطة', amendment: 'موافقة على إضافة', stop: 'قرار', paused: 'إيقاف مؤقت' };
  const VERDICT = { verified_done: 'ثُبّتت', needs_fix: 'أُعيدت للإصلاح', awaiting_owner: 'توقفت للمالك', needs_owner: 'توقفت للمالك', blocked_external: 'توقفت', plan_complete: 'اكتملت الخطة' };
  const OUTCOME = { completed: 'انتهى ورفع نتيجته', failed: 'فشل التشغيل', owner_finished: 'حسمه المالك: انتهى', owner_stopped: 'حسمه المالك: توقف', not_sent: 'لم يُرسل' };
  const EVENT = {
    plan_prepared: 'عُرضت الخطة',
    plan_approved: 'وافق المالك على الخطة',
    amendment_prepared: 'عُرضت إضافة',
    plan_amended: 'أُضيفت مهام',
    plan_abandoned: 'أُلغيت الخطة',
    main_plan_prepared: 'عُرضت الخطة الرئيسية',
    main_plan_approved: 'وافق المالك على الخطة الرئيسية',
    stage_closed: 'أقفل المالك مرحلة',
    stage_out_of_order: 'سمح المالك بخطة خارج الترتيب',
    manager_direction: 'المدير أرسل توجيهًا',
    manager_idle: 'المدير واقف ولا شيء يعمل',
    retry_requested: 'طُلبت إعادة المحاولة',
    owner_accepted_findings: 'قبل المالك المهمة بملاحظة قائمة',
    owner_accepted: 'قبل المالك التغيير',
    owner_resolution: 'حسم المالك تشغيلًا',
    runs_spend_chosen: 'اختار المالك صرف الباقي',
    paused: 'إيقاف مؤقت',
    resumed: 'استئناف',
    revoked: 'سُحبت الموافقة',
    team_changed: 'غيّر المالك الفريق',
    git_init: 'أُنشئ مستودع Git',
    relay_died: 'وُجدت المتابعة ميتة',
    relay_launchd: 'macOS يشغّل المتابعة',
    relay_error: 'خطأ في المتابعة',
    delivery_branch_created: 'أُنشئ فرع التسليم',
    delivery_committed: 'ثُبّت العمل في Git',
    delivery_pushed: 'دُفع الفرع',
    delivery_pr_opened: 'فُتح طلب الدمج',
    delivery_blocked: 'توقف التسليم',
    delivery_unblocked: 'عاد التسليم',
    report_mismatch: 'تقرير المنفّذ لا يطابق ما تغيّر',
    run_continued: 'التشغيل استمر في دور جديد',
    map_learned: 'أُضيفت ملاحظة إلى خريطة المشروع',
    decision: 'قرار المقرِّر'
  };
  const ACCESS = { 'full-access': 'بلا عزل (full-access)', auto: 'auto', 'auto-accept-edits': 'auto-accept-edits', 'approval-required': 'approval-required' };
  const RISK = { security: 'خطر أمني', data_loss: 'خطر فقد بيانات', other: 'خطر آخر', unsaid: 'الخطر لم يُذكر' };
  const NOT = 'غير مسجّل';

  // ---- shared pieces --------------------------------------------------------------------------------------------------------------------
  function waitItem(w, slugName, slug) {
    const to = w.taskId && w.planKey ? href(slug, w.planKey, w.taskId) : w.planKey ? href(slug, w.planKey) : href(slug);
    return h(
      `li.wait.${w.tier}`,
      { 'data-k': `w:${slug}:${w.kind}:${w.taskId || ''}:${tx(w.title)}` },
      h('p.wait-head', null, h('a', { href: to }, said('span', tx(w.title))), ' ', h('span.since', null, time(w.since, since(w.since)))),
      slugName ? h('p.wait-where', null, 'في ', h('a', { href: href(slug) }, said('span', slugName))) : null,
      (w.body || []).map(x => said('p.wait-body', (x.label ? tx(x.label) + ': ' : '') + x.text)),
      w.link ? h('p', null, h('a', { href: w.link, rel: 'noreferrer noopener', target: '_blank' }, ltr('span', w.link))) : null,
      (w.does || []).length ? h('div.wait-say', null, h('span.lead', null, 'تفعله أنت'), h('ul', null, w.does.map(s => said('li', tx(s))))) : null,
      (w.say || []).length ? h('div.wait-say', null, h('span.lead', null, 'قل للمدير في المحادثة'), h('ul', null, w.say.map(s => h('li', null, `«${tx(s)}»`, s.note ? h('span.dim', null, ` ${tx(s.note)}`) : null)))) : null,
      w.hint ? h('p.wait-hint', null, tx(w.hint)) : null,
      w.exit ? h('p.wait-exit', null, h('span.lead', null, 'المخرج كما يقوله المحرك'), ' ', said('span', tx(w.exit))) : null
    );
  }
  /** Where the time went, to true scale: one bar, a stretch for each kind in order. */
  function bar(split, opt) {
    if (!split || !(split.to > split.from)) return h('div.bar.none', null, 'لا وقت مسجّل بعد');
    const total = Math.max(1, (split.open ? now() : split.to) - split.from),
      segs = split.segs.map(s => [s[0], s[1], s[2]]);
    if (split.open && segs.length) segs[segs.length - 1][1] = Math.max(segs[segs.length - 1][1], now());
    return h(
      'div.bar',
      { role: 'img', 'aria-label': `أين ذهب الوقت، بالمقياس الحقيقي: ${dur(total)}`, 'data-from': split.from, 'data-total': total, ...(opt && opt.jump ? { 'data-jump': '1' } : {}) },
      segs.map(([a, b, c]) => h(`span.seg.c-${c.replace(':', '-')}`, { css: { 'flex-grow': String(Math.max(0, b - a)) }, title: `${CAT[c] || c}: ${dur(b - a)} (${clock(a)} إلى ${clock(b)})` }))
    );
  }
  function totalsOf(split) {
    const t = {};
    if (!split) return t;
    const segs = split.segs.map(s => [...s]);
    if (split.open && segs.length) segs[segs.length - 1][1] = Math.max(segs[segs.length - 1][1], now());
    for (const [a, b, c] of segs) t[c] = (t[c] || 0) + (b - a);
    return t;
  }
  function legend(split) {
    const t = totalsOf(split),
      all = Object.values(t).reduce((a, b) => a + b, 0) || 1,
      order = ['work', 'unwatched', 'checks', 'owner:plan', 'owner:amendment', 'owner:stop', 'owner:paused', 'other'].filter(c => t[c] > 0);
    return h(
      'table.legend',
      null,
      h('caption', null, `أين ذهب الوقت: ${dur(all)} ${split.open ? 'حتى الآن' : 'من عرض الخطة إلى آخر ما سُجّل'}`),
      h(
        'tbody',
        null,
        order.map(c =>
          h(
            'tr',
            { 'data-k': c },
            h('th', { scope: 'row' }, h(`span.key.c-${c.replace(':', '-')}`), CAT[c]),
            h('td.num', null, dur(t[c])),
            h('td.num.share', null, `${Math.round((t[c] / all) * 100)}%`),
            h('td.why', null, CAT_NOTE[c] || '')
          )
        )
      )
    );
  }
  const stageLine = s =>
    !s ? 'بلا خطة رئيسية' : s.allClosed ? `كل المراحل مقفلة (${s.of})` : [`المرحلة ${s.index} من ${s.of}: `, said('span', s.title || s.id)];
  /** What runs now and whether anything is watching it, as sentences. The worst is said first. */
  function nowLines(p) {
    const out = [],
      relayDown = p.relay && p.relay.state !== 'alive';
    for (const r of p.running)
      out.push(h('li.run', { 'data-k': r.attemptId }, h('span.pulse', { 'aria-hidden': 'true' }), `${ROLE[r.role] || r.role} يعمل على `, ltr('span', r.taskId || '?'), ` ${since(r.since)}`, r.model ? [' ', ltr('span.dim', `(${r.model})`)] : null, r.state === 'unknown' ? ' ولم يثبت وصول الطلب بعد' : ''));
    if (p.checking) out.push(h('li.run', { 'data-k': 'chk' }, h('span.pulse', { 'aria-hidden': 'true' }), 'فحوص آلية تعمل'));
    if (p.relay && p.relay.state === 'dead')
      out.push(h('li.alarm', { 'data-k': 'relay' }, `المتابعة التلقائية ماتت دون توقف نظيف${p.relay.startedAt ? ` (كانت قد بدأت ${when(p.relay.startedAt)})` : ''}. `, p.running.length ? 'إن انتهى التشغيل الجاري فلن يوقظ أحدٌ المدير.' : 'لا أحد يوقظ المدير حتى يشغّل أمرًا.'));
    else if (p.relay && p.relay.state === 'off' && p.relay.needed)
      out.push(h(`li.${p.running.length ? 'alarm' : 'warn'}`, { 'data-k': 'relay' }, 'لا متابعة تلقائية تعمل. ', p.running.length ? 'إن انتهى التشغيل الجاري فلن يوقظ أحدٌ المدير.' : 'تبدأ مع أمر المدير التالي.'));
    else if (p.relay && p.relay.state === 'alive')
      out.push(h('li.ok', { 'data-k': 'relay' }, p.relay.by === 'launchd' ? 'المتابعة التلقائية حيّة، ويشغّلها macOS' : 'المتابعة التلقائية حيّة من جلسة المدير، وتنتهي إذا أقفل T3 الجلسة', p.relay.startedAt ? ` (${since(p.relay.startedAt)})` : ''));
    if (p.idle) out.push(h(`li${stalled(p) ? '.alarm' : ''}`, { 'data-k': 'idle' }, `لا شيء يعمل ${since(p.idle.since)}، ولا شيء ينتظرك في السجل: الخطوة للمدير${stalled(p) && p.relay.state !== 'alive' ? '، ولا أحد يوقظه' : ''}.`));
    if (p.ended) out.push(h('li', { 'data-k': 'ended' }, p.ended.state === 'complete' ? 'اكتملت آخر خطة ' : 'أُلغيت آخر خطة ', time(p.ended.since, since(p.ended.since)), '، ولا خطة بعدها في السجل.'));
    else if (!p.plan) out.push(h('li', { 'data-k': 'noplan' }, 'لا خطة في السجل بعد.'));
    else if (!p.running.length && !p.checking && !p.idle && !relayDown && p.plan.state === 'running') out.push(h('li', { 'data-k': 'quiet' }, 'لا تشغيل جارٍ الآن.'));
    return out;
  }
  const problemLine = p => (p.state !== 'ok' ? h('p.problem', null, tx(p.problem)) : null);

  // ---- home -----------------------------------------------------------------------------------------------------------------------------
  function home(d) {
    const ok = d.projects.filter(p => p.state === 'ok'),
      waits = ok.flatMap(p => p.waits.map(w => ({ w, p }))),
      stops = ok.flatMap(p => p.stops.map(w => ({ w, p }))),
      silent = ok.filter(p => stalled(p) || (p.relay.state !== 'alive' && p.running.length)),
      broken = d.projects.filter(p => p.state !== 'ok'),
      loud = p => stalled(p) || (p.relay.state !== 'alive' && p.running.length),
      rank = p => (p.state !== 'ok' ? 3 : loud(p) || p.waits.length ? 0 : p.stops.length || p.running.length ? 1 : 2);
    waits.sort((x, y) => (T(x.w.since) || 0) - (T(y.w.since) || 0));
    return [
      h(
        'section.lead-block',
        { 'data-k': 'lead' },
        h('h1.headline', null, waits.length ? count(waits.length, 'أمر واحد ينتظرك', 'أمران ينتظرانك', 'أمور تنتظرك', 'أمرًا ينتظرك') : 'لا شيء ينتظرك'),
        h(
          'p.sub',
          null,
          [
            silent.length ? count(silent.length, 'مشروع واحد واقف أو يعمل بلا متابعة', 'مشروعان واقفان أو يعملان بلا متابعة', 'مشاريع واقفة أو تعمل بلا متابعة', 'مشروعًا واقفًا أو يعمل بلا متابعة') : null,
            stops.length ? count(stops.length, 'مهمة واحدة متوقفة والخطوة للمدير', 'مهمتان متوقفتان والخطوة للمدير', 'مهام متوقفة والخطوة للمدير', 'مهمة متوقفة والخطوة للمدير') : null,
            broken.length ? count(broken.length, 'سجل واحد لم يُقرأ', 'سجلان لم يُقرآ', 'سجلات لم تُقرأ', 'سجلًا لم يُقرأ') : null
          ]
            .filter(Boolean)
            .join('، ') || (ok.some(p => p.running.length) ? 'العمل جارٍ.' : 'ولا شيء واقف بلا سبب مسجّل.')
        ),
        silent.length ? h('ul.now.loud', null, silent.map(p => h('li.alarm', { 'data-k': p.slug }, h('a', { href: href(p.slug) }, said('span', p.name)), ': ', p.idle ? `لا شيء يعمل ${since(p.idle.since)} ولا شيء ينتظرك في السجل. الخطوة للمدير${p.relay.state !== 'alive' ? '، ولا أحد يوقظه' : ''}.` : 'تشغيل جارٍ ولا متابعة حيّة: إن انتهى فلن يوقظ أحدٌ المدير.'))) : null,
        waits.length ? h('ul.waits', null, waits.map(({ w, p }) => waitItem(w, d.projects.length > 1 ? p.name : null, p.slug))) : null
      ),
      h(
        'section.projects',
        { 'data-k': 'projects', 'aria-label': 'المشاريع' },
        [...d.projects]
          .sort((a, b) => rank(a) - rank(b) || String(b.lastWork || '').localeCompare(String(a.lastWork || '')))
          .map(p =>
            p.state !== 'ok'
              ? h('article.project.broken', { 'data-k': p.slug }, h('h2', null, ltr('span', p.folder)), problemLine(p))
              : h(
                  'article.project',
                  { 'data-k': p.slug },
                  h('h2', null, h('a', { href: href(p.slug) }, said('span', p.name))),
                  h('p.stage-line', null, stageLine(p.stage)),
                  h('ul.now', null, nowLines(p)),
                  p.stops.length ? h('ul.waits.small', null, p.stops.map(w => waitItem(w, null, p.slug))) : null,
                  p.plan
                    ? h(
                        'div.plan-line',
                        null,
                        h('p', null, h('a.block', { href: href(p.slug, p.plan.key) }, said('span', p.plan.title || 'الخطة')), h('span.dim', null, `${PLAN_STATE[p.plan.state]}، ${p.plan.done + p.plan.accepted} من ${p.plan.total} مهام`)),
                        bar(p.plan.split)
                      )
                    : null
                )
          )
      ),
      d.projects.length ? barKey() : h('p', null, 'لا مدير معروض. شغّل ./director view داخل مجلد مدير، أو أضف مجلدات بـ --also.')
    ];
  }
  const barKey = () =>
    h(
      'p.bar-key',
      { 'data-k': 'key' },
      'الشريط بالمقياس الحقيقي: ',
      ['work', 'unwatched', 'checks', 'owner-plan', 'other'].map((c, i) => [h(`span.key.c-${c}`), ['وكلاء يعملون', 'تشغيل بلا متابعة', 'فحوص', 'ينتظرك', 'توقف آخر'][i], ' '])
    );

  // ---- project --------------------------------------------------------------------------------------------------------------------------
  function project(d, r) {
    if (d.state !== 'ok') return [h('h1', null, ltr('span', d.folder)), problemLine(d)];
    const q = (r.q.q || '').trim().toLowerCase(),
      f = r.q.f || 'all',
      match = p => (f === 'all' || (f === 'open' ? ['running', 'paused', 'draft'].includes(p.state) : f === 'accepted' ? p.accepted > 0 : p.state === f)) && (!q || `${p.title || ''} ${p.key} ${p.stageId || ''}`.toLowerCase().includes(q)),
      shown = [...d.plans].reverse().filter(match),
      gapAfter = Object.fromEntries(d.gaps.map(g => [g.after, g])),
      m = d.mainPlan;
    const filters = [
      ['all', 'الكل'],
      ['open', 'جارية'],
      ['complete', 'مكتملة'],
      ['abandoned', 'ملغاة'],
      ['accepted', 'فيها قبول بملاحظة']
    ];
    return [
      h('h1', { 'data-k': 'h' }, said('span', d.name)),
      h('ul.now', { 'data-k': 'now' }, nowLines(d)),
      d.waits.length || d.stops.length
        ? h('section.lead-block', { 'data-k': 'waits' }, h('h2', null, d.waits.length ? count(d.waits.length, 'أمر واحد ينتظرك', 'أمران ينتظرانك', 'أمور تنتظرك', 'أمرًا ينتظرك') : 'متوقف، والخطوة للمدير'), h('ul.waits', null, [...d.waits, ...d.stops].map(w => waitItem(w, null, d.slug))))
        : null,
      m
        ? h(
            'section',
            { 'data-k': 'stages' },
            h('h2', null, 'الخطة الرئيسية'),
            said('p.dim', m.title),
            h(
              'ol.stages',
              null,
              m.stages.map((s, i) => {
                const cur = d.stage && !d.stage.allClosed && d.stage.id === s.id;
                return h(
                  `li.stage${s.closed ? '.closed' : cur ? '.current' : ''}`,
                  { 'data-k': s.id, 'aria-current': cur ? 'step' : null },
                  h(
                    'details',
                    { 'data-k': 'd' + s.id, open: cur },
                    h('summary', null, h('span.n', null, String(i + 1)), said('span.t', s.title), h('span.dim', null, s.closed ? ` أُقفلت ${when(s.closed.at)}` : cur ? ' الحالية' : '', s.plans ? `، ${count(s.plans, 'خطة واحدة', 'خطتان', 'خطط', 'خطة')}` : '')),
                    h('dl', null, h('dt', null, 'تقدر تستخدم بعدها'), said('dd', s.usable), h('dt', null, 'تنتهي إذا'), said('dd', s.exit), s.closed ? [h('dt', null, 'قال المالك'), said('dd', s.closed.said || NOT), h('dt', null, 'الدليل'), said('dd', s.closed.evidence || NOT)] : null, s.exitChecks !== undefined ? [h('dt', null, 'فحوص الإقفال'), h('dd', null, `${s.exitChecks}${s.ownerSees ? '، ويراها المالك قبل الإقفال' : ''}`)] : null)
                  )
                );
              })
            )
          )
        : null,
      d.reviewList.length
        ? h(
            'section',
            { 'data-k': 'review' },
            h('h2', null, 'قائمة المراجعة'),
            h(
              'ul.rows',
              null,
              d.reviewList.map(x =>
                h(
                  'li',
                  { 'data-k': x.id },
                  h('p', null, x.planKey && x.taskId ? h('a', { href: href(d.slug, x.planKey, x.taskId) }, ltr('span', x.taskId)) : ltr('span', x.taskId || '?'), x.risk ? h(`span.tag.risk-${x.risk}`, null, RISK[x.risk]) : null, ' ', h('span.dim', null, x.decided ? `حُسمت ${when(x.decided.at)}: ${x.decided.as === 'fix' ? 'تُصلَح' : 'تبقى'}` : `تنتظر قرارك ${since(x.at)}`)),
                  x.finding ? said('p.body', x.finding) : null,
                  x.decided && x.decided.said ? said('p.quote', x.decided.said) : null
                )
              )
            )
          )
        : null,
      d.questions.length
        ? h(
            'section',
            { 'data-k': 'questions' },
            h('h2', null, 'أسئلة المدير'),
            h(
              'ul.rows',
              null,
              d.questions.map(x => h('li', { 'data-k': x.id }, said('p.body', x.text || ''), x.recommend ? h('p', null, h('span.lead', null, 'توصية المدير'), ' ', said('span', x.recommend)) : null, h('p.dim', null, x.answered ? ['أُجيب ', when(x.answered.at), ': ', said('span', x.answered.said || '')] : `ينتظر جوابك ${since(x.at)}`)))
            )
          )
        : null,
      d.decisions.length
        ? h(
            'section',
            { 'data-k': 'decisions' },
            h('h2', null, 'قرارات التفويض'),
            h(
              'ul.rows',
              null,
              d.decisions.map(x =>
                h(
                  'li',
                  { 'data-k': x.id },
                  h('details', { 'data-k': 'dd' + x.id }, h('summary', null, when(x.at), ': ', x.outcome === 'go' ? 'أُجيزت الخطة' : x.outcome === 'back' ? 'أُعيدت إلى المدير' : 'القرار للمالك', x.shadow ? ' (تجربة: المالك ما زال يوافق)' : '', x.planKey ? [' ', h('a', { href: href(d.slug, x.planKey) }, 'الخطة')] : null), h('ul', null, x.criteria.map(c => h('li', null, ltr('span', c.name), `: ${c.verdict === 'pass' ? 'تحقق' : 'لم يتحقق'} (${c.by === 'code' ? 'بالكود' : 'بالمقرِّر'}) `, c.evidence ? said('span.dim', c.evidence) : null))))
                )
              )
            )
          )
        : null,
      h(
        'section',
        { 'data-k': 'plans' },
        h('h2', null, 'الخطط'),
        h(
          'div.tools',
          null,
          h('label', null, h('span.vh', null, 'بحث في الخطط'), h('input', { type: 'search', 'data-q': 'q', value: r.q.q || '', placeholder: 'بحث في العناوين', autocomplete: 'off' })),
          h('div.chips', { role: 'group', 'aria-label': 'تصفية الخطط' }, filters.map(([k, t]) => h('button.chip', { type: 'button', 'data-set': 'f', 'data-v': k === 'all' ? '' : k, 'aria-pressed': String(f === k) }, t)))
        ),
        shown.length
          ? h(
              'ol.plans',
              null,
              shown.map(p => {
                const tot = totalsOf(p.split),
                  all = Object.values(tot).reduce((a, b) => a + b, 0),
                  g = gapAfter[p.key];
                return [
                  g && !q && f === 'all' ? h('li.gap', { 'data-k': 'g' + p.key }, g.named ? `بين الخطتين ${dur(g.b - g.a)}: اكتملت السابقة ولم تُعرض التالية بعد` : `بين الخطتين ${dur(g.b - g.a)} (توقف آخر)`) : null,
                  h(
                    'li.plan-row',
                    { 'data-k': p.key },
                    h('p.t', null, h('a', { href: href(d.slug, p.key) }, said('span', p.title || p.key))),
                    h('p.meta', null, PLAN_STATE[p.state], p.stageId ? ['، المرحلة ', ltr('span', p.stageId)] : null, `، ${p.done} مثبتة`, p.accepted ? ` و${p.accepted} مقبولة بملاحظة` : '', ` من ${p.total}`, p.dropped ? `، ${p.dropped} ملغاة` : '', `، ${p.runs}${p.maxRuns ? ` من ${p.maxRuns}` : ''} تشغيلًا`, p.amendments ? `، ${count(p.amendments, 'إضافة واحدة', 'إضافتان', 'إضافات', 'إضافة')}` : ''),
                    h('p.meta', null, p.prepared ? ['عُرضت ', time(p.prepared), '، '] : null, p.approved ? ['وافقت ', time(p.approved.at), p.approved.via === 'mandate' ? ' بالتفويض' : ''] : 'لم تُعتمد', p.completed ? ['، اكتملت ', time(p.completed)] : null, p.abandoned ? ['، أُلغيت ', time(p.abandoned.at)] : null, all ? `، ${dur(all)}` : ''),
                    bar(p.split)
                  )
                ];
              })
            )
          : h('p.dim', null, d.plans.length ? 'لا خطة تطابق البحث أو التصفية.' : 'لا خطة في السجل بعد.')
      ),
      h(
        'section',
        { 'data-k': 'who' },
        h('h2', null, 'من يعمل'),
        h(
          'dl.facts',
          null,
          h('dt', null, 'المنسّق'),
          said('dd', d.team.coordinator || NOT),
          h('dt', null, 'الوكلاء الفرعيون'),
          said('dd', d.team.subagents || NOT),
          h('dt', null, 'المراجع'),
          said('dd', d.team.reviewer || NOT),
          h('dt', null, 'الجلسات'),
          h('dd', null, d.sessions.filter(s => s.active).map(s => h('span.session', null, `${ROLE[s.role] || s.role} `, ltr('span', `${s.model || '?'} …${s.session}`))) ),
          d.delivery ? [h('dt', null, 'التسليم'), h('dd', null, d.delivery.mode === 'pr' ? 'فرع وطلب دمج: ' : 'فرع: ', ltr('span', d.delivery.branch || NOT), `، ${d.delivery.commits} تثبيتًا`, d.delivery.pr ? ['، ', h('a', { href: d.delivery.pr, rel: 'noreferrer noopener', target: '_blank' }, 'طلب الدمج'), d.delivery.prState ? ` (${d.delivery.prState})` : ''] : null)] : null,
          d.mandate ? [h('dt', null, 'التفويض'), h('dd', null, { active: 'ساري', shadow: 'تجربة (المالك ما زال يوافق)', suspended: 'معلّق', revoked: 'مسحوب', ended: 'انتهى' }[d.mandate.state] || d.mandate.state, d.mandate.machineIsolated ? '، والوكلاء على جهاز خاص بهم' : '', d.mandate.why ? [': ', said('span', d.mandate.why)] : null)] : null
        ),
        h('p.dim', null, 'الكلفة لا يسجّلها المحرك، فلا تُعرض.')
      )
    ];
  }

  // ---- plan: the strip ------------------------------------------------------------------------------------------------------------------
  /**
   * The strip is not to one scale: a plan of eight hours with runs of forty seconds would show nothing. Time is cut where work starts and
   * stops. A stretch with work in it is as wide as the logarithm of its length; a silence of five minutes or more is folded to a
   * pleat that carries its real length. Inside each stretch time is linear. The bar above the strip is to true scale.
   */
  function layout(plan, items) {
    const end = plan.open ? now() : plan.to,
      from = plan.from,
      busy = items
        .filter(i => i.type === 'run' || i.type === 'check')
        .map(i => [i.a, Math.max(i.a, i.b === null || i.b === undefined ? (i.running ? end : i.a) : i.b)])
        .sort((x, y) => x[0] - y[0]),
      blocks = [];
    for (const [a, b] of busy) {
      const last = blocks[blocks.length - 1];
      if (last && a <= last[1] + 1000) last[1] = Math.max(last[1], b);
      else blocks.push([a, b]);
    }
    const segs = [];
    let cur = from,
      x = 0;
    const push = (a, b, kind) => {
      const d = b - a,
        w = kind === 'busy' ? Math.round(34 + 20 * Math.log2(1 + d / 30000)) : d < FOLD ? Math.round(6 + (d / FOLD) * 30) : Math.min(170, Math.round(76 + 12 * Math.log2(d / FOLD)));
      segs.push({ a, b, kind: kind === 'gap' && d >= FOLD ? 'pleat' : kind, x, w });
      x += w;
    };
    for (const [a, b] of blocks) {
      if (a > cur) push(cur, a, 'gap');
      push(Math.max(a, cur), Math.max(b, cur), 'busy');
      cur = Math.max(cur, b);
    }
    if (end > cur) push(cur, end, 'gap');
    const xOf = t => {
      if (t <= from) return 0;
      for (const s of segs) if (t <= s.b) return s.x + (s.b > s.a ? ((t - s.a) / (s.b - s.a)) * s.w : 0);
      return x;
    };
    return { segs, width: x, xOf, end };
  }
  const LABEL_W = 76,
    FOLD = 5 * 60000;
  function strip(d, r) {
    const p = d.plan,
      L = layout(p, d.items),
      sel = r.q.sel || null,
      lanes = LANES.filter(([k]) => ['owner', 'manager', 'executor', 'checks', 'reviewer', 'relay'].includes(k) || d.items.some(i => i.lane === k)),
      at = t => ({ 'inset-inline-start': `${LABEL_W + L.xOf(t)}px` }),
      span = (a, b, min) => ({ 'inset-inline-start': `${LABEL_W + L.xOf(a)}px`, width: `${Math.max(min, L.xOf(b) - L.xOf(a))}px` });
    const ticks = [];
    let lastX = -100,
      lastDay = null;
    for (const s of L.segs) {
      if (s.kind === 'gap') continue;
      if (s.x - lastX >= 54 || s.kind === 'pleat') {
        const newDay = lastDay === null || !sameDay(lastDay, s.a);
        ticks.push(h('span.tick', { 'data-k': 't' + s.a, css: { 'inset-inline-start': `${LABEL_W + s.x}px` } }, ltr('span', clock(s.a)), newDay ? h('span.day', null, day(s.a)) : null));
        lastX = s.x;
        lastDay = s.a;
      }
    }
    const draw = i => {
      const on = sel === i.id ? '.on' : '';
      if (i.type === 'run') {
        const end = i.b ?? (i.running ? L.end : null),
          cls = `button.it.run.r-${i.lane}${i.running ? '.live' : ''}${i.unwatched ? '.unwatched' : ''}${end === null ? '.noend' : ''}${i.notSent ? '.notsent' : ''}${on}`,
          verdict = i.verdict && VERDICT[i.verdict] ? `، ${VERDICT[i.verdict]}` : '';
        return h(cls, { type: 'button', 'data-k': i.id, 'data-sel': i.id, 'aria-pressed': String(sel === i.id), css: end === null ? { 'inset-inline-start': `${LABEL_W + L.xOf(i.a)}px`, width: '44px' } : span(i.a, end, 6), title: `${ROLE[i.role] || i.role} على ${i.taskId}: ${i.running ? 'يعمل ' + since(i.a) : end === null ? 'لا نهاية مسجّلة' : dur(end - i.a)}${verdict}${i.unwatched ? '، ونهايته كما رآها المحرك بلا متابعة حيّة' : ''}` }, h('span.lbl', null, ltr('span', i.taskId || ''), end === null ? '' : ` ${dur(end - i.a)}`), i.verdict === 'needs_fix' ? h('span.mark.fix', { 'aria-hidden': 'true' }) : i.verdict === 'verified_done' ? h('span.mark.ok', { 'aria-hidden': 'true' }) : i.verdict && i.verdict !== 'plan_complete' ? h('span.mark.stop', { 'aria-hidden': 'true' }) : null);
      }
      if (i.type === 'check') return h(`button.it.check${i.passed === false ? '.failed' : ''}${on}`, { type: 'button', 'data-k': i.id, 'data-sel': i.id, 'aria-pressed': String(sel === i.id), css: span(i.a, i.b, 10), title: `فحوص ${i.taskId || ''}: ${i.passed === null ? NOT : i.passed ? 'نجحت' : 'فشلت'}، ${dur(i.b - i.a)}` });
      if (i.type === 'wait') {
        const b = i.b ?? L.end;
        return h(`button.it.wait${i.b === null ? '.live' : ''}${on}`, { type: 'button', 'data-k': i.id, 'data-sel': i.id, 'aria-pressed': String(sel === i.id), css: span(i.a, b, 10), title: `${CAT['owner:' + i.why]}${i.taskId ? ` (${i.taskId})` : ''}: ${dur(b - i.a)}` }, h('span.lbl', null, `${WAIT[i.why]}${i.taskId ? ' ' : ''}`, i.taskId ? ltr('span', i.taskId) : null, ` ${dur(b - i.a)}`));
      }
      if (i.type === 'blind') {
        const b = i.b ?? L.end;
        return h(`button.it.blind${on}`, { type: 'button', 'data-k': i.id, 'data-sel': i.id, 'aria-pressed': String(sel === i.id), css: span(i.a, b, 10), title: `بلا متابعة حيّة: ${dur(b - i.a)}` }, h('span.lbl', null, `ماتت في هذه المدة ${dur(b - i.a)}`));
      }
      return h(`button.it.point.p-${(i.type_ || i.typeName || i.type || '').replace(/[^a-z_]/g, '')}${on}`, { type: 'button', tabindex: '-1', 'data-k': i.id, 'data-sel': i.id, 'aria-pressed': String(sel === i.id), css: at(i.a), title: `${EVENT[i.typeName] || i.typeName}${i.taskId ? ` ${i.taskId}` : ''} ${clock(i.a)}` });
    };
    const items = d.items.map(i => (i.type === 'point' ? { ...i, typeName: i.typeName || i.type_ } : i));
    return h(
      'div.strip',
      { 'data-k': 'strip', tabindex: '0', role: 'group', 'aria-label': 'شريط الخطة: حارة لكل دور، والزمن من اليمين إلى اليسار' },
      h(
        'div.strip-in',
        { css: { width: `${LABEL_W + L.width + 24}px` } },
        L.segs.filter(s => s.kind === 'pleat').map(s => h('div.pleat', { 'data-k': 'pl' + s.a, css: { 'inset-inline-start': `${LABEL_W + s.x}px`, width: `${s.w}px` }, title: `${dur(s.b - s.a)} بلا تشغيل، مطويّة (${clock(s.a)} إلى ${clock(s.b)})` }, h('span', null, dur(s.b - s.a)))),
        h('div.axis', { 'data-k': 'axis' }, h('span.lane-name', null, 'الوقت'), ticks),
        p.open ? h('div.nowline', { 'data-k': 'now', css: { 'inset-inline-start': `${LABEL_W + L.width}px` } }, h('span', null, 'الآن')) : null,
        lanes.map(([k, name]) => h(`div.lane.l-${k}`, { 'data-k': 'lane-' + k }, h('span.lane-name', null, name), items.filter(i => i.lane === k).map(draw)))
      )
    );
  }
  /** What is selected on the strip, opened in place under it. */
  function detail(d, r) {
    const i = d.items.find(x => x.id === r.q.sel);
    if (!i) return h('p.detail.dim', { 'data-k': 'detail' }, 'اختر جزءًا من الشريط لتفتحه هنا. الأسهم تنقل بين الأجزاء.');
    const p = d.plan,
      end = i.b ?? (i.running || i.b === null ? null : i.b),
      rows = [];
    const row = (k, v) => rows.push(h('dt', null, k), h('dd', null, v));
    if (i.type === 'run') {
      row('الدور', [ROLE[i.role] || i.role, i.model ? [' ', ltr('span', i.model)] : null, i.session ? [' ', ltr('span.dim', `…${i.session}`)] : null]);
      row('أُرسل', time(i.a));
      row(
        'انتهى',
        i.running
          ? `ما زال يعمل ${since(i.a)}`
          : end === null
            ? 'لا نهاية مسجّلة لهذا التشغيل'
            : [time(end), ` (${dur(end - i.a)})`, i.endBy === 'gate' ? '، وهي اللحظة التي رأى فيها المحرك أن الكتابة سكنت' : i.endBy === 'result' ? '، وهي اللحظة التي سجّل فيها المحرك النتيجة (هذا الإصدار لم يسجّل غيرها)' : '']
      );
      if (i.unwatched) row('تنبيه', h('span.alarm', null, `المتابعة التلقائية وُجدت ميتة ${when(i.unwatched.to)}، وآخر مرة عُرف أنها حيّة ${when(i.unwatched.from)}. قد يكون هذا التشغيل انتهى قبل ${clock(end)} بكثير ولم يوقظ أحدٌ المدير: الوقت بين نهايته الحقيقية وهذه اللحظة غير مسجّل.`));
      row('النتيجة', i.notSent ? 'لم يُرسل' : i.verdict ? VERDICT[i.verdict] || i.verdict : i.running ? 'لم تصل بعد' : OUTCOME[i.outcome] || (i.outcome ? ltr('span', i.outcome) : NOT));
      if (i.resolved) row('حسمه المالك', i.resolved === 'finished' ? 'انتهى' : i.resolved === 'stopped' ? 'توقف' : 'لم يصل');
      if ('access' in i) row('صلاحية الجلسة', i.access ? ACCESS[i.access] || i.access : 'غير معروفة');
      row('المهمة', h('a', { href: href(d.slug, p.key, i.taskId) }, ['افتح ', ltr('span', i.taskId || '')]));
    } else if (i.type === 'check') {
      row('الفحوص الآلية', i.passed === null ? NOT : i.passed ? 'نجحت كلها' : 'فشل واحد منها على الأقل');
      row('من', [time(i.a), ' إلى ', time(i.b), ` (${dur(i.b - i.a)})`]);
      row('المهمة', h('a', { href: href(d.slug, p.key, i.taskId) }, ['افتح ', ltr('span', i.taskId || '')]));
    } else if (i.type === 'wait') {
      row('ماذا كان يُنتظر', CAT['owner:' + i.why]);
      row('من', [time(i.a), i.b === null ? ' وما زال' : [' إلى ', time(i.b)], ` (${dur((i.b ?? now()) - i.a)})`]);
      if (i.taskId) row('المهمة', h('a', { href: href(d.slug, p.key, i.taskId) }, ['افتح ', ltr('span', i.taskId)]));
    } else if (i.type === 'blind') {
      row('المتابعة التلقائية', i.foundAt ? `وُجدت ميتة ${when(i.foundAt)} دون توقف نظيف` : 'ميتة الآن دون توقف نظيف');
      row('بدأت', i.startedAt ? time(i.startedAt) : NOT);
      row('آخر مرة عُرف أنها حيّة', [time(i.a), ' (آخر إرسال قبل أن توجد ميتة: كل إرسال يتأكد منها)']);
      row('لحظة موتها', 'غير مسجّلة: في وقت ما من هذه المدة');
      row('الأثر', 'ما انتهى في هذه المدة لم يوقظ أحدًا، وإشعارات المالك لم تُرسل.');
    } else {
      row('الحدث', EVENT[i.typeName] || ltr('span', i.typeName || ''));
      row('الوقت', time(i.a));
      for (const k of ['taskId', 'kind', 'via', 'stage', 'added', 'was', 'resolution', 'branch', 'commit', 'cause', 'outcome']) if (i[k] !== undefined && i[k] !== null) row(ltr('span', k), ltr('span', Array.isArray(i[k]) ? i[k].join(', ') : String(i[k])));
      for (const k of ['ownerSaid', 'said', 'reason', 'evidence', 'why', 'error', 'note']) if (i[k]) row(k === 'ownerSaid' || k === 'said' ? 'قال المالك' : ltr('span', k), said('span', i[k]));
      if (i.change) row('التغيير', i.change.map(c => said('div', c)));
      if (i.url) row('الرابط', h('a', { href: i.url, rel: 'noreferrer noopener', target: '_blank' }, ltr('span', i.url)));
    }
    return h('div.detail', { 'data-k': 'detail', role: 'region', 'aria-label': 'تفاصيل الجزء المختار', 'aria-live': 'polite' }, h('dl.facts', null, rows), h('button.close', { type: 'button', 'data-set': 'sel', 'data-v': '' }, 'أغلق'));
  }
  function plan(d, r) {
    if (!d.plan) return project(d, r);
    const p = d.plan,
      q = (r.q.q || '').trim().toLowerCase(),
      f = r.q.f || 'all',
      tasks = d.tasks.filter(t => (f === 'all' || (f === 'open' ? !['verified_done', 'accepted', 'abandoned'].includes(t.state) : f === 'stopped' ? !!t.wait : t.state === f)) && (!q || `${t.id} ${t.goal || ''}`.toLowerCase().includes(q))),
      events = d.items.filter(i => i.type === 'point'),
      eq = (r.q.e || '').trim().toLowerCase(),
      shownEvents = events.filter(e => !eq || `${e.typeName || e.type_ || ''} ${EVENT[e.typeName || e.type_] || ''} ${e.taskId || ''} ${e.ownerSaid || ''} ${e.reason || ''}`.toLowerCase().includes(eq));
    return [
      h('h1.long', { 'data-k': 'h' }, said('span', p.title || p.key)),
      d.live ? h('ul.now', { 'data-k': 'now' }, nowLines(d.live)) : null,
      h(
        'p.meta',
        { 'data-k': 'meta' },
        PLAN_STATE[p.state],
        p.stageId ? ['، المرحلة ', ltr('span', p.stageId)] : null,
        `، ${p.done} مثبتة`,
        p.accepted ? ` و${p.accepted} مقبولة بملاحظة` : '',
        ` من ${p.total}`,
        `، ${p.runs}${p.maxRuns ? ` من ${p.maxRuns}` : ''} تشغيلًا`,
        p.delivery && p.delivery.pr ? ['، ', h('a', { href: p.delivery.pr, rel: 'noreferrer noopener', target: '_blank' }, 'طلب الدمج')] : null
      ),
      p.closes ? h('p.meta', { 'data-k': 'closes' }, 'نصيبها من شرط المرحلة: ', said('span', p.closes)) : null,
      h('section.time', { 'data-k': 'time' }, bar(p.split, { jump: true }), p.split ? legend(p.split) : null),
      h(
        'section',
        { 'data-k': 'tl' },
        h('h2', null, 'الشريط'),
        h('p.dim', null, 'الزمن من اليمين إلى اليسار. الشريط ليس بمقياس واحد: فترات العمل مكبّرة، والصمت الطويل مطويّ ومكتوب عليه طوله الحقيقي. الشريط الملوّن فوقه بالمقياس الحقيقي، والنقر عليه ينقلك إلى موضعه هنا.'),
        strip(d, r),
        detail(d, r)
      ),
      h(
        'section',
        { 'data-k': 'approvals' },
        h('h2', null, 'ما قاله المالك'),
        h(
          'ul.rows',
          null,
          h('li', { 'data-k': 'a0' }, p.approved ? [time(p.approved.at), p.approved.via === 'mandate' ? ' أُجيزت بالتفويض' : ' وافق على الخطة: ', p.approved.said ? said('span.quote', p.approved.said) : p.approved.via === 'mandate' ? '' : h('span.dim', null, 'كلماته غير مسجّلة')] : 'لم تُعتمد بعد'),
          p.amendments.map(a => h('li', { 'data-k': a.hash }, a.approved ? [time(a.approved.at), ' وافق على إضافة ', ltr('span', a.added.join(', ')), ': ', a.approved.said ? said('span.quote', a.approved.said) : h('span.dim', null, 'كلماته غير مسجّلة'), a.prepared ? h('span.dim', null, ` (عُرضت ${when(a.prepared)}، انتظرت ${dur(T(a.approved.at) - T(a.prepared))})`) : null] : ['إضافة ', ltr('span', a.added.join(', ')), ' لم تُعتمد'])),
          p.abandoned ? h('li', { 'data-k': 'ab' }, time(p.abandoned.at), ' أُلغيت الخطة: ', said('span.quote', p.abandoned.reason || NOT)) : null
        )
      ),
      h(
        'section',
        { 'data-k': 'tasks' },
        h('h2', null, 'المهام'),
        h(
          'div.tools',
          null,
          h('label', null, h('span.vh', null, 'بحث في المهام'), h('input', { type: 'search', 'data-q': 'q', value: r.q.q || '', placeholder: 'بحث في المهام', autocomplete: 'off' })),
          h(
            'div.chips',
            { role: 'group', 'aria-label': 'تصفية المهام' },
            [
              ['all', 'الكل'],
              ['open', 'لم تُحسم'],
              ['stopped', 'متوقفة'],
              ['accepted', 'مقبولة بملاحظة']
            ].map(([k, t]) => h('button.chip', { type: 'button', 'data-set': 'f', 'data-v': k === 'all' ? '' : k, 'aria-pressed': String(f === k) }, t))
          )
        ),
        tasks.length
          ? h(
              'ul.tasks',
              null,
              tasks.map(t => h(`li.task.s-${t.state}`, { 'data-k': t.id }, h('a.id', { href: href(d.slug, p.key, t.id) }, ltr('span', t.id)), h('span.state', null, t.wait ? tx(t.wait.title).replace(/^[^:]+:\s*/, '') : STATE[t.state] || t.state), said('span.goal', t.goal || ''), h('span.dim.nums', null, t.runs ? `${count(t.runs, 'تشغيل واحد', 'تشغيلان', 'تشغيلات', 'تشغيلًا')}، ${dur(t.worked)} من الإرسال إلى رؤية النهاية${t.unwatched ? ' (منها تشغيل بلا متابعة حيّة)' : ''}` : 'لم تُرسل', t.repairs ? `، ${count(t.repairs, 'إصلاح واحد', 'إصلاحان', 'إصلاحات', 'إصلاحًا')}` : '')))
            )
          : h('p.dim', null, 'لا مهمة تطابق البحث أو التصفية.')
      ),
      h(
        'section',
        { 'data-k': 'events' },
        h(
          'details',
          { 'data-k': 'ev', open: !!eq },
          h('summary', null, `سجل الأحداث (${events.length})`),
          h('label', null, h('span.vh', null, 'بحث في الأحداث'), h('input', { type: 'search', 'data-q': 'e', value: r.q.e || '', placeholder: 'بحث في الأحداث', autocomplete: 'off' })),
          h('ol.events', null, shownEvents.map(e => eventLine(e, T(e.a))))
        )
      )
    ];
  }
  const eventLine = (e, t) =>
    h(
      'li',
      { 'data-k': e.id || `${e.time}${e.type}` },
      time(t ?? e.time),
      ' ',
      h('span.ev', null, EVENT[e.typeName || e.type] || ltr('span', e.typeName || e.type || '')),
      e.taskId ? [' ', ltr('span', e.taskId)] : null,
      e.kind ? h('span.dim', null, ` ${e.kind === 'review' ? 'للمراجعة' : e.kind === 'execute' ? 'للتنفيذ' : e.kind}`) : null,
      e.ownerSaid || e.said ? [' ', said('span.quote', e.ownerSaid || e.said)] : null,
      e.reason ? [' ', said('span.dim', e.reason)] : null,
      e.error ? [' ', said('span.dim', e.error)] : null,
      e.why ? [' ', said('span.dim', e.why)] : null,
      e.commit ? [' ', ltr('span.dim', e.commit)] : null
    );

  // ---- task -----------------------------------------------------------------------------------------------------------------------------
  const bounded = (x, cls) => (x ? [said(cls || 'pre.text', x.text), x.left ? h('p.dim.left', null, `حُذف من العرض ${x.left.toLocaleString('en-US')} حرفًا بعد هذا.`) : null] : null);
  function finding(f, i) {
    return h(`li.finding.${f.severity === 'blocking' ? 'blocking' : 'minor'}`, { 'data-k': 'f' + i }, h('p', null, h('span.tag', null, f.severity === 'blocking' ? 'مانعة' : 'غير مانعة'), 'risk' in f ? h(`span.tag.risk-${f.risk}`, null, RISK[f.risk]) : null, ' ', said('span', f.claim || '')), f.evidence ? h('p', null, h('span.lead', null, 'الدليل'), ' ', said('span', f.evidence)) : null, f.challenge ? h('p', null, h('span.lead', null, 'كيف تُنقض'), ' ', said('span', f.challenge)) : null);
  }
  function run(x, t) {
    const end = x.b,
      res = x.result;
    return h(
      `div.run-box.k-${x.kind}`,
      { 'data-k': x.attemptId },
      h('h4', null, x.kind === 'review' ? 'المراجعة' : x.kind === 'execute' ? 'التنفيذ' : ltr('span', x.kind || ''), ' ', h('span.dim', null, ROLE[x.role] || '', x.model ? [' ', ltr('span', x.model)] : null, x.session ? [' ', ltr('span', `…${x.session}`)] : null)),
      h(
        'p.meta',
        null,
        'أُرسل ',
        time(x.a),
        x.running ? `، وما زال يعمل ${since(x.a)}` : end === null ? '، ولا نهاية مسجّلة' : ['، ورآه المحرك منتهيًا ', time(end), ` (${dur(end - x.a)})`],
        x.endBy === 'result' ? '. هذا الإصدار سجّل لحظة النتيجة فقط.' : '',
        'access' in x ? `. صلاحية الجلسة: ${x.access ? ACCESS[x.access] || x.access : 'غير معروفة'}` : ''
      ),
      x.unwatched ? h('p.alarm', null, `المتابعة التلقائية وُجدت ميتة ${when(x.unwatched.to)} (آخر مرة عُرف أنها حيّة ${when(x.unwatched.from)}): قد يكون هذا التشغيل انتهى قبل اللحظة المسجّلة ولم يُوقَظ أحد.`) : null,
      x.how ? h('p.meta', null, 'الوكلاء الفرعيون: ', said('span', x.how)) : null,
      x.direction ? h('details', { 'data-k': 'dir' }, h('summary', null, 'توجيه المدير'), bounded(x.direction, 'div.prose')) : null,
      x.prompt ? h('details', { 'data-k': 'prompt' }, h('summary', null, `نص الطلب كما أُرسل (أول ${Math.min(x.prompt.text.length, 6000).toLocaleString('en-US')} حرف)`), bounded(x.prompt)) : null,
      x.resolution ? h('p', null, h('span.lead', null, 'حسمه المالك'), ` ${x.resolution.as === 'finished' ? 'انتهى' : x.resolution.as === 'stopped' ? 'توقف' : 'لم يصل'}: `, said('span', x.resolution.reason || '')) : null,
      res
        ? [
            h('p', null, h('span.lead', null, x.kind === 'review' ? 'حكم المراجع' : 'تقرير المنفّذ'), ' ', x.kind === 'review' ? (res.status === 'pass' ? h('span.tag.pass', null, 'نجحت') : res.status === 'fail' ? h('span.tag.fail', null, 'لم تنجح') : ltr('span.tag', res.status || '?')) : ltr('span.tag', res.status || '?')),
            res.summary ? bounded(res.summary, 'div.prose') : null,
            res.criteria ? h('ul.criteria', null, res.criteria.map((c, i) => h(`li.${c.met ? 'met' : 'unmet'}`, { 'data-k': 'c' + i }, h('span.tag', null, c.met ? 'تحقق' : 'لم يتحقق'), ' ', said('span', c.text)))) : null,
            res.findings && res.findings.length ? h('ul.findings', null, [...res.findings].sort((a, b) => (a.severity === 'blocking' ? 0 : 1) - (b.severity === 'blocking' ? 0 : 1)).map(finding)) : null,
            res.files ? h('details', { 'data-k': 'files' }, h('summary', null, `ملفات ذكرها التقرير (${res.files.names.length + res.files.more})`), h('ul.files', null, res.files.names.map(f => ltr('li', f))), res.files.more ? h('p.dim', null, `و${res.files.more} غيرها`) : null) : null
          ]
        : x.running
          ? null
          : h('p.dim', null, x.told.some(e => VERDICT[e.type]) ? `النتيجة: ${VERDICT[x.told.find(e => VERDICT[e.type]).type]}. ` : '', 'نص النتيجة غير مسجّل: هذا الإصدار يحفظ نتيجة آخر جولة فقط.'),
      x.checks
        ? h(
            'div.checks',
            null,
            h('p', null, h('span.lead', null, 'الفحوص الآلية'), ' ', x.checks.passed ? h('span.tag.pass', null, 'نجحت كلها') : h('span.tag.fail', null, 'فشل واحد منها على الأقل')),
            h(
              'ul',
              null,
              x.checks.results.map((c, i) =>
                h(
                  `li.${c.exitCode === 0 && !c.timedOut ? 'met' : 'unmet'}`,
                  { 'data-k': 'k' + i },
                  h(
                    'details',
                    { 'data-k': 'kd' + i, open: !(c.exitCode === 0 && !c.timedOut) },
                    h('summary', null, h('span.tag', null, c.timedOut ? 'انتهت مهلته' : c.spawnError ? 'لم يبدأ' : c.exitCode === 0 ? 'نجح' : `فشل (${c.exitCode})`), ' ', said('span', c.id || ''), c.ms !== null ? h('span.dim', null, ` ${dur(c.ms)}`) : null),
                    c.spawnError ? said('p.dim', c.spawnError) : null,
                    c.out ? [c.out.left ? h('p.dim.left', null, `آخر المخرجات؛ حُذف ما قبلها (${c.out.left.toLocaleString('en-US')} حرفًا).`) : null, ltr('pre.text', c.out.text)] : null,
                    c.err ? [h('p.dim.left', null, c.err.left ? `مخرجات الخطأ، آخرها؛ حُذف ما قبلها (${c.err.left.toLocaleString('en-US')} حرفًا).` : 'مخرجات الخطأ'), ltr('pre.text', c.err.text)] : null,
                    !c.out && !c.err && !c.spawnError ? h('p.dim', null, 'بلا مخرجات.') : null
                  )
                )
              )
            )
          )
        : x.kind === 'execute' && !x.running
          ? h('p.dim', null, 'لا فحوص مسجّلة لهذا التشغيل.')
          : null
    );
  }
  function task(d, r) {
    const eq = (r.q.e || '').trim().toLowerCase(),
      ev = d.events.filter(e => !eq || `${e.type} ${EVENT[e.type] || ''} ${e.reason || ''} ${e.ownerSaid || ''}`.toLowerCase().includes(eq)),
      last = d.rounds.flatMap(x => x.runs).filter(x => x.kind === 'review' && x.result && x.result.criteria).pop(),
      met = last ? Object.fromEntries(last.result.criteria.map(c => [c.text, c.met])) : {};
    return [
      h('h1', { 'data-k': 'h' }, ltr('span', d.id), ' ', h('span.state-h', null, STATE[d.state] || d.state)),
      d.wait ? h('section.lead-block', { 'data-k': 'wait' }, h('ul.waits', null, waitItem(d.wait, null, d.slug))) : null,
      d.acceptance ? h('p.note', { 'data-k': 'acc' }, 'قبلها المالك ', time(d.acceptance.at), d.acceptance.via === 'mandate' ? ' (بالتفويض)' : '', ' وملاحظة المراجع قائمة: ', said('span.quote', d.acceptance.reason || NOT)) : null,
      d.verification ? h('p.meta', { 'data-k': 'ver' }, 'كيف ثُبّتت: ', { 'checks+review': 'فحوص آلية ومراجعة مستقلة', 'review-only': 'مراجعة فقط، بلا فحص آلي', 'checks-only': 'فحوص آلية فقط، بلا مراجعة', 'owner-accepted': 'قبول المالك' }[d.verification.kind] || ltr('span', d.verification.kind || ''), d.verification.unchecked.length ? `، و${count(d.verification.unchecked.length, 'معيار واحد', 'معياران', 'معايير', 'معيارًا')} بلا فحص آلي` : '', d.commit ? ['، وثُبّتت في Git ', ltr('span', d.commit.id)] : null) : null,
      d.detail.length && !d.wait ? h('ul.files', { 'data-k': 'detail' }, d.detail.map(x => said('li', x))) : null,
      h(
        'section',
        { 'data-k': 'asked' },
        h('h2', null, 'المطلوب'),
        bounded(d.goal, 'div.prose'),
        h('h3', null, 'المعايير'),
        h('ul.criteria', null, d.criteria.map((c, i) => h(`li${c in met ? (met[c] ? '.met' : '.unmet') : ''}`, { 'data-k': 'c' + i }, c in met ? h('span.tag', null, met[c] ? 'تحقق' : 'لم يتحقق') : null, ' ', said('span', c)))),
        d.checks.length ? [h('h3', null, 'الفحوص الآلية'), h('ul.files', null, d.checks.map((c, i) => h('li', { 'data-k': 'k' + i }, c.id && !d.criteria.includes(c.id) ? said('div.plain', c.id) : null, ltr('code', c.argv))))] : h('p.dim', null, 'لا فحص آلي لهذه المهمة.'),
        d.files.length ? h('details', { 'data-k': 'files' }, h('summary', null, `الملفات المتوقعة (${d.files.length})`), h('ul.files', null, d.files.map(f => ltr('li', f)))) : null,
        d.dependsOn.length ? h('p.meta', null, 'تعتمد على: ', d.dependsOn.map(x => [h('a', { href: href(d.slug, d.planKey, x) }, ltr('span', x)), ' '])) : null,
        d.guidance ? h('details', { 'data-k': 'guide' }, h('summary', null, 'إرشاد الخطة'), bounded(d.guidance, 'div.prose')) : null
      ),
      h(
        'section',
        { 'data-k': 'changed' },
        h('h2', null, 'ما تغيّر'),
        d.changedAll
          ? [
              h('p.meta', null, `منذ أول إرسال: ${d.changedAll.names.length + d.changedAll.more} ملفًا`),
              d.changedAll.outsidePlan.length ? [h('h3', null, 'خارج ما توقعته الخطة'), h('ul.files.flag', null, d.changedAll.outsidePlan.map(f => ltr('li', f)))] : null,
              d.changedAll.unreported.length ? [h('h3', null, 'لم يذكره أي تقرير'), h('ul.files.flag', null, d.changedAll.unreported.map(f => ltr('li', f)))] : null,
              h('details', { 'data-k': 'all' }, h('summary', null, 'كل الملفات'), h('ul.files', null, d.changedAll.names.map(f => ltr('li', f))), d.changedAll.more ? h('p.dim', null, `و${d.changedAll.more} غيرها`) : null)
            ]
          : d.changed
            ? [h('p.meta', null, `في آخر تنفيذ: ${d.changed.names.length + d.changed.more} ملفًا. ما تغيّر منذ أول إرسال غير مسجّل في هذا الإصدار.`), h('details', { 'data-k': 'last' }, h('summary', null, 'الملفات'), h('ul.files', null, d.changed.names.map(f => ltr('li', f))), d.changed.more ? h('p.dim', null, `و${d.changed.more} غيرها`) : null)]
            : h('p.dim', null, 'لا ملفات مسجّلة بعد.'),
        d.reportCheck && (d.reportCheck.unreported.length || d.reportCheck.notChanged.length)
          ? [d.reportCheck.unreported.length ? [h('h3', null, 'تغيّر ولم يذكره التقرير'), h('ul.files.flag', null, d.reportCheck.unreported.map(f => ltr('li', f)))] : null, d.reportCheck.notChanged.length ? [h('h3', null, 'ذكره التقرير ولم يتغيّر'), h('ul.files.flag', null, d.reportCheck.notChanged.map(f => ltr('li', f)))] : null]
          : null
      ),
      h(
        'section',
        { 'data-k': 'rounds' },
        h('h2', null, `الجولات (${d.rounds.length})`, d.maxRepairs !== null ? h('span.dim', null, `، ${d.repairs} من ${d.maxRepairs} إصلاحًا مسموحًا`) : null),
        d.rounds.length ? d.rounds.map(x => h('div.round', { 'data-k': 'r' + x.n }, h('h3', null, x.n === 1 ? 'الجولة الأولى' : `الجولة ${x.n} (إصلاح)`), x.runs.map(y => run(y, d)))) : h('p.dim', null, 'لم تُرسل هذه المهمة بعد.')
      ),
      d.advisories.length ? h('section', { 'data-k': 'adv' }, h('details', { 'data-k': 'advd' }, h('summary', null, `ملاحظات غير مانعة محفوظة (${d.advisories.length})`), h('ul.findings', null, d.advisories.map((f, i) => finding({ ...f, severity: 'non_blocking' }, i))))) : null,
      h('section', { 'data-k': 'events' }, h('h2', null, 'الأحداث'), d.events.length ? [h('label', null, h('span.vh', null, 'بحث في الأحداث'), h('input', { type: 'search', 'data-q': 'e', value: r.q.e || '', placeholder: 'بحث في الأحداث', autocomplete: 'off' })), h('ol.events', null, ev.map(e => eventLine(e)))] : h('p.dim', null, 'لا أحداث مسجّلة لهذه المهمة.'))
    ];
  }

  // ---- the frame ------------------------------------------------------------------------------------------------------------------------
  function header() {
    const r = st.route || parse(),
      d = st.data,
      crumbs = [h('a', { href: '#/' }, 'كل المشاريع')];
    if (r.slug) crumbs.push(h('a', { href: href(r.slug) }, said('span', (d && d.name) || (d && d.slug === r.slug && d.folder) || r.slug)));
    if (r.plan) crumbs.push(h('a', { href: href(r.slug, r.plan) }, said('span', (d && d.plan && d.plan.title) || (d && d.planTitle) || 'الخطة')));
    if (r.task) crumbs.push(h('a', { href: href(r.slug, r.plan, r.task), 'aria-current': 'page' }, ltr('span', r.task)));
    const theme = document.documentElement.dataset.theme || 'auto';
    return [
      h('nav.crumbs', { 'aria-label': 'أين أنت' }, h('ol', null, crumbs.map((c, i) => h('li', { 'data-k': 'c' + i }, c)))),
      h(
        'div.status',
        null,
        SNAP ? h('span.snap', null, `لقطة أُخذت ${day(SNAP.home.now)} ${clock(SNAP.home.now)}، لا تتحدّث`) : h(`span.live${st.live ? '' : '.off'}`, { role: 'status' }, st.live ? 'مباشر' : 'انقطع الاتصال بالخادم؛ ما تراه آخر ما وصل'),
        h('button.theme', { type: 'button', 'data-theme-next': '1', 'aria-label': `المظهر: ${{ auto: 'كما في النظام', light: 'فاتح', dark: 'داكن' }[theme]}. انقر للتبديل` }, { auto: 'المظهر: النظام', light: 'المظهر: فاتح', dark: 'المظهر: داكن' }[theme])
      )
    ];
  }
  function banners() {
    const d = st.data,
      hd = SNAP ? SNAP.home : d && d.upgrading !== undefined ? d : null,
      out = [];
    if (hd && hd.upgrading) out.push(h('p.banner', { 'data-k': 'up' }, 'المحرك يُحدَّث الآن على هذا الجهاز إلى ', ltr('span', hd.upgrading.target), '. ما تراه مقروء من السجل كما هو.'));
    if (hd && hd.replaced) out.push(h('p.banner', { 'data-k': 'rep' }, 'حُدِّث المحرك إلى ', ltr('span', hd.replaced), ' وهذه الصفحة من الإصدار ', ltr('span', hd.version || '?'), '. أوقف ./director view وشغّله من جديد.'));
    if (st.error) out.push(h('p.banner.err', { 'data-k': 'err', role: 'alert' }, st.error, st.data ? ' ما تراه آخر ما قُرئ.' : ''));
    return out;
  }
  function draw() {
    const r = st.route || parse(),
      d = st.data;
    let body;
    if (!d) body = [st.error ? null : h('p.dim', { 'data-k': 'wait' }, 'يُقرأ السجل…')];
    else if (r.task) body = d.rounds ? task(d, r) : [];
    else if (r.plan) body = plan(d, r);
    else if (r.slug) body = d.plans || d.state ? project(d, r) : [];
    else body = d.projects ? home(d) : [];
    const next = h('main', { id: 'main', tabindex: '-1' }, banners(), body);
    morph(main, next);
    morph(top, h('header.top', { id: 'top' }, header()));
    document.title = (r.task ? `${r.task} | ` : '') + ((d && (d.name || (d.plan && d.plan.title) || d.planTitle)) || 'كل المشاريع') + ' | مدير المشروع';
    const s = main.querySelector('.strip');
    if (s && s.dataset.placed !== st.loadedFor) {
      s.dataset.placed = st.loadedFor;
      const on = s.querySelector('.it.on');
      if (on) on.scrollIntoView({ block: 'nearest', inline: 'center' });
      else if (d && d.plan && d.plan.open) s.scrollLeft = -s.scrollWidth;
    }
  }

  // ---- what the owner does on the page: follow a link, open a part, filter, change the look. Nothing is sent anywhere. -------------------
  let typing = null;
  document.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.q;
    if (!k) return;
    clearTimeout(typing);
    typing = setTimeout(() => setQ(k, e.target.value), 120);
  });
  document.addEventListener('click', e => {
    const t = e.target.closest('[data-sel],[data-set],[data-theme-next],[data-jump]');
    if (!t) return;
    if (t.dataset.sel) return setQ('sel', parse().q.sel === t.dataset.sel ? '' : t.dataset.sel);
    if (t.dataset.set) return setQ(t.dataset.set, t.dataset.v);
    if (t.dataset.themeNext) {
      const cur = document.documentElement.dataset.theme || 'auto',
        nx = { auto: 'light', light: 'dark', dark: 'auto' }[cur];
      if (nx === 'auto') delete document.documentElement.dataset.theme;
      else document.documentElement.dataset.theme = nx;
      try {
        localStorage.setItem('director-view-theme', nx);
      } catch {}
      return draw();
    }
    if (t.dataset.jump) {
      // The true-scale bar: a click goes to that moment on the strip.
      const box = t.getBoundingClientRect(),
        part = (box.right - e.clientX) / box.width,
        at = Number(t.dataset.from) + part * Number(t.dataset.total),
        s = main.querySelector('.strip'),
        d = st.data;
      if (!s || !d || !d.plan) return;
      const x = layout(d.plan, d.items).xOf(at);
      s.scrollTo({ left: -Math.max(0, x - s.clientWidth / 2 + LABEL_W), behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
    }
  });
  // The strip by keyboard: the arrows move between its parts in time order (right is earlier, as the page reads).
  document.addEventListener('keydown', e => {
    const s = e.target.closest && e.target.closest('.strip');
    if (!s) return;
    if (e.key === 'Escape') return setQ('sel', '');
    if (!['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End'].includes(e.key)) return;
    const all = [...s.querySelectorAll('.it:not(.point)')],
      pos = el => [el.getBoundingClientRect().right, el.getBoundingClientRect().top],
      cur = e.target.closest('.it');
    if (!all.length) return;
    e.preventDefault();
    let next;
    if (!cur || e.key === 'Home') next = all.sort((a, b) => pos(b)[0] - pos(a)[0])[0];
    else if (e.key === 'End') next = all.sort((a, b) => pos(a)[0] - pos(b)[0])[0];
    else if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      const sign = e.key === 'ArrowLeft' ? 1 : -1,
        sameLane = all.filter(x => x.parentElement === cur.parentElement && sign * (pos(cur)[0] - pos(x)[0]) > 0.5);
      next = sameLane.sort((a, b) => sign * (pos(b)[0] - pos(a)[0]))[0];
    } else {
      const sign = e.key === 'ArrowDown' ? 1 : -1,
        other = all.filter(x => sign * (pos(x)[1] - pos(cur)[1]) > 4),
        row = other.sort((a, b) => sign * (pos(a)[1] - pos(b)[1]))[0];
      next = row && other.filter(x => Math.abs(pos(x)[1] - pos(row)[1]) < 4).sort((a, b) => Math.abs(pos(a)[0] - pos(cur)[0]) - Math.abs(pos(b)[0] - pos(cur)[0]))[0];
    }
    if (next) {
      next.focus({ preventScroll: true });
      next.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  });
  window.addEventListener('hashchange', () => {
    const before = st.loadedFor;
    load(false).then(() => {
      if (st.loadedFor !== before) {
        window.scrollTo(0, 0);
        main.focus({ preventScroll: true });
      }
    });
  });
  try {
    const t = localStorage.getItem('director-view-theme');
    if (t === 'light' || t === 'dark') document.documentElement.dataset.theme = t;
  } catch {}
  if (!SNAP) {
    // The server says when a record changed; the page then reads again what it shows and redraws in place.
    const es = new EventSource('/api/events');
    es.onmessage = () => {
      st.live = true;
      load(true);
    };
    es.onerror = () => {
      st.live = false;
      draw();
    };
    setInterval(draw, 30000);
  }
  load(false);
})();
