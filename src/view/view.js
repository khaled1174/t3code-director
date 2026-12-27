// Project Director, the interface (v0.17.0). Plain JavaScript, no framework, no build. It only reads: the page asks the local server
// (or, in a snapshot, the data block inside the file) and draws. Every text that came from a record goes in as a text node, with its own
// direction. Every word of ours is in the two tables below, Arabic and English, key for key.
'use strict';
(() => {
  /*I18N*/
  const WORDS = {
    ar: {
      brand: 'مدير المشاريع',
      live: 'مباشر',
      offline: 'انقطع الاتصال بالخادم؛ ما تراه آخر ما وصل',
      snapshot: 'لقطة أُخذت {0}، لا تتحدّث',
      theme: 'بدّل المظهر',
      menu: 'المشاريع',
      skip: 'إلى المحتوى',
      projects: 'المشاريع',
      all: 'كل المشاريع',
      reading: 'يُقرأ السجل…',
      notFound: 'غير موجود',
      notFoundSub: 'لا شيء في السجل بهذا العنوان. قد يكون تغيّر، أو أن العنوان قديم.',
      goHome: 'إلى كل المشاريع',
      upgrading: 'المحرك يُحدَّث الآن على هذا الجهاز إلى {0}. ما تراه مقروء من السجل كما هو.',
      replaced: 'حُدِّث المحرك إلى {0} وهذه الصفحة من الإصدار {1}. أوقف ./director view وشغّله من جديد.',
      locked: 'السجل مقفل الآن؛ تُعاد القراءة مع أول تغيير.',
      readFailed: 'تعذّرت القراءة ({0}).',
      lastRead: 'ما تراه آخر ما قُرئ.',
      needs: 'ينتظرك',
      nothing: 'لا شيء ينتظرك الآن',
      stops: 'متوقف، والخطوة للمدير',
      doYou: 'تفعله أنت',
      sayTo: 'قل للمدير في المحادثة',
      copy: 'انسخ',
      copied: 'نُسخ',
      exit: 'المخرج في المحرك',
      ago: 'منذ {0}',
      notRecorded: 'غير مسجّل',
      waiting: 'ينتظرك',
      runningNow: 'يعمل الآن',
      tasksDone: 'مهام أُنجزت في الخطط المفتوحة',
      relayAlive: 'متابعة تلقائية حيّة',
      of: 'من',
      stageOf: 'المرحلة {0} من {1}',
      noMain: 'بلا خطة رئيسية',
      allClosed: 'كل المراحل مقفلة ({0})',
      executor: 'المنفّذ',
      reviewer: 'المراجع',
      onTask: '{0} على',
      checksRunning: 'فحوص آلية تعمل',
      idleNow: 'لا شيء يعمل',
      idleSub: 'الخطوة للمدير، ولا شيء ينتظرك في السجل',
      idleNoWake: 'ولا أحد يوقظ المدير: المتابعة التلقائية لا تعمل',
      between: 'بين خطوتين',
      ended: 'اكتملت آخر خطة',
      abandoned: 'أُلغيت آخر خطة',
      noNext: 'ولا خطة بعدها',
      quietNow: 'لا تشغيل جارٍ الآن',
      relayDead: 'المتابعة التلقائية ماتت: إن انتهى التشغيل فلن يوقظ أحدٌ المدير',
      relayDeadIdle: 'المتابعة التلقائية ماتت دون توقف نظيف',
      relayOff: 'لا متابعة تلقائية تعمل؛ تبدأ مع أمر المدير التالي',
      relayOffRun: 'لا متابعة تلقائية تعمل: إن انتهى التشغيل فلن يوقظ أحدٌ المدير',
      relayOk: 'المتابعة التلقائية حيّة',
      relayOkSession: 'المتابعة التلقائية حيّة من جلسة المدير، وتنتهي معها',
      tasksWord: 'مهام',
      lastAct: 'آخر نشاط',
      openPlan: 'افتح الخطة',
      openProject: 'افتح المشروع',
      noPlan: 'لا خطة في السجل بعد',
      b_run: 'يعمل',
      b_wait: 'ينتظرك',
      b_blind: 'يعمل بلا متابعة',
      b_idle: 'واقف',
      b_done: 'مكتمل',
      b_quiet: 'هادئ',
      b_abandoned: 'ملغاة',
      b_stop: 'متوقف',
      b_broken: 'لم يُقرأ',
      a_blind: 'تشغيل بلا متابعة',
      a_idle: 'واقف',
      whereTime: 'أين ذهب الوقت',
      total: 'المجموع {0}',
      c_work: 'وكلاء يعملون',
      c_unwatched: 'تشغيل بلا متابعة حيّة',
      c_checks: 'فحوص آلية',
      c_owner: 'بانتظارك',
      c_other: 'توقف آخر',
      n_unwatched: 'نهايته كما رآها المحرك والمتابعة ميتة: قد يكون انتهى قبل ذلك بكثير',
      n_other: 'السجل لا يقول ماذا كان يُنتظر',
      noTime: 'لا وقت مسجّل بعد',
      taskList: 'المهام وخطواتها',
      round: 'الجولة {0}',
      st_execute: 'تنفيذ',
      st_repair: 'إصلاح',
      st_answer: 'بعد الجواب',
      st_retry: 'إعادة',
      st_checks: 'فحوص',
      st_review: 'مراجعة',
      st_owner: 'قرارك',
      st_wait: 'بانتظارك',
      r_running: 'يعمل الآن',
      r_reported: 'رُفع التقرير',
      r_asked: 'سأل سؤالًا',
      r_stopped: 'توقف',
      r_pass: 'نجحت',
      r_fail: 'لم تنجح',
      r_sentBack: 'أُعيدت',
      r_not_sent: 'لم يُرسل',
      r_none: 'بلا نتيجة',
      blocking_1: 'مانعة واحدة',
      blocking_2: 'مانعتان',
      blocking_n: '{0} مانعة',
      blocking_m: '{0} مانعة',
      accepted: 'قبلتها',
      waited: 'انتظرتك',
      waitedFor: 'انتظرتك {0}',
      since: 'من {0}',
      noEnd: 'لا نهاية مسجّلة',
      blind: 'بلا متابعة',
      notStarted: 'لم تبدأ بعد',
      runTime: '{0} تشغيلًا',
      rounds_1: 'جولة واحدة',
      rounds_2: 'جولتان',
      rounds_n: '{0} جولات',
      rounds_m: '{0} جولة',
      s_ready: 'لم تبدأ',
      s_running: 'تعمل',
      s_sending: 'تُرسل',
      s_reported_done: 'تنتظر المراجعة',
      s_verifying: 'تُفحص',
      s_needs_fix: 'تحتاج إصلاحًا',
      s_verified_done: 'مثبتة',
      s_accepted: 'مقبولة بملاحظة',
      s_awaiting_owner: 'تنتظرك',
      s_blocked_external: 'متوقفة',
      s_abandoned: 'ملغاة',
      s_delivery_unknown: 'لم يثبت وصولها',
      p_running: 'جارية',
      p_complete: 'مكتملة',
      p_abandoned: 'ملغاة',
      p_draft: 'تنتظر موافقتك',
      p_paused: 'متوقفة مؤقتًا',
      p_replaced: 'استُبدلت',
      verifiedOf: '{0} مثبتة من {1}',
      acceptedN: '{0} مقبولة بملاحظة',
      droppedN: '{0} ملغاة',
      runsOf: '{0} من {1} تشغيلًا',
      runsN: '{0} تشغيلًا',
      amendments_1: 'إضافة واحدة',
      amendments_2: 'إضافتان',
      amendments_n: '{0} إضافات',
      amendments_m: '{0} إضافة',
      approvedAt: 'وافقتَ {0}',
      approvedMandate: 'أُجيزت بالتفويض {0}',
      notApproved: 'لم تُعتمد',
      completedAt: 'اكتملت {0}',
      abandonedAt: 'أُلغيت {0}',
      prLink: 'طلب الدمج',
      close: 'أغلق',
      role: 'الدور',
      sent: 'أُرسل',
      endSeen: 'رآه المحرك منتهيًا',
      endByResult: 'هذا الإصدار سجّل لحظة النتيجة فقط',
      duration: 'المدة',
      result: 'النتيجة',
      access: 'صلاحية الجلسة',
      accessUnknown: 'غير معروفة',
      accessNone: 'بلا عزل (full-access)',
      resolvedBy: 'حسمه المالك',
      res_finished: 'انتهى',
      res_stopped: 'توقف',
      'res_not-delivered': 'لم يصل',
      question: 'سؤال الوكيل',
      summary: 'ملخص التقرير',
      findings: 'ملاحظات المراجع ({0})',
      sevB: 'مانعة',
      sevN: 'غير مانعة',
      evidence: 'الدليل',
      challenge: 'كيف تُنقض',
      files: 'ملفات ({0})',
      andMore: 'و{0} غيرها',
      direction: 'توجيه المدير',
      prompt: 'نص الطلب، أوله',
      leftOut: 'حُذف من العرض {0} حرفًا',
      notKept: 'نص النتيجة غير مسجّل: هذا الإصدار يحفظ نتيجة آخر جولة فقط',
      checkList: 'الفحوص ({0})',
      chk_pass: 'نجح',
      chk_fail: 'فشل ({0})',
      chk_timeout: 'انتهت مهلته',
      chk_nostart: 'لم يبدأ',
      noOutput: 'بلا مخرجات',
      noChecks: 'لا فحوص مسجّلة لهذا التشغيل',
      from: 'من',
      to: 'إلى',
      stillWaiting: 'وما زال',
      said: 'ما قلته',
      stopWaited: 'توقف انتظر قرارك',
      blindNote: 'المتابعة التلقائية وُجدت ميتة: قد يكون هذا التشغيل انتهى قبل اللحظة المسجّلة ولم يوقظ أحدٌ المدير.',
      openTask: 'افتح المهمة',
      loadingDetail: 'تُقرأ التفاصيل…',
      mainPlan: 'الخطة الرئيسية',
      stageClosed: 'أُقفلت {0}',
      stageCurrent: 'الحالية',
      usable: 'تقدر تستخدم بعدها',
      endsWhen: 'تنتهي إذا',
      ownerSaid: 'قال المالك',
      exitChecks: 'فحوص الإقفال',
      ownerSees: 'يراها المالك قبل الإقفال',
      plansCount_1: 'خطة واحدة',
      plansCount_2: 'خطتان',
      plansCount_n: '{0} خطط',
      plansCount_m: '{0} خطة',
      plans: 'الخطط',
      searchPlans: 'بحث في الخطط',
      searchTasks: 'بحث في المهام',
      searchEvents: 'بحث في الأحداث',
      f_all: 'الكل',
      f_open: 'جارية',
      f_complete: 'مكتملة',
      f_abandoned: 'ملغاة',
      f_accepted: 'فيها قبول بملاحظة',
      f_unsettled: 'لم تُحسم',
      f_stopped: 'متوقفة',
      noMatch: 'لا شيء يطابق البحث أو التصفية',
      gapNamed: 'بين الخطتين {0}: اكتملت السابقة ولم تُعرض التالية بعد',
      gapOther: 'بين الخطتين {0} (توقف آخر)',
      who: 'من يعمل',
      coordinator: 'المنسّق',
      subagents: 'الوكلاء الفرعيون',
      sessions: 'الجلسات',
      delivery: 'التسليم',
      d_pr: 'فرع وطلب دمج',
      d_branch: 'فرع',
      commits_1: 'تثبيت واحد',
      commits_2: 'تثبيتان',
      commits_n: '{0} تثبيتات',
      commits_m: '{0} تثبيتًا',
      mandate: 'التفويض',
      m_active: 'ساري',
      m_shadow: 'تجربة (المالك ما زال يوافق)',
      m_suspended: 'معلّق',
      m_revoked: 'مسحوب',
      m_ended: 'انتهى',
      machineIsolated: 'الوكلاء على جهاز خاص بهم',
      noCost: 'الكلفة لا يسجّلها المحرك، فلا تُعرض.',
      reviewList: 'قائمة المراجعة',
      rl_waits: 'تنتظر قرارك {0}',
      rl_fix: 'تُصلَح',
      rl_keep: 'تبقى كما هي',
      risk_security: 'خطر أمني',
      risk_data_loss: 'خطر فقد بيانات',
      risk_other: 'خطر آخر',
      risk_unsaid: 'الخطر لم يُذكر',
      questions: 'أسئلة المدير',
      recommends: 'توصية المدير',
      q_waits: 'ينتظر جوابك {0}',
      q_answered: 'أُجيب {0}',
      decisions: 'قرارات التفويض',
      dec_go: 'أُجيزت الخطة',
      dec_back: 'أُعيدت إلى المدير',
      dec_owner: 'القرار للمالك',
      dec_shadow: 'تجربة',
      v_pass: 'تحقق',
      v_fail: 'لم يتحقق',
      by_code: 'بالكود',
      by_decider: 'بالمقرِّر',
      asked: 'المطلوب',
      criteria: 'المعايير',
      checksSpec: 'الفحوص الآلية',
      noChecksSpec: 'لا فحص آلي لهذه المهمة',
      expectedFiles: 'الملفات المتوقعة ({0})',
      dependsOn: 'تعتمد على',
      guidance: 'إرشاد الخطة',
      changed: 'ما تغيّر',
      changedLast: 'في آخر تنفيذ: {0} ملفًا. ما تغيّر منذ أول إرسال غير مسجّل في هذا الإصدار.',
      changedAll: 'منذ أول إرسال: {0} ملفًا',
      outsidePlan: 'خارج ما توقعته الخطة',
      unreported: 'تغيّر ولم يذكره أي تقرير',
      notChanged: 'ذكره التقرير ولم يتغيّر',
      allFiles: 'كل الملفات',
      noFiles: 'لا ملفات مسجّلة بعد',
      roundsTitle: 'الجولات',
      repairsOf: '{0} من {1} إصلاحًا مسموحًا',
      roundFirst: 'الجولة الأولى',
      roundN: 'الجولة {0}',
      notSentYet: 'لم تُرسل هذه المهمة بعد',
      verdict: 'المراجعة',
      report: 'التنفيذ',
      advisories: 'ملاحظات غير مانعة محفوظة ({0})',
      events: 'الأحداث',
      noEvents: 'لا أحداث مسجّلة',
      acceptedNote: 'قبلها المالك {0} وملاحظة المراجع قائمة',
      viaMandate: 'بالتفويض',
      howVerified: 'كيف ثُبّتت',
      'ver_checks+review': 'فحوص آلية ومراجعة مستقلة',
      'ver_review-only': 'مراجعة فقط، بلا فحص آلي',
      'ver_checks-only': 'فحوص آلية فقط، بلا مراجعة',
      'ver_owner-accepted': 'قبول المالك',
      commit: 'ثُبّتت في Git',
      ev_plan_prepared: 'عُرضت الخطة',
      ev_plan_approved: 'وافق المالك على الخطة',
      ev_amendment_prepared: 'عُرضت إضافة',
      ev_plan_amended: 'أُضيفت مهام',
      ev_plan_abandoned: 'أُلغيت الخطة',
      ev_manager_direction: 'المدير أرسل توجيهًا',
      ev_retry_requested: 'طُلبت إعادة المحاولة',
      ev_owner_accepted_findings: 'قبل المالك المهمة بملاحظة قائمة',
      ev_owner_accepted: 'قبل المالك التغيير',
      ev_owner_resolution: 'حسم المالك تشغيلًا',
      ev_delivery_committed: 'ثُبّت العمل في Git',
      ev_delivery_blocked: 'توقف التسليم',
      ev_delivery_unblocked: 'عاد التسليم',
      ev_report_mismatch: 'تقرير المنفّذ لا يطابق ما تغيّر',
      ev_run_continued: 'التشغيل استمر في دور جديد',
      ev_map_learned: 'أُضيفت ملاحظة إلى خريطة المشروع',
      ev_team_changed: 'غيّر المالك الفريق',
      k_execute: 'للتنفيذ',
      k_review: 'للمراجعة',
      u_d: 'ي',
      u_h: 'س',
      u_m: 'د',
      u_s: 'ث',
      months: 'يناير,فبراير,مارس,أبريل,مايو,يونيو,يوليو,أغسطس,سبتمبر,أكتوبر,نوفمبر,ديسمبر',
      comma: '، '
    },
    en: {
      brand: 'Project Director',
      live: 'Live',
      offline: 'Lost the server; this is the last that arrived',
      snapshot: 'Snapshot taken {0}; it does not update',
      theme: 'Switch theme',
      menu: 'Projects',
      skip: 'Skip to content',
      projects: 'Projects',
      all: 'All projects',
      reading: 'Reading the record…',
      notFound: 'Not found',
      notFoundSub: 'Nothing in the record has this address. It may have changed, or the address is old.',
      goHome: 'To all projects',
      upgrading: 'The engine is being upgraded on this machine to {0}. What you see is read from the record as it is.',
      replaced: 'The engine was upgraded to {0} and this page is from version {1}. Stop ./director view and start it again.',
      locked: 'The record is locked now; it is read again at the next change.',
      readFailed: 'Could not read ({0}).',
      lastRead: 'This is the last that was read.',
      needs: 'Needs you',
      nothing: 'Nothing needs you right now',
      stops: 'Stopped; the manager’s move',
      doYou: 'You do this yourself',
      sayTo: 'Say to the manager in the chat',
      copy: 'Copy',
      copied: 'Copied',
      exit: 'Exit in the engine',
      ago: '{0} ago',
      notRecorded: 'not recorded',
      waiting: 'Waiting for you',
      runningNow: 'Running now',
      tasksDone: 'Tasks done in open plans',
      relayAlive: 'Relays alive',
      of: 'of',
      stageOf: 'Stage {0} of {1}',
      noMain: 'No main plan',
      allClosed: 'All stages closed ({0})',
      executor: 'Executor',
      reviewer: 'Reviewer',
      onTask: '{0} on',
      checksRunning: 'Machine checks running',
      idleNow: 'Nothing is running',
      idleSub: 'The manager’s move; nothing on record waits for you',
      idleNoWake: 'and nobody wakes the manager: no relay is running',
      between: 'Between two steps',
      ended: 'Last plan completed',
      abandoned: 'Last plan abandoned',
      noNext: 'no plan after it',
      quietNow: 'No run in flight',
      relayDead: 'The relay died: when this run ends, nobody wakes the manager',
      relayDeadIdle: 'The relay died without a clean stop',
      relayOff: 'No relay is running; one starts with the manager’s next command',
      relayOffRun: 'No relay is running: when this run ends, nobody wakes the manager',
      relayOk: 'Relay alive',
      relayOkSession: 'Relay alive from the manager’s session, and it ends with it',
      tasksWord: 'tasks',
      lastAct: 'Last activity',
      openPlan: 'Open plan',
      openProject: 'Open project',
      noPlan: 'No plan on record yet',
      b_run: 'Running',
      b_wait: 'Needs you',
      b_blind: 'Running unwatched',
      b_idle: 'Stalled',
      b_done: 'Complete',
      b_quiet: 'Quiet',
      b_abandoned: 'Abandoned',
      b_stop: 'Stopped',
      b_broken: 'Not read',
      a_blind: 'Unwatched run',
      a_idle: 'Stalled',
      whereTime: 'Where the time went',
      total: 'Total {0}',
      c_work: 'Agents working',
      c_unwatched: 'Run with no live relay',
      c_checks: 'Machine checks',
      c_owner: 'Waiting for you',
      c_other: 'Other idle time',
      n_unwatched: 'End as the engine saw it, with the relay dead: it may have ended long before',
      n_other: 'The record does not say what was waited for',
      noTime: 'No time on record yet',
      taskList: 'Tasks and their steps',
      round: 'Round {0}',
      st_execute: 'Execute',
      st_repair: 'Repair',
      st_answer: 'Answered',
      st_retry: 'Retry',
      st_checks: 'Checks',
      st_review: 'Review',
      st_owner: 'Your call',
      st_wait: 'Waiting for you',
      r_running: 'Working now',
      r_reported: 'Reported done',
      r_asked: 'Asked a question',
      r_stopped: 'Stopped',
      r_pass: 'Passed',
      r_fail: 'Failed',
      r_sentBack: 'Sent back',
      r_not_sent: 'Not sent',
      r_none: 'No result',
      blocking_1: '1 blocking',
      blocking_2: '2 blocking',
      blocking_n: '{0} blocking',
      blocking_m: '{0} blocking',
      accepted: 'Accepted',
      waited: 'Waited',
      waitedFor: 'Waited {0}',
      since: 'since {0}',
      noEnd: 'No end on record',
      blind: 'Unwatched',
      notStarted: 'Not started yet',
      runTime: '{0} run time',
      rounds_1: '1 round',
      rounds_2: '2 rounds',
      rounds_n: '{0} rounds',
      rounds_m: '{0} rounds',
      s_ready: 'Not started',
      s_running: 'Running',
      s_sending: 'Sending',
      s_reported_done: 'Awaiting review',
      s_verifying: 'Checking',
      s_needs_fix: 'Needs repair',
      s_verified_done: 'Verified',
      s_accepted: 'Accepted with a finding',
      s_awaiting_owner: 'Needs you',
      s_blocked_external: 'Blocked',
      s_abandoned: 'Abandoned',
      s_delivery_unknown: 'Delivery not proven',
      p_running: 'Running',
      p_complete: 'Complete',
      p_abandoned: 'Abandoned',
      p_draft: 'Awaiting your approval',
      p_paused: 'Paused',
      p_replaced: 'Replaced',
      verifiedOf: '{0} verified of {1}',
      acceptedN: '{0} accepted with a finding',
      droppedN: '{0} abandoned',
      runsOf: '{0} of {1} runs',
      runsN: '{0} runs',
      amendments_1: '1 addition',
      amendments_2: '2 additions',
      amendments_n: '{0} additions',
      amendments_m: '{0} additions',
      approvedAt: 'You approved {0}',
      approvedMandate: 'Passed by the mandate {0}',
      notApproved: 'Not approved',
      completedAt: 'Completed {0}',
      abandonedAt: 'Abandoned {0}',
      prLink: 'Pull request',
      close: 'Close',
      role: 'Role',
      sent: 'Sent',
      endSeen: 'Seen ended',
      endByResult: 'this version recorded the moment of the result only',
      duration: 'Duration',
      result: 'Result',
      access: 'Session access',
      accessUnknown: 'unknown',
      accessNone: 'no isolation (full-access)',
      resolvedBy: 'Settled by the owner',
      res_finished: 'finished',
      res_stopped: 'stopped',
      'res_not-delivered': 'not delivered',
      question: 'The agent’s question',
      summary: 'Report summary',
      findings: 'Reviewer’s findings ({0})',
      sevB: 'Blocking',
      sevN: 'Non-blocking',
      evidence: 'Evidence',
      challenge: 'How to refute it',
      files: 'Files ({0})',
      andMore: 'and {0} more',
      direction: 'Manager’s direction',
      prompt: 'Prompt, its start',
      leftOut: '{0} characters left out',
      notKept: 'The result text is not on record: this version kept the last round only',
      checkList: 'Checks ({0})',
      chk_pass: 'Passed',
      chk_fail: 'Failed ({0})',
      chk_timeout: 'Timed out',
      chk_nostart: 'Did not start',
      noOutput: 'No output',
      noChecks: 'No checks on record for this run',
      from: 'From',
      to: 'To',
      stillWaiting: 'still waiting',
      said: 'What you said',
      stopWaited: 'A stop that waited for your decision',
      blindNote: 'The relay was found dead: this run may have ended before the recorded moment, with nobody waking the manager.',
      openTask: 'Open the task',
      loadingDetail: 'Reading the detail…',
      mainPlan: 'Main plan',
      stageClosed: 'Closed {0}',
      stageCurrent: 'Current',
      usable: 'Usable after it',
      endsWhen: 'Ends when',
      ownerSaid: 'The owner said',
      exitChecks: 'Exit checks',
      ownerSees: 'the owner sees them before it closes',
      plansCount_1: '1 plan',
      plansCount_2: '2 plans',
      plansCount_n: '{0} plans',
      plansCount_m: '{0} plans',
      plans: 'Plans',
      searchPlans: 'Search plans',
      searchTasks: 'Search tasks',
      searchEvents: 'Search events',
      f_all: 'All',
      f_open: 'Running',
      f_complete: 'Complete',
      f_abandoned: 'Abandoned',
      f_accepted: 'With an accepted finding',
      f_unsettled: 'Unsettled',
      f_stopped: 'Stopped',
      noMatch: 'Nothing matches the search or the filter',
      gapNamed: '{0} between the two plans: the first was complete and the next not yet shown',
      gapOther: '{0} between the two plans (other idle time)',
      who: 'Who works',
      coordinator: 'Coordinator',
      subagents: 'Sub-agents',
      sessions: 'Sessions',
      delivery: 'Delivery',
      d_pr: 'Branch and pull request',
      d_branch: 'Branch',
      commits_1: '1 commit',
      commits_2: '2 commits',
      commits_n: '{0} commits',
      commits_m: '{0} commits',
      mandate: 'Mandate',
      m_active: 'Active',
      m_shadow: 'Shadow (the owner still approves)',
      m_suspended: 'Suspended',
      m_revoked: 'Revoked',
      m_ended: 'Ended',
      machineIsolated: 'the agents run on a machine of their own',
      noCost: 'Cost is not recorded by the engine, so it is not shown.',
      reviewList: 'Review list',
      rl_waits: 'Waiting for your decision, {0}',
      rl_fix: 'to be fixed',
      rl_keep: 'kept as it is',
      risk_security: 'Security risk',
      risk_data_loss: 'Data-loss risk',
      risk_other: 'Other risk',
      risk_unsaid: 'Risk not said',
      questions: 'The manager’s questions',
      recommends: 'The manager recommends',
      q_waits: 'Waiting for your answer, {0}',
      q_answered: 'Answered {0}',
      decisions: 'Mandate decisions',
      dec_go: 'Plan passed',
      dec_back: 'Sent back to the manager',
      dec_owner: 'The owner decides',
      dec_shadow: 'Shadow',
      v_pass: 'Met',
      v_fail: 'Not met',
      by_code: 'by code',
      by_decider: 'by the decider',
      asked: 'What was asked',
      criteria: 'Criteria',
      checksSpec: 'Machine checks',
      noChecksSpec: 'This task has no machine check',
      expectedFiles: 'Expected files ({0})',
      dependsOn: 'Depends on',
      guidance: 'The plan’s guidance',
      changed: 'What changed',
      changedLast: 'In the last execution: {0} files. What changed since the first send is not recorded by this version.',
      changedAll: 'Since the first send: {0} files',
      outsidePlan: 'Outside what the plan expected',
      unreported: 'Changed, and named by no report',
      notChanged: 'Named by the report, and not changed',
      allFiles: 'All files',
      noFiles: 'No files on record yet',
      roundsTitle: 'Rounds',
      repairsOf: '{0} of {1} repairs allowed',
      roundFirst: 'First round',
      roundN: 'Round {0}',
      notSentYet: 'This task has not been sent yet',
      verdict: 'Review',
      report: 'Execution',
      advisories: 'Non-blocking findings kept ({0})',
      events: 'Events',
      noEvents: 'No events on record',
      acceptedNote: 'The owner accepted it {0} with the reviewer’s finding standing',
      viaMandate: 'by the mandate',
      howVerified: 'How it was verified',
      'ver_checks+review': 'machine checks and an independent review',
      'ver_review-only': 'a review only, no machine check',
      'ver_checks-only': 'machine checks only, no review',
      'ver_owner-accepted': 'accepted by the owner',
      commit: 'Committed to Git',
      ev_plan_prepared: 'Plan shown',
      ev_plan_approved: 'The owner approved the plan',
      ev_amendment_prepared: 'Addition shown',
      ev_plan_amended: 'Tasks added',
      ev_plan_abandoned: 'Plan abandoned',
      ev_manager_direction: 'The manager sent a direction',
      ev_retry_requested: 'Retry requested',
      ev_owner_accepted_findings: 'The owner accepted the task with a finding',
      ev_owner_accepted: 'The owner accepted the change',
      ev_owner_resolution: 'The owner settled a run',
      ev_delivery_committed: 'Work committed to Git',
      ev_delivery_blocked: 'Delivery stopped',
      ev_delivery_unblocked: 'Delivery resumed',
      ev_report_mismatch: 'The executor’s report does not match what changed',
      ev_run_continued: 'The run went on in a new turn',
      ev_map_learned: 'A note was added to the project map',
      ev_team_changed: 'The owner changed the team',
      k_execute: 'to execute',
      k_review: 'to review',
      u_d: 'd',
      u_h: 'h',
      u_m: 'm',
      u_s: 's',
      months: 'Jan,Feb,Mar,Apr,May,Jun,Jul,Aug,Sep,Oct,Nov,Dec',
      comma: ', '
    }
  };
  /*END*/

  const snapEl = document.getElementById('snapshot'),
    SNAP = snapEl ? JSON.parse(snapEl.textContent) : null,
    app = document.getElementById('app');
  const pref = (k, ok, d) => {
    try {
      const v = localStorage.getItem('director-view-' + k);
      return ok.includes(v) ? v : d;
    } catch {
      return d;
    }
  };
  const S = { lang: pref('lang', ['ar', 'en'], 'ar'), theme: pref('theme', ['dark', 'light'], 'dark'), side: false, needs: new Set(), tasks: new Map() };
  const st = { data: null, error: null, missing: false, live: !SNAP, offset: 0, loadedFor: null, seq: 0, detail: new Map(), asking: new Set(), homeMeta: null };

  // ---- words, times, small tools ------------------------------------------------------------------------------------------------------
  const word = k => (Object.prototype.hasOwnProperty.call(WORDS[S.lang], k) ? WORDS[S.lang][k] : undefined);
  const t = (k, ...a) => {
    const s = word(k);
    return s === undefined ? k : s.replace(/\{(\d)\}/g, (_m, i) => String(a[i] ?? ''));
  };
  /** A word of ours for a value of the record (a state, a role, an event type); the value itself when we have no word for it. */
  const tv = (prefix, v) => word(prefix + v) ?? String(v ?? '');
  /** A count in words: one, two, a few (3 to 10), many, as Arabic counts; English has the same four keys. */
  const tn = (k, n) => t(`${k}_${n === 1 ? 1 : n === 2 ? 2 : n >= 3 && n <= 10 ? 'n' : 'm'}`, n);
  /** A text of ours from the server comes as a pair {ar, en}. */
  const tx = v => (v && typeof v === 'object' ? v[S.lang] || v.ar || '' : v || '');
  const now = () => (SNAP ? Date.parse(SNAP.home.now) : Date.now() + st.offset);
  const T = v => (typeof v === 'number' ? v : typeof v === 'string' ? Date.parse(v) : NaN);
  const two = n => String(n).padStart(2, '0');
  function dur(ms) {
    if (!Number.isFinite(ms)) return t('notRecorded');
    const s = Math.max(0, Math.round(ms / 1000)),
      j = (a, x, b, y) => (S.lang === 'ar' ? `${a} ${t(x)}${b ? ` ${b} ${t(y)}` : ''}` : `${a}${t(x)}${b ? ` ${b}${t(y)}` : ''}`);
    if (s < 60) return j(s, 'u_s');
    const m = Math.floor(s / 60);
    if (m < 60) return m < 10 && s % 60 ? j(m, 'u_m', s % 60, 'u_s') : j(m, 'u_m');
    const hh = Math.floor(m / 60);
    if (hh < 48) return j(hh, 'u_h', m % 60, 'u_m');
    return j(Math.floor(hh / 24), 'u_d', hh % 24, 'u_h');
  }
  const clockOf = ms => {
    const s = Math.max(0, Math.floor(ms / 1000));
    return `${Math.floor(s / 3600)}:${two(Math.floor((s % 3600) / 60))}:${two(s % 60)}`;
  };
  const when = v => {
    const d = new Date(T(v));
    if (!Number.isFinite(d.getTime())) return t('notRecorded');
    const hm = `${two(d.getHours())}:${two(d.getMinutes())}`;
    return d.toDateString() === new Date(now()).toDateString() ? hm : `${d.getDate()} ${t('months').split(',')[d.getMonth()]} ${hm}`;
  };
  const ago = v => (Number.isFinite(T(v)) ? t('ago', dur(now() - T(v))) : t('notRecorded'));
  const enc = encodeURIComponent;
  /** Only a web address becomes a link, whatever the record holds. */
  const web = u => (typeof u === 'string' && /^https?:\/\//i.test(u) ? u : null);
  const short = s => {
    if (!s) return '';
    let x = s.split(' (')[0];
    const c = x.indexOf(': ');
    if (c > 14 && x.length > 46) x = x.slice(0, c);
    return x.length > 52 ? x.slice(0, 50).trimEnd() + '…' : x;
  };
  const NS = 'http://www.w3.org/2000/svg';
  const PATHS = {
    logo: 'M4 12h4l2-6 4 12 2-6h4',
    bell: 'M6 16v-5a6 6 0 1 1 12 0v5l1.5 2h-15zM10 20h4',
    play: 'M8 5v14l11-7z',
    check: 'M5 12.5l4.5 4.5L19 7.5',
    x: 'M6 6l12 12M18 6L6 18',
    pulse: 'M3 12h4l2-5 4 10 2-5h6',
    code: 'M9 7l-5 5 5 5M15 7l5 5-5 5',
    eye: 'M2 12s4-7 10-7 10 7 10 7-4 7-10 7S2 12 2 12zM12 9.5a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5z',
    list: 'M4 7l2 2 3-3M4 15l2 2 3-3M13 8h7M13 16h7',
    wrench: 'M14.5 6.5a4 4 0 0 0-5 5L4 17l3 3 5.5-5.5a4 4 0 0 0 5-5l-2.5 2.5-2.5-2.5z',
    user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4.5 20c1-4 4-5.5 7.5-5.5s6.5 1.5 7.5 5.5',
    hour: 'M7 4h10M7 20h10M8 4c0 4 8 4 8 8s-8 4-8 8M16 4c0 4-8 4-8 8s8 4 8 8',
    warn: 'M12 4l9 16H3zM12 10v4M12 17.5v.01',
    chev: 'M6 9l6 6 6-6',
    right: 'M9 6l6 6-6 6',
    sun: 'M12 8a4 4 0 1 0 0 8 4 4 0 0 0 0-8zM12 2v2M12 20v2M2 12h2M20 12h2M5 5l1.5 1.5M17.5 17.5L19 19M5 19l1.5-1.5M17.5 6.5L19 5',
    moon: 'M20 14.5A8 8 0 0 1 9.5 4a8 8 0 1 0 10.5 10.5z',
    menu: 'M4 7h16M4 12h16M4 17h16',
    pause: 'M9 5v14M15 5v14',
    clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
    dots: 'M5 12h.01M12 12h.01M19 12h.01',
    ask: 'M9.5 9a2.5 2.5 0 1 1 3.5 2.3c-.7.4-1 1-1 1.700M12 17v.01M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18z',
    flag: 'M5 21V4h11l-2 4 2 4H5',
    people: 'M9 11a3 3 0 1 0 0-6 3 3 0 0 0 0 6zM3 19c.5-3 3-4.5 6-4.5s5.5 1.5 6 4.5M16 5.5a3 3 0 0 1 0 5.5M17.5 14.8c2 .5 3.2 2 3.5 4.2'
  };
  const icon = n => {
    const s = document.createElementNS(NS, 'svg'),
      p = document.createElementNS(NS, 'path');
    s.setAttribute('viewBox', '0 0 24 24');
    s.setAttribute('aria-hidden', 'true');
    p.setAttribute('d', PATHS[n] || PATHS.dots);
    if (n === 'play') p.setAttribute('fill', 'currentColor');
    s.append(p);
    return s;
  };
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
  /** A text from the record: its own direction, isolated from the language around it. */
  const rec = (spec, text, attrs) => h(spec, { dir: 'auto', ...(attrs || {}) }, text ?? '');
  const bdi = (text, cls) => h(cls ? `bdi.${cls}` : 'bdi', null, text ?? '');
  const ltr = (spec, text) => h(spec, { dir: 'ltr' }, text ?? '');
  /** Makes `a` what `b` is, keeping the nodes: what is open stays open, and the scroll, the focus and what is typed stay where they are. */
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
    if (a.style && b.style && a.style.cssText !== b.style.cssText) a.style.cssText = b.style.cssText;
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
      const na = k ? byKey.get(k) : at && !(at.dataset && at.dataset.k) && at.nodeName === nb.nodeName ? at : null;
      if (na) {
        if (at !== na) a.insertBefore(na, at || null);
        morph(na, nb);
      } else a.insertBefore(nb, at || null);
      i++;
    }
    while (a.childNodes.length > i) a.lastChild.remove();
    return a;
  }

  // ---- the address: #/p/SLUG/PLAN/t/TASK?q=…&sel=… ------------------------------------------------------------------------------------
  function parse() {
    const raw = location.hash.replace(/^#\/?/, ''),
      [path, query = ''] = raw.split('?'),
      q = Object.fromEntries(new URLSearchParams(query));
    let seg;
    try {
      seg = path.split('/').filter(Boolean).map(decodeURIComponent);
    } catch {
      return { bad: true, slug: null, plan: null, task: null, q };
    }
    if (!seg.length) return { slug: null, plan: null, task: null, q };
    if (seg[0] !== 'p' || !seg[1] || seg.length > 5 || seg.length === 4 || (seg[3] && seg[3] !== 't')) return { bad: true, slug: null, plan: null, task: null, q };
    return { slug: seg[1], plan: seg[2] || null, task: seg[4] || null, q };
  }
  const href = (slug, plan, task, q) => {
    const qs = new URLSearchParams(Object.entries(q || {}).filter(([, v]) => v)).toString();
    return '#/' + (slug ? `p/${enc(slug)}` + (plan ? `/${enc(plan)}` + (task ? `/t/${enc(task)}` : '') : '') : '') + (qs ? '?' + qs : '');
  };
  /** Changes one thing in the address without a new history entry (a filter, the open step), and draws again in place. */
  function setQ(k, v) {
    const r = parse();
    if (v) r.q[k] = v;
    else delete r.q[k];
    history.replaceState(null, '', href(r.slug, r.plan, r.task, r.q));
    draw();
  }
  const pathOf = r => (r.bad ? 'bad' : r.task ? `p/${enc(r.slug)}/plan/${enc(r.plan)}/task/${enc(r.task)}` : r.plan ? `p/${enc(r.slug)}/plan/${enc(r.plan)}` : r.slug ? `p/${enc(r.slug)}` : 'home');

  // ---- data -----------------------------------------------------------------------------------------------------------------------------
  const own = (o, k) => (o && Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null);
  function fromSnap(r) {
    if (!r.slug) return SNAP.home;
    const P = own(SNAP.projects, r.slug);
    if (!P) return null;
    if (!r.plan) return P.project;
    const pl = own(P.plans, r.plan);
    if (!pl) return null;
    return r.task ? own(pl.tasks, r.task) : pl.plan;
  }
  async function get(r) {
    if (SNAP) return fromSnap(r);
    const res = await fetch('/api/' + pathOf(r), { cache: 'no-store' });
    if (res.status === 404 || res.status === 400) return null;
    if (!res.ok) throw new Error(res.status === 503 ? t('locked') : t('readFailed', res.status));
    return res.json();
  }
  /** Is this what the screen at this address shows? A project that could not be read answers a plan's address with itself: that is not a plan. */
  const fits = (r, d) => !!d && (r.task ? Array.isArray(d.rounds) : r.plan ? !!d.plan && Array.isArray(d.tasks) : r.slug ? typeof d.state === 'string' : Array.isArray(d.projects));
  async function load() {
    const r = parse(),
      key = pathOf(r),
      my = ++st.seq;
    if (st.loadedFor !== key) {
      st.data = null;
      st.missing = false;
      st.error = null;
    }
    try {
      const data = r.bad ? null : await get(r);
      if (my !== st.seq) return;
      if (data && data.now && !SNAP) st.offset = Date.parse(data.now) - Date.now();
      st.error = null;
      st.missing = !fits(r, data);
      st.data = st.missing ? null : data;
      st.loadedFor = key;
      st.detail.clear();
    } catch (e) {
      if (my !== st.seq) return;
      st.error = String(e.message || e);
      st.loadedFor = key;
    }
    draw();
  }
  /** The detail of one task, for the step panel of the plan screen: read when a step is opened, and again when the record changes. */
  function detailOf(r, taskId) {
    const k = `${r.slug}/${r.plan}/${taskId}`;
    if (st.detail.has(k)) return st.detail.get(k);
    if (!st.asking.has(k)) {
      st.asking.add(k);
      get({ slug: r.slug, plan: r.plan, task: taskId })
        .then(d => st.detail.set(k, d && Array.isArray(d.rounds) ? d : false))
        .catch(() => st.detail.set(k, false))
        .finally(() => {
          st.asking.delete(k);
          draw();
        });
    }
    return st.lastDetail && st.lastDetail.k === k ? st.lastDetail.d : undefined;
  }

  // ---- shared pieces --------------------------------------------------------------------------------------------------------------------
  /** Standing still is said in red only after three minutes: a manager between two commands is not a standstill. */
  const stalled = p => !!p.idle && now() - T(p.idle.since) >= 180000;
  const blindRun = p => p.running.length > 0 && p.relay.state !== 'alive';
  function stateOf(p) {
    if (p.state !== 'ok') return ['bad', 'b_broken', 'warn'];
    if (blindRun(p)) return ['bad', 'b_blind', 'warn'];
    if (stalled(p)) return ['bad', 'b_idle', 'pause'];
    if (p.waits.length) return ['wait', 'b_wait', 'bell'];
    if (p.running.length || p.checking) return ['run', 'b_run', 'play'];
    if (p.stops.length) return ['wait', 'b_stop', 'pause'];
    if (p.ended) return p.ended.state === 'complete' ? ['ok', 'b_done', 'check'] : ['q', 'b_abandoned', 'x'];
    return ['q', 'b_quiet', 'dots'];
  }
  const stageText = s => (!s ? t('noMain') : s.allClosed ? t('allClosed', s.of) : t('stageOf', s.index, s.of));
  /** One thing that waits: a line, and under it what he does himself, the words he says (with a copy button), and the engine's exit. */
  function need(x, open) {
    const w = x.w;
    return h(
      `div.need${x.alert ? '.alert' : ''}${w && w.tier === 'manager' ? '.manager' : ''}${open ? '.open' : ''}`,
      { 'data-k': x.id },
      h(
        'button',
        { type: 'button', 'aria-expanded': String(open), 'data-need': x.id },
        h('span.tag', null, x.tag),
        h('span.proj', null, x.name ? bdi(x.name) : null),
        h('span.what', { dir: 'auto' }, x.what),
        h('span.since', null, ago(x.since)),
        h('span.chev', null, icon('chev'))
      ),
      open
        ? h(
            'div.more',
            null,
            w ? w.body.map((b, i) => h('div.body', { 'data-k': 'b' + i }, b.label ? h('span.lbl', null, tx(b.label), ': ') : null, rec('span', b.text))) : null,
            w && w.does.length ? [h('div.lbl', null, t('doYou')), h('ul.acts', null, w.does.map(a => h('li', { dir: 'auto' }, tx(a))))] : null,
            w && web(w.link) ? h('a.lnk', { href: web(w.link), target: '_blank', rel: 'noreferrer noopener' }, ltr('span', w.link)) : null,
            w && w.say.length ? [h('div.lbl', null, t('sayTo')), h('div.say', null, w.say.map((s, i) => h('div.word', { 'data-k': 's' + i }, bdi(tx(s), 'w'), s.note ? h('span.wn', null, tx(s.note)) : null, h('button.copy', { type: 'button', 'data-copy': tx(s) }, t('copy')))))] : null,
            w && w.hint ? h('div.hint', null, tx(w.hint)) : null,
            w && w.exit ? [h('div.lbl', { css: { 'margin-top': '8px' } }, t('exit')), h('div.body', { dir: 'auto' }, tx(w.exit))] : null,
            x.to ? h('a.btn', { href: x.to }, x.toText) : null
          )
        : null
    );
  }
  function needsOf(p, many) {
    const rows = [],
      planTo = p.plan ? href(p.slug, p.plan.key) : href(p.slug),
      name = many ? p.name : null;
    if (blindRun(p)) rows.push({ id: `a:${p.slug}`, alert: true, tag: t('a_blind'), name, what: t(p.relay.state === 'dead' ? 'relayDead' : 'relayOffRun'), since: p.running[0].since, to: planTo, toText: t('openPlan') });
    else if (stalled(p)) rows.push({ id: `i:${p.slug}`, alert: true, tag: t('a_idle'), name, what: `${t('idleNow')}: ${t('idleSub')}${p.relay.state !== 'alive' ? t('comma') + t('idleNoWake') : ''}`, since: p.idle.since, to: planTo, toText: t('openPlan') });
    for (const w of p.waits) rows.push({ id: `w:${p.slug}:${w.kind}:${w.taskId || ''}:${w.since || ''}`, tag: t('needs'), name, what: tx(w.title), since: w.since, w, to: w.taskId && w.planKey ? href(p.slug, w.planKey, w.taskId) : w.planKey ? href(p.slug, w.planKey) : null, toText: w.taskId ? t('openTask') : t('openPlan') });
    return rows;
  }
  const stopsOf = p => p.stops.map(w => ({ id: `s:${p.slug}:${w.taskId || ''}`, tag: t('b_stop'), what: tx(w.title), since: w.since, w, to: w.taskId && w.planKey ? href(p.slug, w.planKey, w.taskId) : null, toText: t('openTask') }));
  function needsPanel(rows, title, key, always) {
    if (!rows.length && !always) return null;
    return h('section.panel.needs', { 'data-k': key }, h('div.ph', null, icon('bell'), title, h('span.count', null, String(rows.length))), rows.length ? rows.map(x => need(x, S.needs.has(x.id))) : h('div.dim', { css: { padding: '14px 16px' } }, t('nothing')));
  }
  /** What runs now and whether anything watches it. */
  function nowBox(p) {
    const r = p.running[0],
      line =
        blindRun(p) || (p.relay.state === 'dead' && p.relay.needed)
          ? h('div.warnline', { 'data-k': 'relay' }, icon('warn'), h('span', null, t(r ? (p.relay.state === 'dead' ? 'relayDead' : 'relayOffRun') : 'relayDeadIdle')))
          : p.relay.state === 'alive'
            ? h('div.okline', { 'data-k': 'relay' }, icon('pulse'), t(p.relay.by === 'launchd' ? 'relayOk' : 'relayOkSession'))
            : p.relay.needed
              ? h('div.okline', { 'data-k': 'relay' }, icon('pause'), t('relayOff'))
              : null;
    return [
      r
        ? h(`div.nowbox${r.role === 'reviewer' ? '.rev' : ''}`, { 'data-k': 'now' }, h('i.ric.pulse', null, icon(r.role === 'reviewer' ? 'eye' : 'code')), h('div.tx', null, h('b', null, t('onTask', tv('', r.role)), ' ', bdi(r.taskId)), h('span', { dir: 'ltr' }, r.model || '')), h('span.clock', { 'data-clock': T(r.since), dir: 'ltr' }, clockOf(now() - T(r.since))))
        : h(
            'div.nowbox.quiet',
            { 'data-k': 'now' },
            h('i.ric', null, icon(p.checking ? 'list' : p.idle ? 'pause' : p.ended ? 'check' : 'dots')),
            h('div.tx', null, h('b', null, p.checking ? t('checksRunning') : p.idle ? t(stalled(p) ? 'idleNow' : 'between') : p.ended ? t(p.ended.state === 'complete' ? 'ended' : 'abandoned') : p.plan ? t('quietNow') : t('noPlan')), h('span', null, p.idle ? t('idleSub') : p.ended ? `${ago(p.ended.since)}${t('comma')}${t('noNext')}` : '')),
            p.idle ? h('span.clock', { 'data-clock': T(p.idle.since), dir: 'ltr' }, clockOf(now() - T(p.idle.since))) : null
          ),
      line
    ];
  }
  const CELL = { verified_done: ['done', 'check'], accepted: ['acc', 'check'], running: ['run', 'play'], sending: ['run', null], reported_done: ['run', null], verifying: ['run', null], needs_fix: ['fix', null], awaiting_owner: ['stop', 'warn'], blocked_external: ['stop', 'warn'], delivery_unknown: ['stop', 'warn'] };
  const SBADGE = { verified_done: 'ok', accepted: 'acc', running: 'run', sending: 'run', reported_done: 'run', verifying: 'run', needs_fix: 'wait', awaiting_owner: 'bad', blocked_external: 'bad', delivery_unknown: 'bad' };
  const PBADGE = { running: 'run', complete: 'ok', abandoned: 'q', draft: 'wait', paused: 'wait', replaced: 'q' };
  const stateBadge = s => h(`span.badge.${own(SBADGE, s) || 'q'}`, null, tv('s_', s));
  const planBadge = s => h(`span.badge.${own(PBADGE, s) || 'q'}`, null, tv('p_', s));

  // ---- home -----------------------------------------------------------------------------------------------------------------------------
  function card(p) {
    if (p.state !== 'ok') return h('article.panel.card', { 'data-k': p.slug }, h('div.hd', null, ltr('h3', p.folder), h('span.badge.bad', null, icon('warn'), t('b_broken'))), h('div.warnline', null, icon('warn'), h('span', null, tx(p.problem))));
    const [c, k, ic] = stateOf(p),
      stg = p.stage;
    return h(
      'article.panel.card',
      { 'data-k': p.slug },
      h('div.hd', null, h('h3', null, h('a', { href: href(p.slug) }, bdi(p.name))), h(`span.badge.${c}`, null, icon(ic), t(k))),
      h(
        'div.stage',
        null,
        stg && !stg.allClosed
          ? [h('div.row', null, rec('b', stg.title), h('span.dim.nw', null, stageText(stg))), h('div.segs', { role: 'img', 'aria-label': stageText(stg) }, Array.from({ length: stg.of }, (_, i) => h(`i${i + 1 < stg.index ? '.done' : i + 1 === stg.index ? '.cur' : ''}`)))]
          : h('div.row', null, h('span.dim', null, stageText(stg)))
      ),
      nowBox(p),
      p.plan
        ? h(
            'div.planline',
            { 'data-k': 'plan' },
            h('div.row', null, h('a', { href: href(p.slug, p.plan.key), dir: 'auto', title: p.plan.title || '' }, short(p.plan.title) || t('openPlan')), h('span.dim.nw', null, `${p.plan.done + p.plan.accepted} ${t('of')} ${p.plan.total} ${t('tasksWord')}`)),
            h(
              'div.cells',
              { role: 'img', 'aria-label': `${p.plan.done + p.plan.accepted} ${t('of')} ${p.plan.total}` },
              (p.plan.tasks || []).map(x => {
                const [cl, i2] = own(CELL, x.state) || ['', null];
                return h(`i${cl ? '.' + cl : ''}`, { title: `${x.id}: ${tv('s_', x.state)}` }, i2 ? icon(i2) : null);
              })
            )
          )
        : null,
      h('div.ft', { 'data-k': 'ft' }, h('span', null, `${t('lastAct')}: ${ago(p.lastWork)}`), h('a', { href: p.plan ? href(p.slug, p.plan.key) : href(p.slug) }, p.plan ? t('openPlan') : t('openProject')))
    );
  }
  function stats(ps) {
    const ok = ps.filter(p => p.state === 'ok'),
      waits = ok.reduce((n, p) => n + p.waits.length, 0),
      running = ok.reduce((n, p) => n + p.running.length, 0),
      open = ok.filter(p => p.plan && ['running', 'paused'].includes(p.plan.state)),
      done = open.reduce((n, p) => n + p.plan.done + p.plan.accepted, 0),
      total = open.reduce((n, p) => n + p.plan.total, 0),
      needed = ok.filter(p => p.relay.needed),
      alive = needed.filter(p => p.relay.state === 'alive').length;
    const one = (key, cls, ic, big, small, label) => h(`div.panel.stat.${cls}`, { 'data-k': key }, h('i.ic', null, icon(ic)), h('div', null, h('b', null, String(big), small ? h('small', null, ` ${small}`) : null), h('span', null, label)));
    return h('section.stats', { 'data-k': 'stats' }, one('w', waits ? 'own' : 'q', 'bell', waits, null, t('waiting')), one('r', running ? 'run' : 'q', 'play', running, null, t('runningNow')), one('d', 'ok', 'check', done, `${t('of')} ${total}`, t('tasksDone')), one('l', needed.length && alive < needed.length ? 'bad' : 'ok', 'pulse', alive, `${t('of')} ${needed.length}`, t('relayAlive')));
  }
  const rank = p => (p.state !== 'ok' ? 4 : blindRun(p) || stalled(p) ? 0 : p.waits.length || p.running.length ? 1 : p.stops.length ? 2 : 3);
  const ordered = ps => [...ps].sort((a, b) => rank(a) - rank(b) || String(b.lastWork || '').localeCompare(String(a.lastWork || '')));
  function home(d) {
    const ok = d.projects.filter(p => p.state === 'ok'),
      many = d.projects.length > 1;
    return [needsPanel(ok.flatMap(p => needsOf(p, many)), t('needs'), 'needs', true), stats(d.projects), h('section.cards', { 'data-k': 'cards' }, ordered(d.projects).map(card))];
  }

  // ---- project --------------------------------------------------------------------------------------------------------------------------
  const kv = rows => h('dl.kv', null, rows.filter(Boolean).map(([k, v]) => [h('dt', null, k), h('dd', null, v)]));
  function planRow(d, p, g) {
    return [
      g ? h('div.gapline', { 'data-k': 'g' + p.key }, t(g.named ? 'gapNamed' : 'gapOther', dur(g.b - g.a))) : null,
      h(
        'a.row',
        { href: href(d.slug, p.key), 'data-k': p.key },
        h('div.l1', null, rec('span.ttl', p.title || p.key), planBadge(p.state), p.stage ? h('span.tag', null, t('stageOf', p.stage.index, p.stage.of)) : null),
        h(
          'div.sub',
          null,
          [
            t('verifiedOf', p.done, p.total),
            p.accepted ? t('acceptedN', p.accepted) : null,
            p.dropped ? t('droppedN', p.dropped) : null,
            p.maxRuns ? t('runsOf', p.runs, p.maxRuns) : t('runsN', p.runs),
            p.amendments ? tn('amendments', p.amendments) : null,
            p.approved ? t(p.approved.via === 'mandate' ? 'approvedMandate' : 'approvedAt', when(p.approved.at)) : t('notApproved'),
            p.completed ? t('completedAt', when(p.completed)) : null,
            p.abandoned ? t('abandonedAt', when(p.abandoned.at)) : null,
            p.split ? dur((p.split.open ? now() : p.split.to) - p.split.from) : null
          ]
            .filter(Boolean)
            .join(t('comma'))
        )
      )
    ];
  }
  function project(d, r) {
    if (d.state !== 'ok') return [h('div.h1row', { 'data-k': 'h' }, ltr('h1', d.folder), h('span.badge.bad', null, icon('warn'), t('b_broken'))), h('p.banner.err', { 'data-k': 'p' }, tx(d.problem))];
    const q = (r.q.q || '').trim().toLowerCase(),
      f = r.q.f || 'all',
      match = p => (f === 'all' || (f === 'open' ? ['running', 'paused', 'draft'].includes(p.state) : f === 'accepted' ? p.accepted > 0 : p.state === f)) && (!q || `${p.title || ''} ${p.key}`.toLowerCase().includes(q)),
      shown = [...d.plans].reverse().filter(match),
      gap = Object.fromEntries(d.gaps.map(g => [g.after, g])),
      [c, k, ic] = stateOf(d),
      m = d.mainPlan;
    return [
      h('div.h1row', { 'data-k': 'h' }, h('h1', null, bdi(d.name)), h(`span.badge.${c}`, null, icon(ic), t(k)), h('span.badge.q', null, stageText(d.stage)), d.mandate ? h('span.badge.q', null, `${t('mandate')}: ${tv('m_', d.mandate.state)}`) : null),
      needsPanel(needsOf(d, false), t('needs'), 'needs', false),
      needsPanel(stopsOf(d), t('stops'), 'stops', false),
      h('section.panel.sect', { 'data-k': 'now' }, h('div.bd.col', null, nowBox(d))),
      m
        ? h(
            'section.panel.sect',
            { 'data-k': 'stages' },
            h('div.ph', null, icon('flag'), t('mainPlan'), h('span.count', { dir: 'auto' }, m.title || '')),
            h(
              'div.rowlist',
              null,
              m.stages.map((s, i) => {
                const cur = d.stage && !d.stage.allClosed && d.stage.index === i + 1;
                return h(
                  `details.stg${s.closed ? '.closed' : cur ? '.cur' : ''}`,
                  { 'data-k': 'st' + i, open: cur },
                  h('summary', null, h('span.n', null, s.closed ? icon('check') : String(i + 1)), rec('span.t', s.title), h('span.dim', null, [s.closed ? t('stageClosed', when(s.closed.at)) : cur ? t('stageCurrent') : null, s.plans ? tn('plansCount', s.plans) : null].filter(Boolean).join(t('comma')))),
                  kv([
                    [t('usable'), rec('span', s.usable)],
                    [t('endsWhen'), rec('span', s.exit)],
                    s.closed ? [t('ownerSaid'), rec('span.quote', s.closed.said || t('notRecorded'))] : null,
                    s.closed ? [t('evidence'), rec('span', s.closed.evidence || t('notRecorded'))] : null,
                    s.exitChecks !== undefined ? [t('exitChecks'), `${s.exitChecks}${s.ownerSees ? t('comma') + t('ownerSees') : ''}`] : null
                  ])
                );
              })
            )
          )
        : null,
      d.reviewList.length
        ? h(
            'section.panel.sect',
            { 'data-k': 'review' },
            h('div.ph', null, icon('eye'), t('reviewList'), h('span.count', null, String(d.reviewList.length))),
            h(
              'div.rowlist',
              null,
              d.reviewList.map(x =>
                h(
                  'div.row',
                  { 'data-k': x.id },
                  h('div.l1', null, x.planKey && x.taskId ? h('a', { href: href(d.slug, x.planKey, x.taskId) }, bdi(x.taskId, 'tid')) : bdi(x.taskId || '?', 'tid'), x.risk ? h(`span.tag.${x.risk === 'other' ? 'q' : 'bad'}`, null, t('risk_' + x.risk)) : null, h('span.dim', null, x.decided ? `${when(x.decided.at)}: ${t(x.decided.as === 'fix' ? 'rl_fix' : 'rl_keep')}` : t('rl_waits', ago(x.at)))),
                  x.finding ? rec('div.sub', x.finding) : null,
                  x.decided && x.decided.said ? rec('div.sub.quote', x.decided.said) : null
                )
              )
            )
          )
        : null,
      d.questions.length
        ? h(
            'section.panel.sect',
            { 'data-k': 'questions' },
            h('div.ph', null, icon('ask'), t('questions'), h('span.count', null, String(d.questions.length))),
            h('div.rowlist', null, d.questions.map(x => h('div.row', { 'data-k': x.id }, rec('div.ttl', x.text || ''), x.recommend ? h('div.sub', null, h('span.lbl', null, t('recommends'), ': '), rec('span', x.recommend)) : null, h('div.sub', null, x.answered ? [t('q_answered', when(x.answered.at)), ': ', rec('span.quote', x.answered.said || '')] : t('q_waits', ago(x.at))))))
          )
        : null,
      d.decisions.length
        ? h(
            'section.panel.sect',
            { 'data-k': 'decisions' },
            h('div.ph', null, icon('flag'), t('decisions'), h('span.count', null, String(d.decisions.length))),
            h(
              'div.rowlist',
              null,
              d.decisions.map(x =>
                h(
                  'details.row.fold',
                  { 'data-k': x.id },
                  h('summary', null, `${when(x.at)}: ${t(x.outcome === 'go' ? 'dec_go' : x.outcome === 'back' ? 'dec_back' : 'dec_owner')}`, x.shadow ? [' ', h('span.tag', null, t('dec_shadow'))] : null),
                  x.criteria.map((c2, i) => h(`div.crit.${c2.verdict === 'pass' ? 'met' : 'unmet'}`, { 'data-k': 'c' + i }, icon(c2.verdict === 'pass' ? 'check' : 'x'), h('span', null, ltr('b', c2.name), ` ${t(c2.verdict === 'pass' ? 'v_pass' : 'v_fail')} (${t(c2.by === 'code' ? 'by_code' : 'by_decider')}) `, c2.evidence ? rec('span.dim', c2.evidence) : null)))
                )
              )
            )
          )
        : null,
      h(
        'section.panel.sect',
        { 'data-k': 'plans' },
        h('div.ph', null, icon('list'), t('plans'), h('span.count', null, String(d.plans.length))),
        h(
          'div.tools',
          null,
          h('label', null, h('span.vh', null, t('searchPlans')), h('input', { type: 'search', 'data-q': 'q', value: r.q.q || '', placeholder: t('searchPlans'), autocomplete: 'off' })),
          h('div.chips', { role: 'group' }, ['all', 'open', 'complete', 'abandoned', 'accepted'].map(x => h('button.chip', { type: 'button', 'data-set': 'f', 'data-v': x === 'all' ? '' : x, 'aria-pressed': String(f === x) }, t('f_' + x))))
        ),
        h('div.rowlist', null, shown.length ? shown.map(p => planRow(d, p, !q && f === 'all' ? gap[p.key] : null)) : h('div.dim', null, d.plans.length ? t('noMatch') : t('noPlan')))
      ),
      h(
        'section.panel.sect',
        { 'data-k': 'who' },
        h('div.ph', null, icon('people'), t('who')),
        h(
          'div.bd',
          null,
          kv([
            [t('coordinator'), rec('span', d.team.coordinator || t('notRecorded'))],
            [t('subagents'), rec('span', d.team.subagents || t('notRecorded'))],
            [t('reviewer'), rec('span', d.team.reviewer || t('notRecorded'))],
            [t('sessions'), d.sessions.filter(s => s.active).map(s => h('div', null, `${tv('', s.role)} `, bdi(`${s.model || '?'} …${s.session}`, 'dim')))],
            d.delivery ? [t('delivery'), [t(d.delivery.mode === 'pr' ? 'd_pr' : 'd_branch'), ' ', bdi(d.delivery.branch || ''), t('comma'), d.delivery.commits ? tn('commits', d.delivery.commits) : t('commits_m', 0), web(d.delivery.pr) ? [t('comma'), h('a.lnk', { href: web(d.delivery.pr), target: '_blank', rel: 'noreferrer noopener' }, t('prLink')), d.delivery.prState ? [' ', bdi(`(${d.delivery.prState})`)] : null] : null]] : null,
            d.mandate ? [t('mandate'), [tv('m_', d.mandate.state), d.mandate.machineIsolated ? t('comma') + t('machineIsolated') : '', d.mandate.why ? [': ', rec('span', d.mandate.why)] : null]] : null
          ]),
          h('p.dim.small', null, t('noCost'))
        )
      )
    ];
  }

  // ---- plan -----------------------------------------------------------------------------------------------------------------------------
  const ICON = { execute: 'code', repair: 'wrench', answer: 'code', retry: 'code', checks: 'list', review: 'eye', wait: 'hour', owner: 'user' };
  const CLS = { execute: 'exec', repair: 'exec', answer: 'exec', retry: 'exec', checks: 'chk', review: 'rev', wait: 'own', owner: 'own' };
  /** What a step came to: pass, fail or neither; the words; the mark. */
  function outcome(s) {
    if (s.type === 'checks') return { state: s.checks.failed ? 'fail' : 'pass', rs: bdi(`${s.checks.all - s.checks.failed}/${s.checks.all}`), mark: s.checks.failed ? 'x' : 'check', du: s.checks.ms === null ? '' : dur(s.checks.ms) };
    const du = s.running ? clockOf(now() - s.a) : s.b === null ? t('noEnd') : dur(s.b - s.a);
    if (s.type === 'review' && s.result === 'pass') return { state: 'pass', rs: t('r_pass'), mark: 'check', du };
    if (s.type === 'review' && s.result === 'fail') return { state: 'fail', mark: 'x', du, rs: s.blocking === null || s.blocking === undefined ? t('r_sentBack') : s.blocking === 0 ? t('r_fail') : tn('blocking', s.blocking) };
    return { state: s.result === 'asked' ? 'ask' : '', rs: tv('r_', s.result), du, mark: s.result === 'asked' ? 'ask' : null };
  }
  function stepBox(s, id, sel) {
    const o = outcome(s);
    return h(
      `button.step.${CLS[s.type] || 'exec'}.t-${s.type}${o.state ? '.' + o.state : ''}${sel === id ? '.sel' : ''}${s.running ? '.live' : ''}`,
      { type: 'button', tabindex: '-1', 'data-step': id, 'data-k': id, 'aria-pressed': String(sel === id) },
      h('span.nm', null, icon(ICON[s.type]), tv('st_', s.type)),
      h('span.du', s.running ? { 'data-clock': s.a, dir: 'ltr' } : null, o.du),
      h('span.rs', null, o.mark ? icon(o.mark) : null, o.rs),
      s.unwatched ? h('span.blind', null, t('blind')) : null
    );
  }
  function soloBox(g, id, sel) {
    const owner = g.kind === 'owner';
    return h(
      `button.step.own.t-${g.kind}${sel === id ? '.sel' : ''}`,
      { type: 'button', tabindex: '-1', 'data-step': id, 'data-k': id, 'aria-pressed': String(sel === id) },
      h('span.nm', null, icon(ICON[g.kind]), t('st_' + g.kind)),
      h('span.du', null, owner ? t('accepted') : dur((g.b ?? now()) - g.a)),
      owner && g.waited !== null ? h('span.rs', null, t('waitedFor', dur(g.waited))) : null,
      h('span.rs', null, owner ? when(g.b) : t('since', when(g.a)))
    );
  }
  const storyline = story =>
    h(
      'span.story',
      { 'aria-hidden': 'true' },
      story.map((g, gi) =>
        h(
          'span.sg',
          { 'data-k': 'g' + gi },
          g.kind === 'round'
            ? g.steps.map(s => {
                const o = outcome(s);
                return h(`i.${CLS[s.type] || 'exec'}${o.state === 'pass' || o.state === 'fail' ? '.' + o.state : ''}`, null, icon(o.state === 'fail' ? 'x' : o.state === 'pass' ? 'check' : o.state === 'ask' ? 'ask' : ICON[s.type]));
              })
            : h('i.own', null, icon(ICON[g.kind]))
        )
      )
    );
  function timeChart(sp) {
    if (!sp || !(sp.to > sp.from || sp.open)) return h('section.panel.time', { 'data-k': 'time' }, h('div.ph', null, icon('clock'), t('whereTime')), h('div.dim', { css: { padding: '12px 16px' } }, t('noTime')));
    const tot = { ...sp.totals };
    if (sp.open && sp.segs.length) {
      const l = sp.segs[sp.segs.length - 1];
      tot[l[2]] = (tot[l[2]] || 0) + Math.max(0, now() - l[1]);
    }
    const owner = Object.entries(tot)
        .filter(([k]) => k.startsWith('owner'))
        .reduce((n, [, v]) => n + v, 0),
      parts = [
        ['work', tot.work || 0, 'var(--exec)', 'code'],
        ['unwatched', tot.unwatched || 0, 'var(--bad)', 'warn'],
        ['checks', tot.checks || 0, 'var(--chk)', 'list'],
        ['owner', owner, 'var(--own)', 'hour'],
        ['other', tot.other || 0, 'var(--faint)', 'pause']
      ].filter(x => x[1] > 0),
      all = parts.reduce((n, x) => n + x[1], 0) || 1,
      max = Math.max(1, ...parts.map(x => x[1]));
    return h(
      'section.panel.time',
      { 'data-k': 'time' },
      h('div.ph', null, icon('clock'), t('whereTime'), h('span.count', null, t('total', dur(all)))),
      parts.map(([k, v, c, ic]) => h('div.trow', { 'data-k': k, css: { '--c': c } }, h('span.nm', null, icon(ic), t('c_' + k)), h('div.track', null, h('div.fill', { css: { width: `${(v / max) * 100}%` } })), h('span.fig', null, dur(v), h('small', null, bdi(`${Math.round((v / all) * 100)}%`))), word('n_' + k) ? h('span.note', null, t('n_' + k)) : null))
    );
  }
  const leftOut = x => (x.left ? h('div.dim.small', null, t('leftOut', x.left.toLocaleString('en-US'))) : null);
  const bounded = x => (x ? [rec('div.prose', x.text), leftOut(x)] : null);
  const finding = (f, i) =>
    h(`div.find${f.severity === 'blocking' ? '.block' : ''}`, { 'data-k': 'f' + i }, h('span.sv', null, t(f.severity === 'blocking' ? 'sevB' : 'sevN'), 'risk' in f ? [' ', h(`span.tag.${f.risk === 'other' ? 'q' : 'bad'}`, null, t('risk_' + f.risk))] : null), rec('div', f.claim || ''), f.evidence ? [h('div.lbl', null, t('evidence')), rec('div.dim.small', f.evidence)] : null, f.challenge ? [h('div.lbl', null, t('challenge')), rec('div.dim.small', f.challenge)] : null);
  const checkRows = c =>
    c.results.map((x, i) => {
      const bad = x.exitCode !== 0 || x.timedOut;
      return h(
        'details.fold',
        { 'data-k': 'c' + i, open: bad },
        h('summary', null, h(`span.tag.${bad ? 'bad' : 'ok'}`, null, x.timedOut ? t('chk_timeout') : x.spawnError ? t('chk_nostart') : x.exitCode === 0 ? t('chk_pass') : t('chk_fail', x.exitCode)), ' ', rec('span', x.id || ''), x.ms !== null ? h('span.dim', null, ` ${dur(x.ms)}`) : null),
        x.spawnError ? rec('div.dim', x.spawnError) : null,
        x.out ? [leftOut(x.out), ltr('div.prose.mono', x.out.text)] : null,
        x.err ? ltr('div.prose.mono', x.err.text) : null,
        !x.out && !x.err && !x.spawnError ? h('div.dim', null, t('noOutput')) : null
      );
    });
  /** The result of a run, as the record kept it: the report or the verdict, its findings, its files. */
  function resultOf(x) {
    const res = x.result;
    if (!res) return x.running ? null : h('div.dim.small', null, t('notKept'));
    return [
      res.summary ? h('div', null, h('div.lbl', null, t('summary')), bounded(res.summary)) : null,
      res.criteria ? h('div', null, res.criteria.map((c, i) => h(`div.crit.${c.met ? 'met' : 'unmet'}`, { 'data-k': 'k' + i }, icon(c.met ? 'check' : 'x'), rec('span', c.text)))) : null,
      res.findings && res.findings.length ? h('div.col', null, h('div.lbl', null, t('findings', res.findings.length)), [...res.findings].sort((a, b) => (a.severity === 'blocking' ? 0 : 1) - (b.severity === 'blocking' ? 0 : 1)).map(finding)) : null,
      res.files ? h('details.fold', { 'data-k': 'files' }, h('summary', null, t('files', res.files.names.length + res.files.more)), h('div.files', { dir: 'ltr' }, res.files.names.map(f => h('span', null, f))), res.files.more ? h('div.dim', null, t('andMore', res.files.more)) : null) : null
    ];
  }
  const runFacts = (x, s) =>
    kv([
      [t('role'), [tv('', x.role), ' ', bdi(x.model || '', 'dim'), x.session ? [' ', bdi(`…${x.session}`, 'dim')] : null]],
      [t('sent'), when(x.a)],
      [t('endSeen'), x.running ? t('r_running') : x.b === null ? t('noEnd') : `${when(x.b)}${x.endBy === 'result' ? t('comma') + t('endByResult') : ''}`],
      [t('duration'), x.b === null ? (x.running ? clockOf(now() - x.a) : t('notRecorded')) : dur(x.b - x.a)],
      'access' in x ? [t('access'), x.access === 'full-access' ? t('accessNone') : x.access ? ltr('span', x.access) : t('accessUnknown')] : null,
      x.resolution ? [t('resolvedBy'), [tv('res_', x.resolution.as), x.resolution.reason ? [': ', rec('span', x.resolution.reason)] : null]] : null,
      s && s.reason && s.result === 'asked' ? [t('question'), rec('span', s.reason)] : null
    ]);
  const promptFold = x => (x.prompt ? h('details.fold', { 'data-k': 'prompt' }, h('summary', null, t('prompt')), ltr('div.prose.mono', x.prompt.text), leftOut(x.prompt)) : null);
  const directionFold = x => (x.direction ? h('details.fold', { 'data-k': 'dir' }, h('summary', null, t('direction')), bounded(x.direction)) : null);
  function detail(d, r) {
    const [tid, i] = (r.q.sel || '').split('~'),
      task = d.tasks.find(x => x.id === tid);
    if (!task || !i) return null;
    const solo = i[0] === 'g' ? task.story[Number(i.slice(1))] : null,
      s = solo ? null : task.story.flatMap(g => g.steps || []).find(x => String(x.i) === i);
    if ((!s && !solo) || (solo && solo.kind === 'round')) return null;
    const bd = [],
      kind = solo ? solo.kind : s.type;
    if (solo && solo.kind === 'wait') bd.push(kv([[t('from'), when(solo.a)], [t('to'), solo.b ? when(solo.b) : t('stillWaiting')], [t('duration'), dur((solo.b ?? now()) - solo.a)]]), h('div.dim', null, t('stopWaited')));
    else if (solo) bd.push(kv([solo.waited !== null ? [t('waited'), dur(solo.waited)] : null, [t('result'), `${t('accepted')}${solo.via === 'mandate' ? ` (${t('viaMandate')})` : ''}${t('comma')}${when(solo.b)}`]]), h('div', null, h('div.lbl', null, t('said')), rec('div.prose', solo.said || t('notRecorded'))));
    else {
      const k = `${r.slug}/${r.plan}/${tid}`,
        full = detailOf(r, tid),
        x = full ? full.rounds.flatMap(q => q.runs).find(q => q.attemptId === s.attemptId) : null;
      if (full) st.lastDetail = { k, d: full };
      if (full === undefined) bd.push(h('div.dim', null, t('loadingDetail')));
      else if (!x) bd.push(kv([[t('sent'), when(s.a)]]));
      else if (s.type === 'checks') bd.push(kv([[t('duration'), s.checks.ms === null ? t('notRecorded') : dur(s.checks.ms)], [t('result'), bdi(`${s.checks.all - s.checks.failed}/${s.checks.all}`)]]), x.checks ? h('div', null, h('div.lbl', null, t('checkList', x.checks.results.length)), checkRows(x.checks)) : h('div.dim', null, t('noChecks')));
      else bd.push(runFacts(x, s), x.unwatched ? h('div.alertbox', null, t('blindNote')) : null, resultOf(x), directionFold(x), promptFold(x));
    }
    return h(
      'aside.panel.detail',
      { 'data-k': 'detail', role: 'region', 'aria-label': `${tv('st_', kind)} ${tid}` },
      h('div.ph', null, h(`i.pi.${CLS[kind] || 'exec'}`, null, icon(ICON[kind])), h('span', null, tv('st_', kind), ' ', bdi(tid)), h('a.tag.end', { href: href(d.slug, d.plan.key, tid) }, t('openTask')), h('button.icon-btn.x', { type: 'button', 'aria-label': t('close'), 'data-close': '1' }, icon('x'))),
      h('div.bd', null, bd)
    );
  }
  const planKey = r => `${r.slug}/${r.plan}`;
  function plan(d, r) {
    const p = d.plan,
      q = (r.q.q || '').trim().toLowerCase(),
      f = r.q.f || 'all',
      dt = detail(d, r),
      selTask = dt ? (r.q.sel || '').split('~')[0] : null,
      tasks = d.tasks.filter(x => (f === 'all' || (f === 'unsettled' ? !['verified_done', 'accepted', 'abandoned'].includes(x.state) : f === 'stopped' ? !!x.wait : x.state === f)) && (!q || `${x.id} ${x.goal || ''}`.toLowerCase().includes(q)));
    return [
      h('div.crumb', { 'data-k': 'crumb' }, h('a', { href: '#/' }, t('all')), icon('right'), h('a', { href: href(d.slug) }, bdi(d.name || d.slug))),
      rec('h1', p.title || p.key, { 'data-k': 'h' }),
      h(
        'div.planhead',
        { 'data-k': 'head' },
        planBadge(p.state),
        p.stage ? h('span.badge.q', null, t('stageOf', p.stage.index, p.stage.of)) : null,
        h('span.badge.q', null, [t('verifiedOf', p.done, p.total), p.accepted ? t('acceptedN', p.accepted) : null].filter(Boolean).join(t('comma'))),
        h('span.badge.q', null, p.maxRuns ? t('runsOf', p.runs, p.maxRuns) : t('runsN', p.runs)),
        p.approved ? h('span.badge.q', null, icon('user'), t(p.approved.via === 'mandate' ? 'approvedMandate' : 'approvedAt', when(p.approved.at)), p.approved.said ? [' ', rec('bdi', `«${p.approved.said.split('\n')[0].slice(0, 40)}»`)] : null) : h('span.badge.wait', null, t('notApproved')),
        p.delivery && web(p.delivery.pr) ? h('a.badge.q', { href: web(p.delivery.pr), target: '_blank', rel: 'noreferrer noopener' }, t('prLink')) : null
      ),
      d.live ? h('div.col.livebox', { 'data-k': 'live' }, nowBox({ ...d.live, plan: p })) : null,
      h(
        `div.plan-grid${dt ? '.with' : ''}`,
        { 'data-k': 'grid' },
        h(
          'div.minw',
          { 'data-k': 'left' },
          timeChart(p.split),
          h(
            'section.panel.tasks',
            { 'data-k': 'tasks' },
            h('div.ph', null, icon('list'), t('taskList'), h('span.count', null, `${d.tasks.length} ${t('tasksWord')}`)),
            h(
              'div.tools',
              null,
              h('label', null, h('span.vh', null, t('searchTasks')), h('input', { type: 'search', 'data-q': 'q', value: r.q.q || '', placeholder: t('searchTasks'), autocomplete: 'off' })),
              h('div.chips', { role: 'group' }, ['all', 'unsettled', 'stopped', 'accepted'].map(x => h('button.chip', { type: 'button', 'data-set': 'f', 'data-v': x === 'all' ? '' : x, 'aria-pressed': String(f === x) }, t('f_' + x))))
            ),
            tasks.length
              ? tasks.map(x => {
                  const settled = ['verified_done', 'accepted', 'abandoned', 'ready'].includes(x.state),
                    k = `${planKey(r)}/${x.id}`,
                    open = selTask === x.id || (S.tasks.has(k) ? S.tasks.get(k) : !settled),
                    rounds = x.story.filter(g => g.kind === 'round').length;
                  return h(
                    `div.task${open ? '.open' : ''}`,
                    { 'data-k': x.id },
                    h('button.thead', { type: 'button', 'data-task': x.id, 'aria-expanded': String(open) }, bdi(x.id, 'tid'), x.wait ? h('span.badge.bad', null, t(x.wait.tier === 'owner' ? 'b_wait' : 'b_stop')) : stateBadge(x.state), rec('span.goal', x.goal), storyline(x.story), h('span.tot', null, x.runs ? `${t('runTime', dur(x.worked))}${t('comma')}${tn('rounds', rounds)}` : t('notStarted')), h('span.chev', null, icon('chev'))),
                    open
                      ? h(
                          'div.steps',
                          { role: 'group' },
                          x.story.length ? x.story.map((g, gi) => h(`div.grp${g.kind !== 'round' ? '.own' : ''}`, { 'data-k': 'g' + gi }, g.kind === 'round' ? [h('span.gl', null, t('round', g.n)), h('div.gs', null, g.steps.map(s2 => stepBox(s2, `${x.id}~${s2.i}`, r.q.sel)))] : h('div.gs', null, soloBox(g, `${x.id}~g${gi}`, r.q.sel)))) : h('span.none', null, t('notStarted'))
                        )
                      : null
                  );
                })
              : h('div.dim', { css: { padding: '14px 16px' } }, t('noMatch'))
          )
        ),
        dt
      )
    ];
  }

  // ---- task -----------------------------------------------------------------------------------------------------------------------------
  const eventLine = (e, i) => h('div', { 'data-k': 'e' + i }, h('time', null, when(e.time)), h('b', null, word('ev_' + e.type) ?? ltr('span', e.type || '')), e.kind ? h('span.dim', null, tv('k_', e.kind)) : null, e.ownerSaid || e.said ? rec('span.quote', e.ownerSaid || e.said) : null, e.reason ? rec('span.dim', e.reason) : null, e.commit ? ltr('span.dim.code', e.commit) : null);
  function task(d, r) {
    const eq = (r.q.e || '').trim().toLowerCase(),
      ev = d.events.filter(e => !eq || `${e.type} ${word('ev_' + e.type) || ''} ${e.reason || ''} ${e.ownerSaid || ''}`.toLowerCase().includes(eq)),
      last = d.rounds
        .flatMap(x => x.runs)
        .filter(x => x.kind === 'review' && x.result && x.result.criteria)
        .pop(),
      met = new Map(last ? last.result.criteria.map(c => [c.text, c.met]) : []),
      files = names => h('div.files', { dir: 'ltr' }, names.map(f => h('span', null, f)));
    return [
      h('div.crumb', { 'data-k': 'crumb' }, h('a', { href: '#/' }, t('all')), icon('right'), h('a', { href: href(d.slug) }, bdi(d.slug)), icon('right'), h('a', { href: href(d.slug, d.planKey) }, rec('bdi', short(d.planTitle) || d.planKey))),
      h('div.h1row', { 'data-k': 'h' }, h('h1', null, bdi(d.id)), d.wait ? h('span.badge.bad', null, t(d.wait.tier === 'owner' ? 'b_wait' : 'b_stop')) : stateBadge(d.state), d.verification ? h('span.badge.q', null, `${t('howVerified')}: ${tv('ver_', d.verification.kind)}`) : null, d.commit ? h('span.badge.q', null, `${t('commit')} `, bdi(d.commit.id)) : null),
      d.wait ? needsPanel([{ id: 'tw', tag: t(d.wait.tier === 'owner' ? 'needs' : 'b_stop'), what: tx(d.wait.title), since: d.wait.since, w: d.wait }], t(d.wait.tier === 'owner' ? 'needs' : 'stops'), 'needs', false) : null,
      d.acceptance ? h('p.banner', { 'data-k': 'acc' }, t('acceptedNote', when(d.acceptance.at)), d.acceptance.via === 'mandate' ? ` (${t('viaMandate')})` : '', ': ', rec('span.quote', d.acceptance.reason || t('notRecorded'))) : null,
      h(
        'section.panel.sect',
        { 'data-k': 'asked' },
        h('div.ph', null, icon('flag'), t('asked')),
        h(
          'div.bd.col',
          null,
          bounded(d.goal),
          h('div', null, h('div.lbl', null, t('criteria')), d.criteria.map((c, i) => h(`div.crit${met.has(c) ? (met.get(c) ? '.met' : '.unmet') : ''}`, { 'data-k': 'c' + i }, icon(met.has(c) ? (met.get(c) ? 'check' : 'x') : 'dots'), rec('span', c)))),
          h('div', null, h('div.lbl', null, t('checksSpec')), d.checks.length ? d.checks.map((c, i) => h('div.crit', { 'data-k': 'k' + i }, icon('list'), h('span', null, c.id && !d.criteria.includes(c.id) ? rec('div', c.id) : null, h('div.code.dim', null, c.argv)))) : h('div.dim', null, t('noChecksSpec'))),
          d.files.length ? h('details.fold', { 'data-k': 'files' }, h('summary', null, t('expectedFiles', d.files.length)), files(d.files)) : null,
          d.dependsOn.length ? h('div', null, h('span.lbl', null, t('dependsOn'), ': '), d.dependsOn.map(x => [h('a.tid', { href: href(d.slug, d.planKey, x) }, bdi(x)), ' '])) : null,
          d.guidance ? h('details.fold', { 'data-k': 'guide' }, h('summary', null, t('guidance')), bounded(d.guidance)) : null
        )
      ),
      h(
        'section.panel.sect',
        { 'data-k': 'changed' },
        h('div.ph', null, icon('code'), t('changed')),
        h(
          'div.bd.col',
          null,
          d.changedAll
            ? [
                h('div.dim', null, t('changedAll', d.changedAll.names.length + d.changedAll.more)),
                d.changedAll.outsidePlan.length ? h('div', null, h('div.lbl', null, t('outsidePlan')), files(d.changedAll.outsidePlan)) : null,
                d.changedAll.unreported.length ? h('div', null, h('div.lbl', null, t('unreported')), files(d.changedAll.unreported)) : null,
                h('details.fold', { 'data-k': 'all' }, h('summary', null, t('allFiles')), files(d.changedAll.names), d.changedAll.more ? h('div.dim', null, t('andMore', d.changedAll.more)) : null)
              ]
            : d.changed
              ? [h('div.dim', null, t('changedLast', d.changed.names.length + d.changed.more)), h('details.fold', { 'data-k': 'last' }, h('summary', null, t('allFiles')), files(d.changed.names), d.changed.more ? h('div.dim', null, t('andMore', d.changed.more)) : null)]
              : h('div.dim', null, t('noFiles')),
          d.reportCheck && d.reportCheck.unreported.length ? h('div', null, h('div.lbl', null, t('unreported')), files(d.reportCheck.unreported)) : null,
          d.reportCheck && d.reportCheck.notChanged.length ? h('div', null, h('div.lbl', null, t('notChanged')), files(d.reportCheck.notChanged)) : null
        )
      ),
      h(
        'section.panel.sect',
        { 'data-k': 'rounds' },
        h('div.ph', null, icon('list'), t('roundsTitle'), h('span.count', null, d.maxRepairs !== null ? t('repairsOf', d.repairs, d.maxRepairs) : String(d.rounds.length))),
        h(
          'div.bd',
          null,
          d.rounds.length
            ? d.rounds.map(rd =>
                h(
                  'div.rd',
                  { 'data-k': 'r' + rd.n },
                  h('div.lbl', null, rd.n === 1 ? t('roundFirst') : t('roundN', rd.n)),
                  rd.runs.map(x =>
                    h(
                      `div.runbox${x.kind === 'review' ? '.rev' : ''}`,
                      { 'data-k': x.attemptId },
                      h('div.rh', null, icon(x.kind === 'review' ? 'eye' : 'code'), t(x.kind === 'review' ? 'verdict' : 'report'), x.kind === 'review' && x.result ? h(`span.tag.${x.result.status === 'pass' ? 'ok' : 'bad'}`, null, t(x.result.status === 'pass' ? 'r_pass' : 'r_fail')) : null),
                      runFacts(x, null),
                      x.unwatched ? h('div.alertbox', null, t('blindNote')) : null,
                      x.how ? h('div', null, h('span.lbl', null, t('subagents'), ': '), rec('span', x.how)) : null,
                      directionFold(x),
                      promptFold(x),
                      resultOf(x),
                      x.kind === 'execute' ? (x.checks ? h('div', null, h('div.lbl', null, t('checkList', x.checks.results.length)), checkRows(x.checks)) : x.running ? null : h('div.dim', null, t('noChecks'))) : null
                    )
                  )
                )
              )
            : h('div.dim', null, t('notSentYet')),
          d.advisories.length ? h('details.fold', { 'data-k': 'adv' }, h('summary', null, t('advisories', d.advisories.length)), h('div.col', null, d.advisories.map((f2, i) => finding({ ...f2, severity: 'non_blocking' }, i)))) : null
        )
      ),
      h(
        'section.panel.sect',
        { 'data-k': 'events' },
        h('div.ph', null, icon('clock'), t('events'), h('span.count', null, String(d.events.length))),
        d.events.length ? [h('div.tools', null, h('label', null, h('span.vh', null, t('searchEvents')), h('input', { type: 'search', 'data-q': 'e', value: r.q.e || '', placeholder: t('searchEvents'), autocomplete: 'off' }))), h('div.rowlist.events', null, ev.length ? ev.map(eventLine) : h('div.dim', null, t('noMatch')))] : h('div.bd.dim', null, t('noEvents'))
      )
    ];
  }

  // ---- the frame ------------------------------------------------------------------------------------------------------------------------
  function top() {
    return h(
      'header.top',
      { 'data-k': 'top' },
      h('a.skip', { href: '#main', 'data-skip': '1' }, t('skip')),
      h('button.icon-btn.menu-btn', { type: 'button', 'aria-label': t('menu'), 'aria-expanded': String(S.side), 'data-side': '1' }, icon('menu')),
      h('a.brand', { href: '#/' }, h('i.mark', null, icon('logo')), h('span', null, t('brand'))),
      h('div.grow'),
      SNAP ? h('span.snapnote', null, t('snapshot', when(SNAP.home.now))) : h(`div.live${st.live ? '' : '.off'}`, { role: 'status' }, h('i'), h('span', null, st.live ? t('live') : t('offline'))),
      h('div.seg', { role: 'group', 'aria-label': 'Language / اللغة' }, h('button', { type: 'button', lang: 'ar', 'aria-pressed': String(S.lang === 'ar'), 'data-lang': 'ar' }, 'عربي'), h('button', { type: 'button', lang: 'en', 'aria-pressed': String(S.lang === 'en'), 'data-lang': 'en' }, 'English')),
      h('button.icon-btn', { type: 'button', 'aria-label': t('theme'), 'data-theme-next': '1' }, icon(S.theme === 'dark' ? 'sun' : 'moon'))
    );
  }
  function side(r, projects) {
    return h(
      `nav.side${S.side ? '.open' : ''}`,
      { 'data-k': 'side', 'aria-label': t('projects') },
      h('h2', null, t('projects')),
      h(`a${r.slug ? '' : '.on'}`, { href: '#/', 'data-k': 'all' }, h('i.dot'), h('span', null, h('span.nm', null, t('all')))),
      (projects || []).map(p => {
        const [c, k] = stateOf(p);
        return h(`a${r.slug === p.slug ? '.on' : ''}`, { href: href(p.slug), 'data-k': p.slug }, h(`i.dot${c === 'q' ? '' : '.' + c}`), h('span', null, rec('span.nm', p.name || p.folder), h('span.st', null, t(k), p.stage && !p.stage.allClosed ? `${t('comma')}${stageText(p.stage)}` : '')));
      })
    );
  }
  function banners() {
    const hd = SNAP ? SNAP.home : st.homeMeta,
      out = [];
    if (hd && hd.upgrading) out.push(h('p.banner', { 'data-k': 'up' }, t('upgrading', hd.upgrading.target)));
    if (hd && hd.replaced) out.push(h('p.banner', { 'data-k': 'rep' }, t('replaced', hd.replaced, hd.version || '?')));
    if (st.error) out.push(h('p.banner.err', { 'data-k': 'err', role: 'alert' }, st.error, st.data ? ' ' + t('lastRead') : ''));
    return out;
  }
  const notFound = () => h('div.panel.notfound', { 'data-k': 'nf' }, h('h1', null, t('notFound')), h('p.dim', null, t('notFoundSub')), h('a.btn', { href: '#/' }, t('goHome')));
  /** The element whose place on the screen is kept across a redraw: what has the focus, else the first keyed thing in view. */
  function anchor() {
    const a = document.activeElement;
    if (a && a !== document.body && app.contains(a) && a.getClientRects().length) return a;
    let best = null;
    for (const el of app.querySelectorAll('main [data-k]')) {
      const b = el.getBoundingClientRect();
      if (b.height > 0 && b.bottom > 60) {
        best = el;
        if (b.top >= 56) break;
      }
    }
    return best;
  }
  function draw() {
    const r = parse(),
      d = st.loadedFor === pathOf(r) ? st.data : null;
    document.documentElement.lang = S.lang;
    document.documentElement.dir = S.lang === 'ar' ? 'rtl' : 'ltr';
    document.documentElement.dataset.theme = S.theme;
    if (d && Array.isArray(d.projects)) st.homeMeta = d;
    let body;
    if (r.bad || (st.missing && st.loadedFor === pathOf(r))) body = [notFound()];
    else if (!d) body = [st.error ? null : h('p.dim', { 'data-k': 'wait' }, t('reading'))];
    else if (r.task) body = task(d, r);
    else if (r.plan) body = plan(d, r);
    else if (r.slug) body = project(d, r);
    else body = home(d);
    const wide = !!r.plan,
      list = SNAP ? SNAP.home.projects : st.homeMeta ? st.homeMeta.projects : null,
      next = h('div', { id: 'app' }, top(), h(`div.shell${wide ? '.wide' : ''}`, { 'data-k': 'shell' }, !wide || S.side ? side(r, list) : null, h('main', { id: 'main', tabindex: '-1', 'data-k': 'main' }, banners(), body)));
    // The page never grows shorter under the reader, and what he looks at stays where it is: a filter or an update that adds or removes
    // rows above or below does not move the view.
    const a = anchor(),
      top0 = a ? a.getBoundingClientRect().top : 0,
      y0 = window.scrollY;
    app.style.minHeight = `${y0 + window.innerHeight}px`;
    morph(app, next);
    app.style.minHeight = `${y0 + window.innerHeight}px`;
    if (a && a.isConnected && a.getClientRects().length) {
      const dy = a.getBoundingClientRect().top - top0;
      if (Math.abs(dy) > 0.5) window.scrollBy(0, dy);
    } else if (window.scrollY !== y0) window.scrollTo(0, y0);
    document.title = `${(d && (d.name || (d.plan && d.plan.title) || d.id)) || t('all')} | ${t('brand')}`;
  }

  // ---- what the owner does on the page: follow a link, open a part, filter, copy words, change the look. Nothing is sent anywhere. -------
  const save = (k, v) => {
    try {
      localStorage.setItem('director-view-' + k, v);
    } catch {}
  };
  let typing = null;
  document.addEventListener('input', e => {
    const k = e.target.dataset && e.target.dataset.q;
    if (!k) return;
    clearTimeout(typing);
    typing = setTimeout(() => setQ(k, e.target.value), 120);
  });
  function closePanel() {
    const sel = parse().q.sel;
    if (!sel) return false;
    setQ('sel', '');
    const back = [...app.querySelectorAll('[data-step]')].find(x => x.dataset.step === sel);
    if (back) back.focus({ preventScroll: true });
    return true;
  }
  document.addEventListener('click', e => {
    const el = e.target.closest('[data-need],[data-copy],[data-task],[data-step],[data-close],[data-set],[data-lang],[data-theme-next],[data-side],[data-skip]');
    if (!el) {
      if (S.side && e.target.closest('.side a')) S.side = false;
      return;
    }
    const ds = el.dataset;
    if (ds.skip) {
      e.preventDefault();
      const m = document.getElementById('main');
      if (m) m.focus();
      return;
    }
    if (ds.copy !== undefined) {
      const done = () => {
        el.textContent = t('copied');
        setTimeout(draw, 1500);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ds.copy).then(done, done);
      else done();
      return;
    }
    if (ds.close) return void closePanel();
    if (ds.step) return setQ('sel', parse().q.sel === ds.step ? '' : ds.step);
    if (ds.set) return setQ(ds.set, ds.v);
    if (ds.need) S.needs.has(ds.need) ? S.needs.delete(ds.need) : S.needs.add(ds.need);
    else if (ds.task) {
      const r = parse(),
        open = el.getAttribute('aria-expanded') === 'true';
      S.tasks.set(`${planKey(r)}/${ds.task}`, !open);
      if (open && (r.q.sel || '').split('~')[0] === ds.task) return setQ('sel', '');
    } else if (ds.lang) save('lang', (S.lang = ds.lang));
    else if (ds.themeNext) save('theme', (S.theme = S.theme === 'dark' ? 'light' : 'dark'));
    else if (ds.side) S.side = !S.side;
    draw();
  });
  // The keyboard: a task's row is one stop; the arrows go into its steps and between them; Escape closes the panel and gives the focus back.
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape') {
      if (S.side) {
        S.side = false;
        return draw();
      }
      return void closePanel();
    }
    const row = e.target.closest && e.target.closest('.task');
    if (!row || !['ArrowLeft', 'ArrowRight', 'ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const steps = [...row.querySelectorAll('.step')],
      at = steps.indexOf(e.target.closest('.step')),
      head = row.querySelector('.thead'),
      fwd = e.key === 'ArrowDown' || e.key === (document.documentElement.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
    if (!steps.length) return;
    e.preventDefault();
    const next = e.key === 'Home' ? steps[0] : e.key === 'End' ? steps[steps.length - 1] : fwd ? steps[at + 1] : at <= 0 ? head : steps[at - 1];
    if (next) next.focus();
  });
  window.addEventListener('hashchange', () => {
    const before = st.loadedFor,
      to = pathOf(parse());
    if (to !== before) {
      S.side = false;
      app.style.minHeight = '';
    }
    load().then(() => {
      if (to !== before) window.scrollTo(0, 0);
    });
  });
  // Clocks of what runs now: once a second, the text only.
  setInterval(() => {
    for (const el of document.querySelectorAll('[data-clock]')) {
      const v = clockOf(now() - Number(el.dataset.clock));
      if (el.textContent !== v) el.textContent = v;
    }
  }, 1000);
  if (!SNAP) {
    // The server says when a record changed; the page then reads again what it shows and redraws in place.
    const es = new EventSource('/api/events');
    es.onmessage = () => {
      st.live = true;
      load();
      // The list of projects beside a project's own screen: read with it, and drawn when it arrives.
      if (parse().slug)
        fetch('/api/home', { cache: 'no-store' })
          .then(x => (x.ok ? x.json() : null))
          .then(
            d => {
              if (d && Array.isArray(d.projects)) {
                st.homeMeta = d;
                draw();
              }
            },
            () => {}
          );
    };
    es.onerror = () => {
      st.live = false;
      draw();
    };
    setInterval(draw, 30000);
  }
  load();
})();
