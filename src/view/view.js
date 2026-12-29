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
      exit: 'مخرج المحرك',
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
      idleSub: 'الخطوة للمدير، وقد يكون ينتظر ردّك في المحادثة',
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
      relayStuck: 'المتابعة التلقائية لا تصل إلى T3: افتحه، وإن كان معلّقًا فأعد تشغيله',
      relayOk: 'المتابعة التلقائية حيّة',
      relayOkSession: 'المتابعة التلقائية حيّة من جلسة المدير، وتنتهي معها',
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
      blocking_1: 'ملاحظة مانعة واحدة',
      blocking_2: 'ملاحظتان مانعتان',
      blocking_n: '{0} ملاحظات مانعة',
      blocking_m: '{0} ملاحظة مانعة',
      accepted: 'قبلتها',
      waited: 'انتظرتك',
      waitedFor: 'انتظرتك {0}',
      since: 'من {0}',
      noEnd: 'لا نهاية مسجّلة',
      blind: 'بلا متابعة',
      notStarted: 'لم تبدأ بعد',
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
      direction: 'توجيه المدير',
      prompt: 'نص الطلب، أوله',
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
      f_open: 'مفتوحة',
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
      risk_other: 'بلا خطر أمني أو على البيانات',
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
      outsidePlan: 'خارج ما توقعته الخطة',
      unreported: 'تغيّر ولم يذكره أي تقرير',
      notChanged: 'ذكره التقرير ولم يتغيّر',
      allFiles: 'كل الملفات',
      noFiles: 'لا ملفات مسجّلة بعد',
      roundsTitle: 'الجولات',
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
      unread_1: 'مشروع واحد لم يُقرأ، وقد ينتظرك شيء فيه',
      unread_2: 'مشروعان لم يُقرآ، وقد ينتظرك شيء فيهما',
      unread_n: '{0} مشاريع لم تُقرأ، وقد ينتظرك شيء فيها',
      unread_m: '{0} مشروعًا لم تُقرأ، وقد ينتظرك شيء فيها',
      copyHow: 'لم يُنسخ: النص محدّد، انسخه بيدك',
      tasks_1: 'مهمة واحدة',
      tasks_2: 'مهمتان',
      tasks_n: '{0} مهام',
      tasks_m: '{0} مهمة',
      runs_1: 'تشغيل واحد',
      runs_2: 'تشغيلان',
      runs_n: '{0} تشغيلات',
      runs_m: '{0} تشغيلًا',
      files_1: 'ملف واحد',
      files_2: 'ملفان',
      files_n: '{0} ملفات',
      files_m: '{0} ملفًا',
      chars_1: 'حرف واحد',
      chars_2: 'حرفان',
      chars_n: '{0} أحرف',
      chars_m: '{0} حرفًا',
      acceptedN_1: 'واحدة مقبولة بملاحظة',
      acceptedN_2: 'اثنتان مقبولتان بملاحظة',
      acceptedN_n: '{0} مقبولة بملاحظة',
      acceptedN_m: '{0} مقبولة بملاحظة',
      droppedN_1: 'واحدة ملغاة',
      droppedN_2: 'اثنتان ملغاتان',
      droppedN_n: '{0} ملغاة',
      droppedN_m: '{0} ملغاة',
      more_1: 'وواحد غيره',
      more_2: 'واثنان غيرهما',
      more_n: 'و{0} غيرها',
      more_m: 'و{0} غيرها',
      repairsUsed: 'الإصلاحات: {0} من {1} مسموحة',
      repairsOver: 'الإصلاحات: استُنفدت المسموحة كلها ({0})، ثم فشلت مرة أخرى فتوقفت',
      leftOutOf: 'حُذف من العرض {0}',
      changedLastN: 'في آخر تنفيذ: {0}. ما تغيّر منذ أول إرسال غير مسجّل في هذا الإصدار.',
      changedAllN: 'منذ أول إرسال: {0}',
      runTimeOf: 'زمن التشغيل {0}',
      r_settled: 'حسمه المالك',
      r_settled_finished: 'حُسم على أنه انتهى',
      r_settled_stopped: 'حُسم على أنه توقف',
      'r_settled_not-delivered': 'حُسم على أنه لم يصل',
      r_noVerdict: 'بلا حكم',
      whyStopped: 'سبب التوقف',
      noVerdictWhy: 'المراجع لم يحكم في هذه الجولة: {0}',
      noVerdictSettled: 'لا حكم في هذه الجولة: حسمها المالك',
      noVerdictNone: 'لا نتيجة مسجّلة لهذا التشغيل',
      notKeptText: 'نص هذه النتيجة غير مسجّل (السجلات قبل 0.14 تحفظ نص آخر جولة فقط)',
      st_mandate: 'التفويض',
      acceptedMandate: 'قُبلت بالتفويض',
      reasonOnRecord: 'السبب المسجّل',
      acceptedNoteMandate: 'قُبلت بالتفويض {0} وملاحظة المراجع قائمة',
      'ver_mandate-accepted': 'قبول بالتفويض',
      c_decider: 'بانتظار قرار التفويض',
      dec_plan_wanted: 'خطة تنتظر قرار التفويض',
      dec_plan_deciding: 'الخطة عند المقرِّر الآن',
      dec_plan_back: 'عادت الخطة إلى المدير بقرار التفويض',
      dec_plan_passed: 'أجاز التفويض الخطة، والموافقة تُسجَّل',
      dec_amendment_wanted: 'إضافة تنتظر قرار التفويض',
      dec_amendment_deciding: 'الإضافة عند المقرِّر الآن',
      dec_amendment_back: 'عادت الإضافة إلى المدير بقرار التفويض',
      dec_amendment_passed: 'أجاز التفويض الإضافة، والموافقة تُسجَّل',
      decSub: 'لا تنتظر موافقتك: يقرّرها التفويض',
      deciderReads: 'المقرِّر يقرأ الخطة',
      decider: 'المقرِّر',
      roleOther: 'وكيل آخر',
      crit_in_stage: 'تخدم المرحلة الحالية',
      crit_reversible: 'يمكن التراجع عنها',
      crit_checked: 'عملها تحكم عليه فحوص محمية',
      crit_no_open_danger: 'لا خطر مفتوح قبلها',
      crit_as_agreed: 'لا تغيّر ما اتُّفق عليه',
      crit_other: 'شرط آخر',
      dec_ownerApproved: 'وافق المالك',
      dec_ownerRefused: 'لم يوافق المالك',
      pr_open: 'مفتوح',
      pr_closed: 'أُغلق دون دمج',
      pr_merged: 'دُمج',
      acc_auto: 'يعمل دون سؤال داخل عزله',
      'acc_auto-accept-edits': 'يعدّل الملفات دون سؤال ويسأل عن غيرها',
      'acc_approval-required': 'يسأل قبل كل فعل',
      acc_other: 'صلاحية لا تعرفها هذه الصفحة',
      s_other: 'حالة لا تعرفها هذه الصفحة',
      p_other: 'حالة لا تعرفها هذه الصفحة',
      m_other: 'حالة لا تعرفها هذه الصفحة',
      ver_other: 'طريقة لا تعرفها هذه الصفحة',
      res_other: 'على وجه آخر',
      k_decide: 'للقرار',
      ev_other: 'حدث لا تعرف هذه الصفحة اسمه',
      ev_bound: 'رُبط السجل بالمشروع',
      ev_delivery_adopted: 'ضُمّت تثبيتات موجودة إلى التسليم',
      ev_delivery_branch_created: 'أُنشئ فرع التسليم',
      ev_delivery_pr_adopted: 'ضُمّ طلب دمج موجود',
      ev_delivery_pr_body_not_updated: 'لم يُحدَّث وصف طلب الدمج',
      ev_delivery_pr_merged_foreign: 'دُمج طلب الدمج من خارج المحرك',
      ev_delivery_pr_not_read: 'تعذّرت قراءة طلب الدمج',
      ev_delivery_pr_opened: 'فُتح طلب الدمج',
      ev_delivery_pr_replaced: 'استُبدل طلب الدمج بآخر',
      ev_delivery_pushed: 'دُفع الفرع إلى المستودع البعيد',
      ev_delivery_released: 'أُعيدت المهام التي أوقفها التسليم',
      ev_delivery_unknown: 'أُرسل طلب ولم يثبت وصوله بعد',
      ev_dispatch_not_sent: 'لم يُرسل الطلب',
      ev_draft_plan_replaced: 'استُبدلت مسودة خطة بأخرى',
      ev_git_init: 'أُنشئ مستودع Git للمشروع',
      ev_git_init_started: 'بدأ إنشاء مستودع Git',
      ev_home_recorded: 'سُجّل مجلد المدير',
      ev_main_plan_approved: 'وافق المالك على الخطة الرئيسية',
      ev_main_plan_prepared: 'عُرضت خطة رئيسية',
      ev_main_plan_withdrawn: 'سُحبت مسودة الخطة الرئيسية',
      ev_manager_changed: 'تغيّرت جلسة المدير',
      ev_manager_idle: 'لا شيء يعمل، والمدير قد يكون ينتظر ردّك',
      ev_map_entry_forgotten: 'حُذفت ملاحظة من خريطة المشروع',
      ev_map_entry_removed: 'أُزيلت ملاحظة من خريطة المشروع',
      ev_map_offer_dropped: 'لم تُقبل ملاحظات عُرضت للخريطة',
      ev_map_offer_not_confirmed: 'لم تتأكد ملاحظة عُرضت للخريطة',
      ev_map_offer_rejected: 'رفض المراجع ملاحظة عُرضت للخريطة',
      ev_map_wrong_not_applied: 'قال المراجع إن ملاحظة في الخريطة خاطئة، ولم تُطبَّق',
      ev_notification_superseded: 'تنبيه أُلغي بما جاء بعده',
      ev_notification_undelivered: 'تنبيه لم يصل إلى المدير',
      ev_owner_notice_withdrawn: 'سُحب تنبيه للمالك لأن سببه زال',
      ev_owner_notify_changed: 'غيّر المالك طريقة تنبيهه',
      ev_owner_notify_failed: 'فشل تنبيه المالك',
      ev_paused: 'أوقف المالك الخطة مؤقتًا',
      ev_protected_changed_observed: 'لوحظ تغيّر في ملف محمي',
      ev_rehomed: 'ثُبّت مجلد المدير من جديد',
      ev_relay_died: 'وُجدت المتابعة التلقائية ميتة',
      ev_relay_error: 'خطأ في المتابعة التلقائية',
      ev_relay_recovered: 'عادت المتابعة التلقائية تعمل',
      ev_relay_launchd: 'شُغّلت المتابعة التلقائية من النظام',
      ev_resumed: 'استأنف المالك الخطة',
      ev_review_rejected: 'رفض المحرك ردّ المراجع',
      ev_review_unstructured: 'ردّ المراجع ليس بالصيغة المطلوبة',
      ev_revoked: 'سحب المالك موافقته',
      ev_runs_short_ended: 'انتهى نقص التشغيلات',
      ev_runs_short_held: 'وقفت الخطة: التشغيلات الباقية لا تكفي',
      ev_runs_spend_chosen: 'اختار المالك صرف التشغيلات الباقية',
      ev_session_model_changed: 'تغيّر موديل جلسة',
      ev_session_registered: 'سُجّلت جلسة',
      ev_session_retired: 'أُخرجت جلسة من العمل',
      ev_stage_closed: 'أُقفلت مرحلة',
      ev_stage_out_of_order: 'أذن المالك بخطة خارج ترتيب المراحل',
      ev_team_not_carried_over: 'فريق الخطة السابقة لم ينتقل إلى هذه',
      ev_team_not_recoverable: 'تعذّر استرجاع فريق الخطة',
      ev_team_task_choices_dropped: 'سقطت اختيارات الفريق الخاصة بمهام',
      ev_team_carried_over: 'انتقل الفريق إلى الخطة التالية',
      ev_unrecognized_status: 'T3 عرض حالة لا يعرفها المحرك',
      ev_workspace_authorized: 'أذن المالك بمجلد العمل',
      ev_decision_taken: 'اتُّخذ قرار بالتفويض',
      ev_decision_asked: 'سُئل المقرِّر',
      ev_decision_run_failed: 'انتهى تشغيل المقرِّر بلا حكم',
      ev_decision_undone: 'تراجع المحرك عن قرار بالتفويض',
      ev_mandate_granted: 'منح المالك التفويض',
      ev_mandate_knows: 'قبل المالك ملاحظة واستمر التفويض على علم بها',
      ev_mandate_allows: 'سمح المالك بشيء مسبقًا تحت التفويض',
      ev_mandate_allow_withdrawn: 'سحب المالك شيئًا سمح به مسبقًا',
      ev_mandate_shadow: 'بدأ المالك تجربة التفويض',
      ev_mandate_suspended: 'عُلّق التفويض',
      ev_mandate_resumed: 'عاد التفويض',
      ev_mandate_revoked: 'سحب المالك التفويض',
      ev_mandate_ended: 'انتهى التفويض',
      evWhy: 'السبب: {0}',
      ev_plan_approved_mandate: 'أُجيزت الخطة بالتفويض',
      ev_owner_accepted_findings_mandate: 'قُبلت المهمة بالتفويض وملاحظة المراجع قائمة',
      ev_stage_closed_mandate: 'أُقفلت مرحلة بفحوصها تحت التفويض',
      acceptedShort: 'قُبلت',
      tasksOf_1: '{1} من مهمة واحدة',
      tasksOf_2: '{1} من مهمتين',
      tasksOf_n: '{1} من {0} مهام',
      tasksOf_m: '{1} من {0} مهمة',
      runsOf_1: '{1} من تشغيل واحد',
      runsOf_2: '{1} من تشغيلين',
      runsOf_n: '{1} من {0} تشغيلات',
      runsOf_m: '{1} من {0} تشغيلًا',
      verifiedOf_1: '{1} مثبتة من مهمة واحدة',
      verifiedOf_2: '{1} مثبتة من مهمتين',
      verifiedOf_n: '{1} مثبتة من {0} مهام',
      verifiedOf_m: '{1} مثبتة من {0} مهمة',
      ev_list_decided: 'قرّر المالك في بند من قائمته',
      ev_owner_letter: 'أُرسلت إلى المالك رسالة واحدة بما ينتظره',
      ev_question_answered: 'أجاب المالك سؤالًا',
      ev_question_asked: 'سُجّل سؤال للمالك',
      ev_stage_exit_checked: 'شُغّلت فحوص نهاية المرحلة',
      ev_stage_exit_interrupted: 'انقطعت فحوص نهاية المرحلة',
      ev_stage_exit_unsure: 'فحوص نهاية المرحلة لم تحكم بشيء',
      ev_task_held: 'حُجزت المهمة لقرار المالك',
      ev_tasks_dropped: 'خرجت مهام من الخطة بقرار المالك',
      ev_work_kept_aside: 'حُفظ عمل المهمة خارج الفرع',
      ev_work_put_back: 'أُعيد عمل المهمة إلى المشروع',
      s_held: 'محجوزة لقرارك',
      s_taking: 'أخذتَها، وعملها يعود',
      s_dropped: 'خارج الخطة بقرارك',
      mandateBadge: 'تفويض: {0}',
      m_activeLong: 'العمل يمضي دونك',
      away: 'منذ آخر ما قلته',
      awaySaid: '{0}، {1}: ',
      awayNone: 'لا كلام مسجّل لك في هذا السجل',
      awayNothing: 'لم يمضِ شيء منذها',
      aw_plans_1: 'خطة واحدة أُجيزت بالتفويض',
      aw_plans_2: 'خطتان أُجيزتا بالتفويض',
      aw_plans_n: '{0} خطط أُجيزت بالتفويض',
      aw_plans_m: '{0} خطة أُجيزت بالتفويض',
      aw_adds_1: 'إضافة مهام واحدة أُجيزت',
      aw_adds_2: 'إضافتا مهام أُجيزتا',
      aw_adds_n: '{0} إضافات مهام أُجيزت',
      aw_adds_m: '{0} إضافة مهام أُجيزت',
      aw_tasks_1: 'مهمة واحدة ثُبّتت',
      aw_tasks_2: 'مهمتان ثُبّتتا',
      aw_tasks_n: '{0} مهام ثُبّتت',
      aw_tasks_m: '{0} مهمة ثُبّتت',
      aw_stages_1: 'مرحلة واحدة أُقفلت بفحوصها',
      aw_stages_2: 'مرحلتان أُقفلتا بفحوصهما',
      aw_stages_n: '{0} مراحل أُقفلت بفحوصها',
      aw_stages_m: '{0} مرحلة أُقفلت بفحوصها',
      aw_aside_1: 'مهمة واحدة وُضعت جانبًا لمراجعتك',
      aw_aside_2: 'مهمتان وُضعتا جانبًا لمراجعتك',
      aw_aside_n: '{0} مهام وُضعت جانبًا لمراجعتك',
      aw_aside_m: '{0} مهمة وُضعت جانبًا لمراجعتك',
      aw_held_1: 'مهمة واحدة حُجزت لقرارك',
      aw_held_2: 'مهمتان حُجزتا لقرارك',
      aw_held_n: '{0} مهام حُجزت لقرارك',
      aw_held_m: '{0} مهمة حُجزت لقرارك',
      aw_waits_1: 'وأمر واحد ينتظرك الآن',
      aw_waits_2: 'وأمران ينتظرانك الآن',
      aw_waits_n: 'و{0} أمور تنتظرك الآن',
      aw_waits_m: 'و{0} أمرًا ينتظرك الآن',
      aw_nowaits: 'ولا شيء ينتظرك الآن',
      decidedWithout: 'ما تقرَّر دونك',
      dw_plan: 'خطة أجازها التفويض',
      dw_added: 'إضافة مهام أجازها التفويض',
      dw_stage: 'مرحلة أقفلها المحرّك بفحوصها',
      dw_usable: 'تقدر تستخدم الآن',
      dw_on: 'على {0}',
      fiveConditions: 'الشروط الخمسة',
      whatWasRead: 'ما قُرئ',
      otherDecisions: 'قرارات لم تُجِز',
      dec_hidden: 'مسجَّل، ويُعرض بعد أن تجيب أنت',
      dec_none: 'المقرِّر لم يحكم',
      rl_held: 'محجوزة: تنتظر قرارك',
      rl_look: 'للمراجعة متى شئت',
      rl_openFix: 'قررتَ إصلاحها ولم تأخذها مهمة بعد',
      rl_fixedBy: 'تُصلَح في المهمة {0}',
      rl_taken: 'أخذتَها كما هي',
      rl_leftOut: 'تُركت خارج الخطة',
      rl_sayOne: 'قل للمدير أحدهما',
      rl_failedChecks: 'فحوصها الآلية لا تنجح',
      rl_failedReview: 'ملاحظة المراجع قائمة',
      decisionRow: 'قرار التفويض',
      st_decide: 'المقرِّر',
      r_decided_go: 'أجاز الخطة',
      r_decided_back: 'أعادها إلى المدير',
      r_decided_owner: 'القرار للمالك',
      r_decided_hidden: 'مسجَّل',
      r_no_judgement: 'بلا حكم',
      whyNoJudgement: 'لماذا لم يحكم',
      onAdded: 'عن مهام أُضيفت',
      byCodeOnly: 'حسمه الكود دون تشغيل المقرِّر',
      sc_passed: 'فحوص نهاية المرحلة {0} ناجحة على {1}',
      sc_failed: 'فحوص نهاية المرحلة {0} لم تنجح على {1}: {2}',
      sc_round: 'الجولة {0} من 3',
      sc_needsPlan: 'المرحلة تحتاج خطة أخرى',
      sc_unsure: 'فحوص نهاية المرحلة {0} لم تحكم بشيء بعد؛ المحاولة {1}',
      sc_cannot: 'فحوص نهاية المرحلة {0} لا تُشغَّل الآن',
      retryAtSaid: 'تعود حصة المقرِّر {0}',
      entryOf: 'بند القائمة {0}',
      answersEntry: 'تصلح {0}',
      asideNote: 'وُضعت جانبًا بالتفويض بعد كل إصلاحاتها: عملها على الفرع وفحوصها ناجحة، وملاحظة المراجع في قائمتك',
      shadowAgreed: 'في التجربة: وافق المقرِّر رأيك في {0} من {1}',
      shadowWaiting: 'بلا جواب منك بعد: {0}',
      underIt: 'مضى تحته: {0}',
      ownerWords: 'كلماتك',
      mb_active: 'ساري',
      mb_shadow: 'تجربة',
      mb_suspended: 'معلّق',
      mb_revoked: 'مسحوب',
      mb_ended: 'انتهى',
      mb_other: 'غير معروف',
      s_aside: 'وُضعت جانبًا بالتفويض',
      stageN: 'المرحلة {0}',
      dec_plan_stuck: 'أجاز التفويض الخطة، ولم يمكن اعتمادها بعد',
      dec_amendment_stuck: 'أجاز التفويض الإضافة، ولم يمكن اعتمادها بعد',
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
      exit: 'The engine’s way out',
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
      idleSub: 'The manager’s move; it may be waiting for your reply in the chat',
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
      relayStuck: 'The relay cannot reach T3: open T3, and restart it if it hangs',
      relayOk: 'Relay alive',
      relayOkSession: 'Relay alive from the manager’s session, and it ends with it',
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
      st_answer: 'After the answer',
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
      blocking_1: '1 blocking finding',
      blocking_2: '2 blocking findings',
      blocking_n: '{0} blocking findings',
      blocking_m: '{0} blocking findings',
      accepted: 'Accepted',
      waited: 'Waited',
      waitedFor: 'Waited {0}',
      since: 'since {0}',
      noEnd: 'No end on record',
      blind: 'Unwatched',
      notStarted: 'Not started yet',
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
      direction: 'Manager’s direction',
      prompt: 'Prompt, its start',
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
      f_open: 'Open',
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
      risk_other: 'No security or data risk',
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
      outsidePlan: 'Outside what the plan expected',
      unreported: 'Changed, and named by no report',
      notChanged: 'Named by the report, and not changed',
      allFiles: 'All files',
      noFiles: 'No files on record yet',
      roundsTitle: 'Rounds',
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
      unread_1: '1 project could not be read, and something may wait for you there',
      unread_2: '2 projects could not be read, and something may wait for you there',
      unread_n: '{0} projects could not be read, and something may wait for you there',
      unread_m: '{0} projects could not be read, and something may wait for you there',
      copyHow: 'Not copied: the text is selected, copy it yourself',
      tasks_1: '1 task',
      tasks_2: '2 tasks',
      tasks_n: '{0} tasks',
      tasks_m: '{0} tasks',
      runs_1: '1 run',
      runs_2: '2 runs',
      runs_n: '{0} runs',
      runs_m: '{0} runs',
      files_1: '1 file',
      files_2: '2 files',
      files_n: '{0} files',
      files_m: '{0} files',
      chars_1: '1 character',
      chars_2: '2 characters',
      chars_n: '{0} characters',
      chars_m: '{0} characters',
      acceptedN_1: '1 accepted with a finding',
      acceptedN_2: '2 accepted with a finding',
      acceptedN_n: '{0} accepted with a finding',
      acceptedN_m: '{0} accepted with a finding',
      droppedN_1: '1 abandoned',
      droppedN_2: '2 abandoned',
      droppedN_n: '{0} abandoned',
      droppedN_m: '{0} abandoned',
      more_1: 'and 1 more',
      more_2: 'and 2 more',
      more_n: 'and {0} more',
      more_m: 'and {0} more',
      repairsUsed: '{0} repairs used, {1} allowed',
      repairsOver: 'All {0} repairs allowed were used, and it failed once more: that is what stopped it',
      leftOutOf: '{0} left out',
      changedLastN: 'In the last execution: {0}. What changed since the first send is not recorded by this version.',
      changedAllN: 'Since the first send: {0}',
      runTimeOf: '{0} run time',
      r_settled: 'Settled by the owner',
      r_settled_finished: 'Settled as finished',
      r_settled_stopped: 'Settled as stopped',
      'r_settled_not-delivered': 'Settled as not delivered',
      r_noVerdict: 'No verdict',
      whyStopped: 'Why it stopped',
      noVerdictWhy: 'The reviewer gave no verdict in this round: {0}',
      noVerdictSettled: 'No verdict in this round: the owner settled it',
      noVerdictNone: 'No result is on record for this run',
      notKeptText: 'The text of this result is not on record (records before 0.14 keep the last round’s text only)',
      st_mandate: 'Mandate',
      acceptedMandate: 'Set aside by the mandate',
      reasonOnRecord: 'Reason on record',
      acceptedNoteMandate: 'Accepted under the mandate {0}, with the reviewer’s finding standing',
      'ver_mandate-accepted': 'accepted under the mandate',
      c_decider: 'Waiting for the mandate’s decision',
      dec_plan_wanted: 'A plan waits for the mandate’s decision',
      dec_plan_deciding: 'The plan is with the decider now',
      dec_plan_back: 'The plan went back to the manager by the mandate’s decision',
      dec_plan_passed: 'The mandate passed the plan; the approval is being recorded',
      dec_amendment_wanted: 'An addition waits for the mandate’s decision',
      dec_amendment_deciding: 'The addition is with the decider now',
      dec_amendment_back: 'The addition went back to the manager by the mandate’s decision',
      dec_amendment_passed: 'The mandate passed the addition; the approval is being recorded',
      decSub: 'It does not wait for your approval: the mandate decides it',
      deciderReads: 'The decider is reading the plan',
      decider: 'Decider',
      roleOther: 'Another agent',
      crit_in_stage: 'Serves the current stage',
      crit_reversible: 'Can be undone',
      crit_checked: 'Its work is judged by protected checks',
      crit_no_open_danger: 'No open danger stands before it',
      crit_as_agreed: 'Changes nothing that was agreed',
      crit_other: 'Another condition',
      dec_ownerApproved: 'the owner approved',
      dec_ownerRefused: 'the owner did not approve',
      pr_open: 'open',
      pr_closed: 'closed without merging',
      pr_merged: 'merged',
      acc_auto: 'works without asking, inside its isolation',
      'acc_auto-accept-edits': 'edits files without asking, asks for the rest',
      'acc_approval-required': 'asks before every act',
      acc_other: 'an access this page does not know',
      s_other: 'A state this page does not know',
      p_other: 'A state this page does not know',
      m_other: 'a state this page does not know',
      ver_other: 'a way this page does not know',
      res_other: 'another way',
      k_decide: 'to decide',
      ev_other: 'An event this page has no name for',
      ev_bound: 'The record was bound to the project',
      ev_delivery_adopted: 'Existing commits were taken into the delivery',
      ev_delivery_branch_created: 'The delivery branch was created',
      ev_delivery_pr_adopted: 'An existing pull request was taken over',
      ev_delivery_pr_body_not_updated: 'The pull request’s description was not updated',
      ev_delivery_pr_merged_foreign: 'The pull request was merged outside the engine',
      ev_delivery_pr_not_read: 'The pull request could not be read',
      ev_delivery_pr_opened: 'The pull request was opened',
      ev_delivery_pr_replaced: 'The pull request was replaced by another',
      ev_delivery_pushed: 'The branch was pushed to the remote',
      ev_delivery_released: 'The tasks delivery had held were given back',
      ev_delivery_unknown: 'A request was sent and its arrival is not proven yet',
      ev_dispatch_not_sent: 'The request was not sent',
      ev_draft_plan_replaced: 'A draft plan was replaced by another',
      ev_git_init: 'A Git repository was created for the project',
      ev_git_init_started: 'Creating the Git repository started',
      ev_home_recorded: 'The manager’s folder was recorded',
      ev_main_plan_approved: 'The owner approved the main plan',
      ev_main_plan_prepared: 'A main plan was shown',
      ev_main_plan_withdrawn: 'The main plan draft was withdrawn',
      ev_manager_changed: 'The manager’s session changed',
      ev_manager_idle: 'Nothing is running; the manager may be waiting for your reply',
      ev_map_entry_forgotten: 'A note was removed from the project map',
      ev_map_entry_removed: 'A note was taken out of the project map',
      ev_map_offer_dropped: 'Notes offered for the map were not taken',
      ev_map_offer_not_confirmed: 'A note offered for the map was not confirmed',
      ev_map_offer_rejected: 'The reviewer rejected a note offered for the map',
      ev_map_wrong_not_applied: 'The reviewer called a map note wrong, and that was not applied',
      ev_notification_superseded: 'A notice was replaced by a later one',
      ev_notification_undelivered: 'A notice did not reach the manager',
      ev_owner_notice_withdrawn: 'A notice to the owner was withdrawn: its cause is gone',
      ev_owner_notify_changed: 'The owner changed how he is notified',
      ev_owner_notify_failed: 'Notifying the owner failed',
      ev_paused: 'The owner paused the plan',
      ev_protected_changed_observed: 'A change to a protected file was noted',
      ev_rehomed: 'The manager’s folder was settled again',
      ev_relay_died: 'The relay was found dead',
      ev_relay_error: 'An error in the relay',
      ev_relay_recovered: 'The relay works again',
      ev_relay_launchd: 'The relay was started by the system',
      ev_resumed: 'The owner resumed the plan',
      ev_review_rejected: 'The engine refused the reviewer’s reply',
      ev_review_unstructured: 'The reviewer’s reply was not in the required form',
      ev_revoked: 'The owner took his approval back',
      ev_runs_short_ended: 'The shortage of runs ended',
      ev_runs_short_held: 'The plan was held: the runs left cannot cover it',
      ev_runs_spend_chosen: 'The owner chose to spend the runs left',
      ev_session_model_changed: 'A session’s model changed',
      ev_session_registered: 'A session was registered',
      ev_session_retired: 'A session was retired',
      ev_stage_closed: 'A stage was closed',
      ev_stage_out_of_order: 'The owner allowed a plan out of the stages’ order',
      ev_team_not_carried_over: 'The previous plan’s team was not carried over',
      ev_team_not_recoverable: 'The plan’s team could not be recovered',
      ev_team_task_choices_dropped: 'The team choices made for single tasks were dropped',
      ev_team_carried_over: 'The team was carried over to the next plan',
      ev_unrecognized_status: 'T3 showed a status the engine does not know',
      ev_workspace_authorized: 'The owner authorized the workspace',
      ev_decision_taken: 'A decision was taken under the mandate',
      ev_decision_asked: 'The decider was asked',
      ev_decision_run_failed: 'The decider’s run ended with no judgement',
      ev_decision_undone: 'A decision under the mandate was undone',
      ev_mandate_granted: 'The owner gave the mandate',
      ev_mandate_knows: 'The owner took a finding, and the mandate goes on knowing of it',
      ev_mandate_allows: 'The owner allowed something beforehand, under the mandate',
      ev_mandate_allow_withdrawn: 'The owner took back something allowed beforehand',
      ev_mandate_shadow: 'The owner started the mandate in shadow',
      ev_mandate_suspended: 'The mandate was suspended',
      ev_mandate_resumed: 'The mandate is back',
      ev_mandate_revoked: 'The owner revoked the mandate',
      ev_mandate_ended: 'The mandate ended',
      evWhy: 'why: {0}',
      ev_plan_approved_mandate: 'The plan was passed by the mandate',
      ev_owner_accepted_findings_mandate: 'The task was set aside by the mandate, with the reviewer’s finding standing',
      ev_stage_closed_mandate: 'A stage was closed by its checks under the mandate',
      acceptedShort: 'Accepted',
      tasksOf_1: '{1} of 1 task',
      tasksOf_2: '{1} of 2 tasks',
      tasksOf_n: '{1} of {0} tasks',
      tasksOf_m: '{1} of {0} tasks',
      runsOf_1: '{1} of 1 run',
      runsOf_2: '{1} of 2 runs',
      runsOf_n: '{1} of {0} runs',
      runsOf_m: '{1} of {0} runs',
      verifiedOf_1: '{1} verified of 1 task',
      verifiedOf_2: '{1} verified of 2 tasks',
      verifiedOf_n: '{1} verified of {0} tasks',
      verifiedOf_m: '{1} verified of {0} tasks',
      ev_list_decided: 'The owner decided on an entry of his list',
      ev_owner_letter: 'One message was sent to the owner with what waits for him',
      ev_question_answered: 'The owner answered a question',
      ev_question_asked: 'A question for the owner was recorded',
      ev_stage_exit_checked: 'The stage’s exit checks were run',
      ev_stage_exit_interrupted: 'The stage’s exit checks were interrupted',
      ev_stage_exit_unsure: 'The stage’s exit checks judged nothing',
      ev_task_held: 'The task was held for the owner’s decision',
      ev_tasks_dropped: 'Tasks left the plan by the owner’s decision',
      ev_work_kept_aside: 'The task’s work was kept beside the branch',
      ev_work_put_back: 'The task’s work was put back into the project',
      s_held: 'Held for you',
      s_taking: 'Taken; its work is coming back',
      s_dropped: 'Out of the plan by your word',
      mandateBadge: 'Mandate: {0}',
      m_activeLong: 'work goes on without you',
      away: 'Since you last spoke',
      awaySaid: '{0}, {1}: ',
      awayNone: 'No words of yours are on record here',
      awayNothing: 'Nothing went on since then',
      aw_plans_1: '1 plan passed by the mandate',
      aw_plans_2: '2 plans passed by the mandate',
      aw_plans_n: '{0} plans passed by the mandate',
      aw_plans_m: '{0} plans passed by the mandate',
      aw_adds_1: '1 addition of tasks passed',
      aw_adds_2: '2 additions of tasks passed',
      aw_adds_n: '{0} additions of tasks passed',
      aw_adds_m: '{0} additions of tasks passed',
      aw_tasks_1: '1 task verified',
      aw_tasks_2: '2 tasks verified',
      aw_tasks_n: '{0} tasks verified',
      aw_tasks_m: '{0} tasks verified',
      aw_stages_1: '1 stage closed by its checks',
      aw_stages_2: '2 stages closed by their checks',
      aw_stages_n: '{0} stages closed by their checks',
      aw_stages_m: '{0} stages closed by their checks',
      aw_aside_1: '1 task set aside for you to look at',
      aw_aside_2: '2 tasks set aside for you to look at',
      aw_aside_n: '{0} tasks set aside for you to look at',
      aw_aside_m: '{0} tasks set aside for you to look at',
      aw_held_1: '1 task held for your decision',
      aw_held_2: '2 tasks held for your decision',
      aw_held_n: '{0} tasks held for your decision',
      aw_held_m: '{0} tasks held for your decision',
      aw_waits_1: 'and 1 thing waits for you now',
      aw_waits_2: 'and 2 things wait for you now',
      aw_waits_n: 'and {0} things wait for you now',
      aw_waits_m: 'and {0} things wait for you now',
      aw_nowaits: 'and nothing waits for you now',
      decidedWithout: 'What was decided without you',
      dw_plan: 'A plan the mandate passed',
      dw_added: 'Added tasks the mandate passed',
      dw_stage: 'A stage the engine closed by its checks',
      dw_usable: 'You can use now',
      dw_on: 'on {0}',
      fiveConditions: 'The five conditions',
      whatWasRead: 'what was read',
      otherDecisions: 'Decisions that did not pass',
      dec_hidden: 'On record; shown once you have answered',
      dec_none: 'The decider gave no judgement',
      rl_held: 'Held: waits for your decision',
      rl_look: 'To look at whenever you like',
      rl_openFix: 'You decided it be put right; no task has taken it up yet',
      rl_fixedBy: 'Put right in task {0}',
      rl_taken: 'You took it as it is',
      rl_leftOut: 'Left out of the plan',
      rl_sayOne: 'Say one of these to the manager',
      rl_failedChecks: 'Its machine checks do not pass',
      rl_failedReview: 'The reviewer’s finding stands',
      decisionRow: 'The mandate’s decision',
      st_decide: 'Decider',
      r_decided_go: 'Passed the plan',
      r_decided_back: 'Sent it back',
      r_decided_owner: 'The owner decides',
      r_decided_hidden: 'On record',
      r_no_judgement: 'No judgement',
      whyNoJudgement: 'Why it judged nothing',
      onAdded: 'About added tasks',
      byCodeOnly: 'Settled by code, with no run of the decider',
      sc_passed: 'The exit checks of stage {0} passed on {1}',
      sc_failed: 'The exit checks of stage {0} did not pass on {1}: {2}',
      sc_round: 'round {0} of 3',
      sc_needsPlan: 'the stage needs another plan',
      sc_unsure: 'The exit checks of stage {0} judged nothing yet; try {1}',
      sc_cannot: 'The exit checks of stage {0} cannot run now',
      retryAtSaid: 'The decider’s allowance returns {0}',
      entryOf: 'List entry {0}',
      answersEntry: 'Puts {0} right',
      asideNote: 'Set aside by the mandate after all its repairs: its work is on the branch, its checks pass, and the reviewer’s finding is on your list',
      shadowAgreed: 'In shadow: the decider said what you said in {0} of {1}',
      shadowWaiting: 'not answered by you yet: {0}',
      underIt: 'Went on under it: {0}',
      ownerWords: 'Your words',
      mb_active: 'active',
      mb_shadow: 'shadow',
      mb_suspended: 'suspended',
      mb_revoked: 'revoked',
      mb_ended: 'ended',
      mb_other: 'unknown',
      s_aside: 'Set aside by the mandate',
      stageN: 'stage {0}',
      dec_plan_stuck: 'The mandate passed the plan; its approval cannot be made yet',
      dec_amendment_stuck: 'The mandate passed the addition; its approval cannot be made yet',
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
  const S = { lang: pref('lang', ['ar', 'en'], 'ar'), theme: pref('theme', ['dark', 'light'], 'dark'), side: false, needs: new Set(), tasks: new Map(), copied: null, notCopied: null };
  const st = { data: null, error: null, missing: false, live: !SNAP, offset: 0, loadedFor: null, seq: 0, detail: new Map(), asking: new Set(), homeMeta: null };

  // ---- words, times, small tools ------------------------------------------------------------------------------------------------------
  const word = k => (Object.prototype.hasOwnProperty.call(WORDS[S.lang], k) ? WORDS[S.lang][k] : undefined);
  const t = (k, ...a) => {
    const s = word(k);
    return s === undefined ? k : s.replace(/\{(\d)\}/g, (_m, i) => String(a[i] ?? ''));
  };
  /** A word of ours for a value of the record (a state, a role, an event type); the value itself when we have no word for it. */
  const tv = (prefix, v) => word(prefix + v) ?? word(prefix + 'other') ?? '';
  /**
   * A counted noun, as Arabic counts: one, two, a few (3 to 10, and the same in every hundred), many; English has the same four keys.
   * `shown` is the number as it is written when that is not the plain number (1,234).
   */
  const tn = (k, n, shown, ...more) => t(`${k}_${n === 1 ? 1 : n === 2 ? 2 : n === 0 || (n % 100 >= 3 && n % 100 <= 10) ? 'n' : 'm'}`, shown ?? n, ...more);
  const roleWord = r => (r === 'executor' || r === 'reviewer' || r === 'decider' ? t(r) : t('roleOther'));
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
  /**
   * A text of ours: it takes the direction of the page. In Arabic an id, a number or a command inside it is set apart, so that it reads
   * left to right where it stands and the sentence around it stays right to left (a sentence that begins with T3 is still an Arabic one).
   */
  const LATIN = /(?:\.\/|--?)?[A-Za-z0-9](?:[\x20-\x7E…]*[A-Za-z0-9"])?/g;
  function ours(text) {
    if (S.lang !== 'ar') return String(text ?? '');
    // The engine's own Arabic writes "then" as an arrow to the right; in a line that runs right to left it points the other way.
    const v = String(text ?? '').replace(/→/g, '←');
    const out = [];
    let at = 0;
    for (const m of v.matchAll(LATIN)) {
      if (m.index > at) out.push(v.slice(at, m.index));
      // "5 (R)" is one piece with its closing bracket: left outside, the bracket stands on the wrong side.
      let piece = m[0];
      for (const [o, c] of ['()', '[]'])
        while (v[m.index + piece.length] === c && piece.split(o).length > piece.split(c).length) piece += c;
      out.push(h(piece.length <= 28 ? 'bdi.nw' : 'bdi', { dir: 'ltr' }, piece));
      at = m.index + piece.length;
    }
    if (at < v.length) out.push(v.slice(at));
    return out;
  }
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
    if (!r.plan || P.project.state !== 'ok') return P.project;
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
  /** A project that could not be read: its answer holds the problem, whatever address was asked. */
  const unread = d => !!d && !!d.problem && typeof d.folder === 'string' && d.state !== 'ok';
  const fits = (r, d) => !!d && ((!!r.slug && unread(d)) || (r.task ? Array.isArray(d.rounds) : r.plan ? !!d.plan && Array.isArray(d.tasks) : r.slug ? typeof d.state === 'string' : Array.isArray(d.projects)));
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
  /** What waits for the owner's word now. The review list is his to look at whenever he likes: it is listed, and makes no project wait. */
  const hard = p => p.waits.filter(w => !w.soft);
  function stateOf(p) {
    if (p.state !== 'ok') return ['bad', 'b_broken', 'warn'];
    if (blindRun(p)) return ['bad', 'b_blind', 'warn'];
    if (stalled(p)) return ['bad', 'b_idle', 'pause'];
    if (hard(p).length) return ['wait', 'b_wait', 'bell'];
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
      `div.need${x.alert ? '.alert' : ''}${(w && w.tier === 'manager') || x.soft ? '.manager' : ''}${open ? '.open' : ''}`,
      { 'data-k': x.id },
      h(
        'button',
        { type: 'button', 'aria-expanded': String(open), 'data-need': x.id },
        h('span.tag', null, x.tag),
        h('span.proj', null, x.name ? bdi(x.name) : null),
        h('span.what', null, ours(x.what)),
        h('span.since', null, ago(x.since)),
        h('span.chev', null, icon('chev'))
      ),
      open
        ? h(
            'div.more',
            null,
            w ? w.body.map((b, i) => h('div.body', { 'data-k': 'b' + i }, b.label ? h('span.lbl', null, tx(b.label), ': ') : null, b.ours ? h('span', null, ours(tx(b.ours))) : rec('span', b.text))) : null,
            w && w.does.length ? [h('div.lbl', null, t('doYou')), h('ul.acts', null, w.does.map(a => h('li', null, ours(tx(a)))))] : null,
            w && web(w.link) ? h('a.lnk', { href: web(w.link), target: '_blank', rel: 'noreferrer noopener' }, ltr('span', w.link)) : null,
            w && w.say.length ? [h('div.lbl', null, t('sayTo')), sayRows(w.say)] : null,
            w && w.entries ? h('div.entries', null, w.entries.map(e => entryBox(e, x.slug, true))) : null,
            w && w.hint ? h('div.hint', null, ours(tx(w.hint))) : null,
            w && w.exit ? [h('div.lbl', { css: { 'margin-top': '8px' } }, t('exit')), h('div.body', null, ours(tx(w.exit)))] : null,
            x.to ? h('a.btn', { href: x.to }, x.toText) : null
          )
        : null
    );
  }
  /** The words he can say, each with a copy button. */
  const sayRows = say =>
    h(
      'div.say',
      null,
      say.map((s, i) => h('div.word', { 'data-k': 's' + i }, h('span.w', null, ours(tx(s))), S.notCopied === tx(s) ? h('span.wn.bad', { role: 'status' }, t('copyHow')) : s.note ? h('span.wn', null, ours(tx(s.note))) : null, h('button.copy', { type: 'button', 'data-copy': tx(s) }, S.copied === tx(s) ? t('copied') : t('copy'))))
    );
  /** One entry of the owner's list, as `./director list` says it: the task, the risk, the finding, and what he can say of it. */
  function entryBox(e, slug, open) {
    const status = e.decided ? (e.decided.as === 'fix' ? (e.by ? t('rl_fixedBy', e.by) : t('rl_openFix')) : e.result === 'left_out' ? t('rl_leftOut') : e.held ? t('rl_taken') : t('rl_keep')) : e.held ? t('rl_held') : t('rl_look');
    return h(
      'div.entry',
      { 'data-k': e.id },
      h('div.l1', null, bdi(e.id, 'tid'), e.planKey && e.taskId && slug ? h('a', { href: href(slug, e.planKey, e.taskId) }, bdi(e.taskId)) : bdi(e.taskId || ''), h(`span.tag.${e.risk === 'other' ? 'q' : 'bad'}`, null, t('risk_' + e.risk)), e.stage ? h('span.dim', null, ours(t('stageN', e.stage))) : null, h('span.dim', null, status)),
      h('div.sub', null, t(e.failed === 'checks' ? 'rl_failedChecks' : 'rl_failedReview')),
      e.finding ? rec('div.body', e.finding) : null,
      e.decided && e.decided.said ? h('div.sub', null, h('span.lbl', null, t('ownerWords'), ': '), rec('span.quote', e.decided.said)) : null,
      !e.decided && !e.held && open ? [h('div.lbl', null, t('rl_sayOne')), sayRows(e.say), h('div.lbl', { css: { 'margin-top': '8px' } }, t('exit')), h('div.body', null, ours(tx(e.exit)))] : null
    );
  }
  function needsOf(p, many) {
    const rows = [],
      planTo = p.plan ? href(p.slug, p.plan.key) : href(p.slug),
      name = many ? p.name : null;
    if (blindRun(p)) rows.push({ id: `a:${p.slug}`, alert: true, tag: t('a_blind'), name, what: t(p.relay.state === 'stuck' ? 'relayStuck' : p.relay.state === 'dead' ? 'relayDead' : 'relayOffRun'), since: p.running[0].since, to: planTo, toText: t('openPlan') });
    else if (stalled(p)) rows.push({ id: `i:${p.slug}`, alert: true, tag: t('a_idle'), name, what: `${t('idleNow')}: ${t('idleSub')}${p.relay.state !== 'alive' ? t('comma') + t('idleNoWake') : ''}`, since: p.idle.since, to: planTo, toText: t('openPlan') });
    for (const w of p.waits) rows.push({ id: `w:${p.slug}:${w.key}`, slug: p.slug, soft: !!w.soft, tag: t(w.soft ? 'rl_look' : 'needs'), name, what: tx(w.title), since: w.since, w, to: w.taskId && w.planKey ? href(p.slug, w.planKey, w.taskId) : w.planKey ? href(p.slug, w.planKey) : null, toText: w.taskId ? t('openTask') : t('openPlan') });
    return rows;
  }
  const stopsOf = p => p.stops.map(w => ({ id: `s:${p.slug}:${w.key}`, tag: t('b_stop'), what: tx(w.title), since: w.since, w, to: w.taskId && w.planKey ? href(p.slug, w.planKey, w.taskId) : w.planKey ? href(p.slug, w.planKey) : null, toText: w.taskId ? t('openTask') : t('openPlan') }));
  /** `unread`: how many projects could not be read. Then "nothing needs you" is never said: something may wait where the page cannot see. */
  function needsPanel(rows, title, key, always, unread) {
    if (!rows.length && !always) return null;
    return h(
      'section.panel.needs',
      { 'data-k': key },
      h('div.ph', null, icon('bell'), title, h('span.count', null, String(rows.length))),
      rows.map(x => need(x, S.needs.has(x.id))),
      unread ? h('div.warnline.unread', { 'data-k': 'unread' }, icon('warn'), h('span', null, tn('unread', unread))) : rows.length ? null : h('div.dim', { 'data-k': 'none', css: { padding: '14px 16px' } }, t('nothing'))
    );
  }
  /** What runs now and whether anything watches it. */
  function nowBox(p) {
    const r = p.running[0],
      line =
        p.relay.state === 'stuck'
          ? h('div.warnline', { 'data-k': 'relay' }, icon('warn'), h('span', null, t('relayStuck')))
          : blindRun(p) || (p.relay.state === 'dead' && p.relay.needed)
          ? h('div.warnline', { 'data-k': 'relay' }, icon('warn'), h('span', null, t(r ? (p.relay.state === 'dead' ? 'relayDead' : 'relayOffRun') : 'relayDeadIdle')))
          : p.relay.state === 'alive'
            ? h('div.okline', { 'data-k': 'relay' }, icon('pulse'), t(p.relay.by === 'launchd' ? 'relayOk' : 'relayOkSession'))
            : p.relay.needed
              ? h('div.okline', { 'data-k': 'relay' }, icon('pause'), t('relayOff'))
              : null;
    const dc = p.deciding;
    return [
      r
        ? h(`div.nowbox${r.role === 'executor' ? '' : '.rev'}`, { 'data-k': 'now' }, h('i.ric.pulse', null, icon(r.kind === 'decide' ? 'flag' : r.role === 'reviewer' ? 'eye' : 'code')), h('div.tx', null, r.kind === 'decide' ? h('b', null, dc ? t(`dec_${dc.what}_deciding`) : t('deciderReads')) : h('b', null, t('onTask', roleWord(r.role)), ' ', bdi(r.taskId)), h('span', { dir: 'ltr' }, r.model || '')), h('span.clock', { 'data-clock': T(r.since), dir: 'ltr' }, clockOf(now() - T(r.since))))
        : dc && !p.checking
          ? h('div.nowbox.quiet', { 'data-k': 'now' }, h('i.ric', null, icon('flag')), h('div.tx', null, h('b', null, t(`dec_${dc.what}_${dc.state}`)), h('span', null, dc.state === 'wanted' && dc.retryAt && T(dc.retryAt) > now() ? t('retryAtSaid', when(dc.retryAt)) : t('decSub'))), dc.since ? h('span.clock', { 'data-clock': T(dc.since), dir: 'ltr' }, clockOf(now() - T(dc.since))) : null)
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
  const CELL = { verified_done: ['done', 'check'], accepted: ['acc', 'check'], running: ['run', 'play'], sending: ['run', null], reported_done: ['run', null], verifying: ['run', null], needs_fix: ['fix', null], awaiting_owner: ['stop', 'warn'], blocked_external: ['stop', 'warn'], delivery_unknown: ['stop', 'warn'], held: ['own', 'hour'], taking: ['run', null], dropped: ['', 'x'] };
  const SBADGE = { verified_done: 'ok', accepted: 'acc', running: 'run', sending: 'run', reported_done: 'run', verifying: 'run', needs_fix: 'wait', awaiting_owner: 'bad', blocked_external: 'bad', delivery_unknown: 'bad', held: 'wait', taking: 'run', dropped: 'q', aside: 'acc' };
  const PBADGE = { running: 'run', complete: 'ok', abandoned: 'q', draft: 'wait', paused: 'wait', replaced: 'q' };
  const stateBadge = s => h(`span.badge.${own(SBADGE, s) || 'q'}`, null, tv('s_', s));
  const planBadge = s => h(`span.badge.${own(PBADGE, s) || 'q'}`, null, tv('p_', s));

  // ---- home -----------------------------------------------------------------------------------------------------------------------------
  /** A project where work goes on without the owner says so in one badge: the mandate, and the state it is in. */
  const mandateBadge = p => (p.mandate ? h(`span.badge.man${p.mandate.state === 'suspended' ? '.bad' : ''}`, { 'data-k': 'mandate' }, icon('flag'), t('mandateBadge', tv('mb_', p.mandate.state))) : null);
  function card(p) {
    if (p.state !== 'ok') return h('article.panel.card', { 'data-k': p.slug }, h('div.hd', null, ltr('h3', p.folder), h('span.badge.bad', null, icon('warn'), t('b_broken'))), h('div.warnline', null, icon('warn'), h('span', null, ours(tx(p.problem)))));
    const [c, k, ic] = stateOf(p),
      stg = p.stage;
    return h(
      'article.panel.card',
      { 'data-k': p.slug },
      h('div.hd', null, h('h3', null, h('a', { href: href(p.slug) }, bdi(p.name))), h('span.bgs', null, mandateBadge(p), h(`span.badge.${c}`, null, icon(ic), t(k)))),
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
            h('div.row', null, h('a', { href: href(p.slug, p.plan.key), dir: 'auto', title: p.plan.title || '' }, short(p.plan.title) || t('openPlan')), h('span.dim.nw', null, tn('tasksOf', p.plan.total, null, p.plan.done + p.plan.accepted))),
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
  /** `waits`: the rows of the panel above, counted once, so that the tile and the panel say the same number. */
  function stats(ps, waits) {
    const ok = ps.filter(p => p.state === 'ok'),
      running = ok.reduce((n, p) => n + p.running.length, 0),
      open = ok.filter(p => p.plan && ['running', 'paused'].includes(p.plan.state)),
      done = open.reduce((n, p) => n + p.plan.done + p.plan.accepted, 0),
      total = open.reduce((n, p) => n + p.plan.total, 0),
      needed = ok.filter(p => p.relay.needed),
      alive = needed.filter(p => p.relay.state === 'alive').length;
    const one = (key, cls, ic, big, small, label) => h(`div.panel.stat.${cls}`, { 'data-k': key }, h('i.ic', null, icon(ic)), h('div', null, h('b', null, String(big), small ? h('small', null, ` ${small}`) : null), h('span', null, label)));
    return h('section.stats', { 'data-k': 'stats' }, one('w', waits ? 'own' : 'q', 'bell', waits, null, t('waiting')), one('r', running ? 'run' : 'q', 'play', running, null, t('runningNow')), one('d', 'ok', 'check', done, `${t('of')} ${total}`, t('tasksDone')), one('l', needed.length && alive < needed.length ? 'bad' : 'ok', 'pulse', alive, `${t('of')} ${needed.length}`, t('relayAlive')));
  }
  const rank = p => (p.state !== 'ok' ? 4 : blindRun(p) || stalled(p) ? 0 : hard(p).length || p.running.length ? 1 : p.stops.length ? 2 : 3);
  const ordered = ps => [...ps].sort((a, b) => rank(a) - rank(b) || String(b.lastWork || '').localeCompare(String(a.lastWork || '')));
  function home(d) {
    const ok = d.projects.filter(p => p.state === 'ok'),
      many = d.projects.length > 1;
    const rows = ok.flatMap(p => needsOf(p, many));
    return [needsPanel(rows, t('needs'), 'needs', true, d.projects.length - ok.length), stats(d.projects, rows.length), h('section.cards', { 'data-k': 'cards' }, ordered(d.projects).map(card))];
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
            tn('verifiedOf', p.total, null, p.done),
            p.accepted ? tn('acceptedN', p.accepted) : null,
            p.dropped ? tn('droppedN', p.dropped) : null,
            p.maxRuns ? tn('runsOf', p.maxRuns, null, p.runs) : tn('runs', p.runs),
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
  /** The five conditions of a decision: each with its verdict, who judged it, and what was read. */
  const critRows = cs => cs.map((c2, i) => h(`div.crit.${c2.verdict === 'pass' ? 'met' : 'unmet'}`, { 'data-k': 'c' + i }, icon(c2.verdict === 'pass' ? 'check' : 'x'), h('span', null, h('b', null, tv('crit_', c2.name)), `: ${t(c2.verdict === 'pass' ? 'v_pass' : 'v_fail')} (${t(c2.by === 'code' ? 'by_code' : 'by_decider')}) `, c2.evidence ? rec('span.dim', c2.evidence) : null)));
  /** The decisions that approved nothing: sent back, the owner's, in shadow. What the mandate approved is under "decided without you". */
  const otherDecisions = d => (d.onward ? d.decisions.filter(x => !d.onward.decided.some(y => y.decision && y.decision.id === x.id)) : d.decisions);
  /** For a person who was away: since the last words of theirs on record, what went on, and what waits. */
  function awayBox(d) {
    const a = d.onward.away,
      n = hard(d).length,
      parts = [a.plans ? tn('aw_plans', a.plans) : null, a.additions ? tn('aw_adds', a.additions) : null, a.tasks ? tn('aw_tasks', a.tasks) : null, a.stages ? tn('aw_stages', a.stages) : null, a.aside ? tn('aw_aside', a.aside) : null, a.held ? tn('aw_held', a.held) : null].filter(Boolean);
    return h(
      'section.panel.sect.away',
      { 'data-k': 'away' },
      h('div.ph', null, icon('clock'), t('away'), h('span.count', null, a.since ? ago(a.since) : '')),
      h('div.bd.col', null, a.since ? h('div.dim', null, t('awaySaid', eventWord({ type: a.act }), when(a.since)), rec('span.quote', a.said)) : h('div.dim', null, t('awayNone')), h('div.awline', null, parts.length ? parts.join(t('comma')) : t('awayNothing'), t('comma'), n ? tn('aw_waits', n) : t('aw_nowaits')))
    );
  }
  /** The exit checks of the open stage, as the report says them. */
  function stageChecksLine(c) {
    const n = c.said || '';
    const said = c.state === 'passed' ? t('sc_passed', n, c.commit || '') : c.state === 'failed' ? `${t('sc_failed', n, c.commit || '', c.failed.join(t('comma')))}${t('comma')}${c.round ? t('sc_round', c.round) : t('sc_needsPlan')}` : c.state === 'unsure' ? t('sc_unsure', n, c.tries || 1) : t('sc_cannot', n);
    return h(`div.${c.state === 'failed' ? 'warnline' : 'okline'}`, { 'data-k': 'checks' }, icon(c.state === 'passed' ? 'check' : c.state === 'failed' ? 'warn' : 'list'), h('span', null, ours(said), c.why ? [': ', rec('span', c.why)] : null));
  }
  /** What was decided without the owner: each plan the mandate approved, with the five conditions, and each stage the engine closed, with its evidence. */
  function decidedBox(d) {
    const o = d.onward,
      rows = [...o.decided.map(x => ({ at: x.at, plan: x })), ...o.closed.map(x => ({ at: x.at, stage: x }))].sort((x, y) => String(x.at).localeCompare(String(y.at)));
    if (!rows.length) return null;
    return h(
      'section.panel.sect',
      { 'data-k': 'decided' },
      h('div.ph', null, icon('flag'), t('decidedWithout'), h('span.count', null, String(rows.length))),
      h(
        'div.rowlist',
        null,
        rows.map((x, i) =>
          x.plan
            ? h(
                'details.row.fold',
                { 'data-k': 'p' + i },
                h('summary', null, `${when(x.at)}: ${t(x.plan.added ? 'dw_added' : 'dw_plan')} `, rec('bdi', `«${short(x.plan.title) || x.plan.planKey || ''}»`), x.plan.stage ? h('span.tag', null, t('stageOf', x.plan.stage.index, x.plan.stage.of)) : null),
                x.plan.decision ? [h('div.lbl', null, t('fiveConditions')), critRows(x.plan.decision.criteria)] : null,
                x.plan.planKey ? h('a.btn', { href: href(d.slug, x.plan.planKey) }, t('openPlan')) : null
              )
            : h(
                'details.row.fold',
                { 'data-k': 's' + i },
                h('summary', null, `${when(x.at)}: ${t('dw_stage')} `, h('span.tag', null, ours(t('stageN', x.stage.said))), ' ', rec('bdi', x.stage.title || '')),
                kv([[t('evidence'), rec('span', x.stage.evidence || t('notRecorded'))], x.stage.branch ? [t('d_branch'), ltr('span', x.stage.branch)] : null, x.stage.usable ? [t('dw_usable'), rec('span', x.stage.usable)] : null]),
                x.stage.checks.map((c2, j) => h(`div.crit.${c2.ok ? 'met' : 'unmet'}`, { 'data-k': 'k' + j }, icon(c2.ok ? 'check' : 'x'), h('span', null, rec('span', c2.id || ''), c2.ms !== null ? h('span.dim', null, ` ${dur(c2.ms)}`) : null)))
              )
        )
      )
    );
  }
  function project(d, r) {
    if (d.state !== 'ok') return [h('div.h1row', { 'data-k': 'h' }, ltr('h1', d.folder), h('span.badge.bad', null, icon('warn'), t('b_broken'))), h('p.banner.err', { 'data-k': 'p' }, ours(tx(d.problem))), h('a.btn', { href: '#/', 'data-k': 'home' }, t('goHome'))];
    const q = (r.q.q || '').trim().toLowerCase(),
      f = r.q.f || 'all',
      match = p => (f === 'all' || (f === 'open' ? ['running', 'paused', 'draft'].includes(p.state) : f === 'accepted' ? p.accepted > 0 : p.state === f)) && (!q || `${p.title || ''} ${p.key}`.toLowerCase().includes(q)),
      shown = [...d.plans].reverse().filter(match),
      gap = Object.fromEntries(d.gaps.map(g => [g.after, g])),
      [c, k, ic] = stateOf(d),
      m = d.mainPlan;
    return [
      h('div.h1row', { 'data-k': 'h' }, h('h1', null, bdi(d.name)), h(`span.badge.${c}`, null, icon(ic), t(k)), h('span.badge.q', null, stageText(d.stage)), mandateBadge(d)),
      d.onward ? awayBox(d) : null,
      needsPanel(needsOf(d, false), t('needs'), 'needs', false),
      needsPanel(stopsOf(d), t('stops'), 'stops', false),
      h('section.panel.sect', { 'data-k': 'now' }, h('div.bd.col', null, nowBox(d), d.stageChecks ? stageChecksLine(d.stageChecks) : null)),
      d.onward ? decidedBox(d) : null,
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
                    s.closed ? [s.closed.via === 'mandate' ? t('reasonOnRecord') : t('ownerSaid'), rec('span.quote', s.closed.said || t('notRecorded'))] : null,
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
            h('div.rowlist.entries', null, d.reviewList.map(x => entryBox(x, d.slug, true)))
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
      otherDecisions(d).length
        ? h(
            'section.panel.sect',
            { 'data-k': 'decisions' },
            h('div.ph', null, icon('flag'), t(d.onward ? 'otherDecisions' : 'decisions'), h('span.count', null, String(otherDecisions(d).length))),
            h(
              'div.rowlist',
              null,
              otherDecisions(d).map(x =>
                h(
                  'details.row.fold',
                  { 'data-k': x.id },
                  h('summary', null, `${when(x.at)}: ${x.hidden ? t('dec_hidden') : x.noJudgement ? t('dec_none') : t(x.outcome === 'go' ? 'dec_go' : x.outcome === 'back' ? 'dec_back' : 'dec_owner')}`, x.owner ? `${t('comma')}${t(x.owner === 'approved' ? 'dec_ownerApproved' : 'dec_ownerRefused')}` : '', x.shadow ? [' ', h('span.tag', null, t('dec_shadow'))] : null),
                  critRows(x.criteria)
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
            [t('sessions'), d.sessions.filter(s => s.active).map(s => h('div', null, `${roleWord(s.role)} `, bdi(`${s.model || '?'} …${s.session}`, 'dim')))],
            d.delivery ? [t('delivery'), [t(d.delivery.mode === 'pr' ? 'd_pr' : 'd_branch'), ' ', bdi(d.delivery.branch || ''), t('comma'), d.delivery.commits ? tn('commits', d.delivery.commits) : t('commits_m', 0), web(d.delivery.pr) ? [t('comma'), h('a.lnk', { href: web(d.delivery.pr), target: '_blank', rel: 'noreferrer noopener' }, t('prLink')), d.delivery.prState ? ` (${t('pr_' + d.delivery.prState)})` : null] : null]] : null,
            d.mandate ? [t('mandate'), [tv('m_', d.mandate.state), d.mandate.machineIsolated ? t('comma') + t('machineIsolated') : '', d.mandate.why ? [': ', rec('span', d.mandate.why)] : null, d.mandate.said ? h('div', null, h('span.lbl', null, t('ownerWords'), ': '), rec('span.quote', d.mandate.said)) : null, d.mandate.plans || d.mandate.additions ? h('div.dim', null, t('underIt', [d.mandate.plans ? tn('plansCount', d.mandate.plans) : null, d.mandate.additions ? tn('amendments', d.mandate.additions) : null].filter(Boolean).join(t('comma')))) : null, d.mandate.shadow ? h('div.dim', null, t('shadowAgreed', d.mandate.shadow.agreed, d.mandate.shadow.answered), d.mandate.shadow.waiting ? t('comma') + t('shadowWaiting', d.mandate.shadow.waiting) : '') : null]] : null
          ]),
          h('p.dim.small', null, t('noCost'))
        )
      )
    ];
  }

  // ---- plan -----------------------------------------------------------------------------------------------------------------------------
  const ICON = { execute: 'code', repair: 'wrench', answer: 'code', retry: 'code', checks: 'list', review: 'eye', wait: 'hour', owner: 'user', mandate: 'flag' };
  const CLS = { execute: 'exec', repair: 'exec', answer: 'exec', retry: 'exec', checks: 'chk', review: 'rev', wait: 'own', owner: 'own', mandate: 'man' };
  /** A decision that ended a task's wait is the owner's, or the mandate's: one taken under the mandate is never said as the owner's. */
  const soloKind = g => (g.kind === 'owner' && g.via === 'mandate' ? 'mandate' : g.kind);
  /** What a run came to, in words: the same on the row, in the panel and on the task's own page. */
  const cameWords = (c, review) =>
    c.result === 'settled'
      ? word('r_settled_' + c.resolved) ?? t('r_settled')
      : review && c.result === 'fail'
        ? c.blocking === null || c.blocking === undefined
          ? t('r_sentBack')
          : c.blocking === 0
            ? t('r_fail')
            : tn('blocking', c.blocking)
        : review && (c.result === 'stopped' || c.result === 'none')
          ? t('r_noVerdict')
          : tv('r_', c.result);
  /** Why a run stopped: the engine's reason in our words, or the agent's own words as they are. */
  const whyNode = c => (c.why ? h('span', null, ours(tx(c.why))) : c.reason ? rec('span', c.reason) : null);
  /** What a step came to: pass, fail or neither; the words; the mark. */
  function outcome(s) {
    if (s.type === 'checks') return { state: s.checks.failed ? 'fail' : 'pass', rs: bdi(`${s.checks.all - s.checks.failed}/${s.checks.all}`), mark: s.checks.failed ? 'x' : 'check', du: s.checks.ms === null ? '' : dur(s.checks.ms) };
    const du = s.running ? clockOf(now() - s.a) : s.b === null ? t('noEnd') : dur(s.b - s.a);
    const rs = cameWords(s, s.type === 'review');
    if (s.type === 'review' && s.result === 'pass') return { state: 'pass', rs, mark: 'check', du };
    if (s.type === 'review' && s.result === 'fail') return { state: 'fail', mark: 'x', du, rs };
    if (s.result === 'stopped') return { state: 'halt', rs, du, mark: 'pause' };
    return { state: s.result === 'asked' ? 'ask' : '', rs, du, mark: s.result === 'asked' ? 'ask' : s.result === 'settled' ? 'user' : null };
  }
  function stepBox(s, id, sel) {
    const o = outcome(s);
    return h(
      `button.step.${CLS[s.type] || 'exec'}.t-${s.type}${o.state ? '.' + o.state : ''}${sel === id ? '.sel' : ''}${s.running ? '.live' : ''}`,
      { type: 'button', tabindex: '-1', 'data-step': id, 'data-k': id, 'aria-pressed': String(sel === id) },
      h('span.nm', null, icon(ICON[s.type]), tv('st_', s.type)),
      h('span.du', s.running ? { 'data-clock': s.a, dir: 'ltr' } : null, o.du),
      h('span.rs', null, o.mark ? icon(o.mark) : null, o.rs),
      s.result === 'stopped' && s.why ? h('span.why', null, ours(tx(s.why))) : null,
      s.unwatched ? h('span.blind', null, t('blind')) : null
    );
  }
  function soloBox(g, id, sel) {
    const owner = g.kind === 'owner',
      k = soloKind(g);
    return h(
      `button.step.${CLS[k]}.t-${g.kind}${sel === id ? '.sel' : ''}`,
      { type: 'button', tabindex: '-1', 'data-step': id, 'data-k': id, 'aria-pressed': String(sel === id) },
      h('span.nm', null, icon(ICON[k]), t('st_' + k)),
      h('span.du', null, k === 'mandate' ? t('acceptedShort') : owner ? t('accepted') : dur((g.b ?? now()) - g.a)),
      owner && g.waited !== null ? h('span.rs', null, k === 'mandate' ? dur(g.waited) : t('waitedFor', dur(g.waited))) : null,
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
            : h(`i.${CLS[soloKind(g)]}`, null, icon(ICON[soloKind(g)]))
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
        ['decider', tot.decider || 0, 'var(--mgr)', 'flag'],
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
  const leftOut = x => (x.left ? h('div.dim.small', null, t('leftOutOf', tn('chars', x.left, x.left.toLocaleString('en-US')))) : null);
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
  /**
   * The result of a run, as the record kept it: the report or the verdict, its findings, its files. A review that gave no verdict the engine
   * took says so, with the recorded reason, before anything the reviewer wrote.
   */
  function resultOf(x) {
    const res = x.result,
      c = x.came || {},
      review = x.kind === 'review',
      said = c.why ? tx(c.why) : c.reason || t('notRecorded'),
      none =
        x.running || c.result === 'not_sent'
          ? null
          : c.result === 'settled'
            ? t(review ? 'noVerdictSettled' : 'r_settled')
            : c.result === 'stopped' || c.result === 'asked'
              ? // The reason is among the facts above; said again only over a reply that was kept and not taken.
                review && res
                ? t('noVerdictWhy', said)
                : null
              : c.result === 'none'
                ? t('noVerdictNone')
                : res
                  ? null
                  : t('notKeptText');
    if (!res) return none ? h('div.dim.small', null, ours(none)) : null;
    return [
      none ? h('div.alertbox.soft', null, ours(none)) : null,
      res.summary ? h('div', null, h('div.lbl', null, t('summary')), bounded(res.summary)) : null,
      res.criteria ? h('div', null, res.criteria.map((c, i) => h(`div.crit.${c.met ? 'met' : 'unmet'}`, { 'data-k': 'k' + i }, icon(c.met ? 'check' : 'x'), rec('span', c.text)))) : null,
      res.findings && res.findings.length ? h('div.col', null, h('div.lbl', null, t('findings', res.findings.length)), [...res.findings].sort((a, b) => (a.severity === 'blocking' ? 0 : 1) - (b.severity === 'blocking' ? 0 : 1)).map(finding)) : null,
      res.files ? h('details.fold', { 'data-k': 'files' }, h('summary', null, t('files', res.files.names.length + res.files.more)), h('div.files', { dir: 'ltr' }, res.files.names.map(f => h('span', null, f))), res.files.more ? h('div.dim', null, tn('more', res.files.more)) : null) : null
    ];
  }
  const runFacts = (x, s) =>
    kv([
      [t('role'), [roleWord(x.role), ' ', bdi(x.model || '', 'dim'), x.session ? [' ', bdi(`…${x.session}`, 'dim')] : null]],
      [t('sent'), when(x.a)],
      [t('endSeen'), x.running ? t('r_running') : x.b === null ? t('noEnd') : `${when(x.b)}${x.endBy === 'result' ? t('comma') + t('endByResult') : ''}`],
      [t('duration'), x.b === null ? (x.running ? clockOf(now() - x.a) : t('notRecorded')) : dur(x.b - x.a)],
      x.running ? null : [t('result'), cameWords(s, x.kind === 'review')],
      s.result === 'stopped' && whyNode(s) ? [t('whyStopped'), whyNode(s)] : null,
      'access' in x ? [t('access'), x.access === 'full-access' ? t('accessNone') : x.access ? tv('acc_', x.access) : t('accessUnknown')] : null,
      x.resolution ? [t('resolvedBy'), [tv('res_', x.resolution.as), x.resolution.reason ? [': ', rec('span', x.resolution.reason)] : null]] : null,
      s.reason && s.result === 'asked' ? [t('question'), rec('span', s.reason)] : null
    ]);
  const promptFold = x => (x.prompt ? h('details.fold', { 'data-k': 'prompt' }, h('summary', null, t('prompt')), ltr('div.prose.mono', x.prompt.text), leftOut(x.prompt)) : null);
  const directionFold = x => (x.direction ? h('details.fold', { 'data-k': 'dir' }, h('summary', null, t('direction')), bounded(x.direction)) : null);
  function detail(d, r) {
    const [tid, i] = (r.q.sel || '').split('~');
    if (tid === '@decide') return d.decision && i ? decideDetail(d, r, i) : null;
    const task = d.tasks.find(x => x.id === tid);
    if (!task || !i) return null;
    const solo = i[0] === 'g' ? task.story[Number(i.slice(1))] : null,
      s = solo ? null : task.story.flatMap(g => g.steps || []).find(x => String(x.i) === i);
    if ((!s && !solo) || (solo && solo.kind === 'round')) return null;
    const bd = [],
      kind = solo ? soloKind(solo) : s.type;
    if (solo && solo.kind === 'wait') bd.push(kv([[t('from'), when(solo.a)], [t('to'), solo.b ? when(solo.b) : t('stillWaiting')], [t('duration'), dur((solo.b ?? now()) - solo.a)]]), h('div.dim', null, t('stopWaited')));
    else if (solo) bd.push(kv([solo.waited !== null ? [t(solo.via === 'mandate' ? 'duration' : 'waited'), dur(solo.waited)] : null, [t('result'), `${t(solo.via === 'mandate' ? 'acceptedMandate' : 'accepted')}${t('comma')}${when(solo.b)}`]]), h('div', null, h('div.lbl', null, t(solo.via === 'mandate' ? 'reasonOnRecord' : 'said')), rec('div.prose', solo.said || t('notRecorded'))));
    else {
      const k = `${r.slug}/${r.plan}/${tid}`,
        full = detailOf(r, tid),
        x = full ? full.rounds.flatMap(q => q.runs).find(q => q.attemptId === s.attemptId) : null;
      if (full) st.lastDetail = { k, d: full };
      if (full === undefined) bd.push(h('div.dim', null, t('loadingDetail')));
      else if (!x) bd.push(kv([[t('sent'), when(s.a)]]));
      else if (s.type === 'checks') bd.push(kv([[t('duration'), s.checks.ms === null ? t('notRecorded') : dur(s.checks.ms)], [t('result'), bdi(`${s.checks.all - s.checks.failed}/${s.checks.all}`)]]), x.checks ? h('div', null, h('div.lbl', null, t('checkList', x.checks.results.length)), checkRows(x.checks)) : h('div.dim', null, t('noChecks')));
      else bd.push(runFacts(x, x.came), x.unwatched ? h('div.alertbox', null, t('blindNote')) : null, resultOf(x), directionFold(x), promptFold(x));
    }
    return h(
      'aside.panel.detail',
      { 'data-k': 'detail', role: 'region', 'aria-label': `${tv('st_', kind)} ${tid}` },
      h('div.ph', null, h(`i.pi.${CLS[kind] || 'exec'}`, null, icon(ICON[kind])), h('span', null, tv('st_', kind), ' ', bdi(tid)), h('a.tag.end', { href: href(d.slug, d.plan.key, tid) }, t('openTask')), h('button.icon-btn.x', { type: 'button', 'aria-label': t('close'), 'data-close': '1' }, icon('x'))),
      h('div.bd', null, bd)
    );
  }
  const planKey = r => `${r.slug}/${r.plan}`;
  /** What a run of the decider came to, in words. */
  const decideWords = x => (x.result === 'decided' ? t('r_decided_' + (x.outcome || 'hidden')) : x.result === 'no_judgement' ? t('r_no_judgement') : tv('r_', x.result));
  /** The mandate's decision on this plan: a row of its own before the first task, with each run of the decider as a step. */
  function decisionRowBox(d, r) {
    const D = d.decision,
      last = D.rows[D.rows.length - 1];
    return h(
      'div.task.open.decide',
      { 'data-k': '@decide' },
      h('button.thead', { type: 'button', 'aria-expanded': 'true' }, h('span.tid', null, icon('flag')), h(`span.badge.${last && last.outcome === 'go' ? 'ok' : 'q'}`, null, last ? (last.hidden ? t('dec_hidden') : last.noJudgement ? t('dec_none') : t(last.outcome === 'go' ? 'dec_go' : last.outcome === 'back' ? 'dec_back' : 'dec_owner')) : t('r_no_judgement')), h('span.goal', null, t('decisionRow')), h('span.story', { 'aria-hidden': 'true' }), h('span.tot', null, D.runs.length ? tn('runs', D.runs.length) : t('byCodeOnly')), h('span.chev')),
      D.runs.length
        ? h(
            'div.steps',
            { role: 'group' },
            h(
              'div.grp',
              null,
              h(
                'div.gs',
                null,
                D.runs.map(x => {
                  const id = `@decide~${x.i}`,
                    cls = x.result === 'decided' && x.outcome === 'go' ? '.pass' : x.result === 'running' ? '' : '.halt';
                  return h(
                    `button.step.man.t-decide${cls}${r.q.sel === id ? '.sel' : ''}${x.running ? '.live' : ''}`,
                    { type: 'button', tabindex: '-1', 'data-step': id, 'data-k': id, 'aria-pressed': String(r.q.sel === id) },
                    h('span.nm', null, icon('flag'), t('st_decide')),
                    h('span.du', x.running ? { 'data-clock': x.a, dir: 'ltr' } : null, x.running ? clockOf(now() - x.a) : x.b === null ? t('noEnd') : dur(Math.max(0, x.b - x.a))),
                    h('span.rs', null, x.result === 'decided' && x.outcome === 'go' ? icon('check') : null, decideWords(x)),
                    x.added ? h('span.why', null, t('onAdded')) : null
                  );
                })
              )
            )
          )
        : null
    );
  }
  /** The panel of one run of the decider: when, what it came to, and the five conditions with who judged each and what was read. */
  function decideDetail(d, r, i) {
    const x = d.decision.runs.find(q => String(q.i) === i);
    if (!x) return null;
    const row = d.decision.rows.find(q => q.id === x.id);
    return h(
      'aside.panel.detail',
      { 'data-k': 'detail', role: 'region', 'aria-label': t('decisionRow') },
      h('div.ph', null, h('i.pi.man', null, icon('flag')), h('span', null, t('st_decide')), h('span.end'), h('button.icon-btn.x', { type: 'button', 'aria-label': t('close'), 'data-close': '1' }, icon('x'))),
      h(
        'div.bd',
        null,
        kv([[t('role'), [roleWord(x.role), ' ', bdi(x.model || '', 'dim'), x.session ? [' ', bdi(`…${x.session}`, 'dim')] : null]], [t('sent'), when(x.a)], [t('endSeen'), x.running ? t('r_running') : x.b === null ? t('noEnd') : when(x.b)], x.running ? null : [t('result'), decideWords(x)], x.why ? [t('whyNoJudgement'), rec('span', x.why)] : null]),
        row ? (row.hidden ? h('div.dim', null, t('dec_hidden')) : [h('div.lbl', null, t('fiveConditions')), critRows(row.criteria)]) : null
      )
    );
  }
  function plan(d, r) {
    const p = d.plan,
      q = (r.q.q || '').trim().toLowerCase(),
      f = r.q.f || 'all',
      dt = detail(d, r),
      selTask = dt ? (r.q.sel || '').split('~')[0] : null,
      tasks = d.tasks.filter(x => (f === 'all' || (f === 'unsettled' ? !['verified_done', 'accepted', 'abandoned'].includes(x.state) : f === 'stopped' ? !!x.wait : x.state === f)) && (!q || `${x.id} ${x.goal || ''}`.toLowerCase().includes(q)));
    return [
      h('div.crumb', { 'data-k': 'crumb' }, h('a', { href: '#/' }, t('all')), icon('right'), h('a', { href: href(d.slug) }, bdi(nameOf(d.slug)))),
      rec('h1', p.title || p.key, { 'data-k': 'h' }),
      h(
        'div.planhead',
        { 'data-k': 'head' },
        planBadge(p.state),
        p.stage ? h('span.badge.q', null, t('stageOf', p.stage.index, p.stage.of)) : null,
        h('span.badge.q', null, [tn('verifiedOf', p.total, null, p.done), p.accepted ? tn('acceptedN', p.accepted) : null].filter(Boolean).join(t('comma'))),
        h('span.badge.q', null, p.maxRuns ? tn('runsOf', p.maxRuns, null, p.runs) : tn('runs', p.runs)),
        p.approved ? h('span.badge.q.long', null, icon(p.approved.via === 'mandate' ? 'flag' : 'user'), t(p.approved.via === 'mandate' ? 'approvedMandate' : 'approvedAt', when(p.approved.at)), p.approved.said ? [' ', rec('bdi', `«${p.approved.said.split('\n')[0].slice(0, 40)}»`)] : null) : h('span.badge.wait', null, t('notApproved')),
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
            h('div.ph', null, icon('list'), t('taskList'), h('span.count', null, tn('tasks', d.tasks.length))),
            h(
              'div.tools',
              null,
              h('label', null, h('span.vh', null, t('searchTasks')), h('input', { type: 'search', 'data-q': 'q', value: r.q.q || '', placeholder: t('searchTasks'), autocomplete: 'off' })),
              h('div.chips', { role: 'group' }, ['all', 'unsettled', 'stopped', 'accepted'].map(x => h('button.chip', { type: 'button', 'data-set': 'f', 'data-v': x === 'all' ? '' : x, 'aria-pressed': String(f === x) }, t('f_' + x))))
            ),
            d.decision && !q && f === 'all' ? decisionRowBox(d, r) : null,
            tasks.length
              ? tasks.map(x => {
                  const settled = ['verified_done', 'accepted', 'abandoned', 'ready'].includes(x.state),
                    k = `${planKey(r)}/${x.id}`,
                    open = selTask === x.id || (S.tasks.has(k) ? S.tasks.get(k) : !settled),
                    rounds = x.story.filter(g => g.kind === 'round').length;
                  return h(
                    `div.task${open ? '.open' : ''}`,
                    { 'data-k': x.id },
                    h('button.thead', { type: 'button', 'data-task': x.id, 'aria-expanded': String(open) }, bdi(x.id, 'tid'), x.wait && !['held', 'taking'].includes(x.state) ? h('span.badge.bad', null, t(x.wait.tier === 'owner' ? 'b_wait' : 'b_stop')) : stateBadge(x.aside ? 'aside' : x.state), rec('span.goal', x.goal), storyline(x.story), h('span.tot', null, x.runs ? `${t('runTimeOf', dur(x.worked))}${t('comma')}${tn('rounds', rounds)}` : t('notStarted')), h('span.chev', null, icon('chev'))),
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
  /** An event in words; one this page has no name for is said as that, never by its code. What the mandate did is said as the mandate's. */
  const eventWord = e => (e.via === 'mandate' ? word(`ev_${e.type}_mandate`) : undefined) ?? word('ev_' + e.type) ?? t('ev_other');
  const eventLine = (e, i) => h('div', { 'data-k': 'e' + i }, h('time', null, when(e.time)), h('b', null, eventWord(e)), word('k_' + e.kind) ? h('span.dim', null, t('k_' + e.kind)) : null, e.ownerSaid || e.said ? rec('span.quote', e.ownerSaid || e.said) : null, e.why ? h('span.dim', null, ours(tx(e.why))) : e.reason ? rec('span.dim', e.reason) : null, e.commit ? ltr('span.dim.code', e.commit) : null);
  function task(d, r) {
    const eq = (r.q.e || '').trim().toLowerCase(),
      ev = d.events.filter(e => !eq || `${eventWord(e)} ${e.why ? tx(e.why) : e.reason || ''} ${e.ownerSaid || e.said || ''}`.toLowerCase().includes(eq)),
      last = d.rounds
        .flatMap(x => x.runs)
        .filter(x => x.kind === 'review' && x.result && x.result.criteria)
        .pop(),
      met = new Map(last ? last.result.criteria.map(c => [c.text, c.met]) : []),
      files = names => h('div.files', { dir: 'ltr' }, names.map(f => h('span', null, f)));
    return [
      h('div.crumb', { 'data-k': 'crumb' }, h('a', { href: '#/' }, t('all')), icon('right'), h('a', { href: href(d.slug) }, bdi(nameOf(d.slug))), icon('right'), h('a', { href: href(d.slug, d.planKey) }, rec('bdi', short(d.planTitle) || d.planKey))),
      h('div.h1row', { 'data-k': 'h' }, h('h1', null, bdi(d.id)), d.wait && !['held', 'taking'].includes(d.state) ? h('span.badge.bad', null, t(d.wait.tier === 'owner' ? 'b_wait' : 'b_stop')) : stateBadge(d.aside ? 'aside' : d.state), d.entry ? h('span.badge.q', null, ours(t('entryOf', d.entry))) : null, d.answers ? h('span.badge.q', null, ours(t('answersEntry', d.answers.join(t('comma'))))) : null, d.verification ? h('span.badge.q.long', null, `${t('howVerified')}: ${tv('ver_', d.acceptance && d.acceptance.via === 'mandate' && d.verification.kind === 'owner-accepted' ? 'mandate-accepted' : d.verification.kind)}`) : null, d.commit ? h('span.badge.q', null, `${t('commit')} `, bdi(d.commit.id)) : null),
      d.wait ? needsPanel([{ id: 'tw', tag: t(d.wait.tier === 'owner' ? 'needs' : 'b_stop'), what: tx(d.wait.title), since: d.wait.since, w: d.wait }], t(d.wait.tier === 'owner' ? 'needs' : 'stops'), 'needs', false) : null,
      d.aside ? h('p.banner', { 'data-k': 'aside' }, t('asideNote')) : null,
      d.acceptance && !d.aside ? h('p.banner', { 'data-k': 'acc' }, t(d.acceptance.via === 'mandate' ? 'acceptedNoteMandate' : 'acceptedNote', when(d.acceptance.at)), ': ', rec('span.quote', d.acceptance.reason || t('notRecorded'))) : null,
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
                h('div.dim', null, t('changedAllN', tn('files', d.changedAll.names.length + d.changedAll.more))),
                d.changedAll.outsidePlan.length ? h('div', null, h('div.lbl', null, t('outsidePlan')), files(d.changedAll.outsidePlan)) : null,
                d.changedAll.unreported.length ? h('div', null, h('div.lbl', null, t('unreported')), files(d.changedAll.unreported)) : null,
                h('details.fold', { 'data-k': 'all' }, h('summary', null, t('allFiles')), files(d.changedAll.names), d.changedAll.more ? h('div.dim', null, tn('more', d.changedAll.more)) : null)
              ]
            : d.changed
              ? [h('div.dim', null, t('changedLastN', tn('files', d.changed.names.length + d.changed.more))), h('details.fold', { 'data-k': 'last' }, h('summary', null, t('allFiles')), files(d.changed.names), d.changed.more ? h('div.dim', null, tn('more', d.changed.more)) : null)]
              : h('div.dim', null, t('noFiles')),
          d.reportCheck && d.reportCheck.unreported.length ? h('div', null, h('div.lbl', null, t('unreported')), files(d.reportCheck.unreported)) : null,
          d.reportCheck && d.reportCheck.notChanged.length ? h('div', null, h('div.lbl', null, t('notChanged')), files(d.reportCheck.notChanged)) : null
        )
      ),
      h(
        'section.panel.sect',
        { 'data-k': 'rounds' },
        h('div.ph', null, icon('list'), t('roundsTitle'), h('span.count', null, d.maxRepairs === null ? tn('rounds', d.rounds.length) : d.repairs > d.maxRepairs ? t('repairsOver', d.maxRepairs) : t('repairsUsed', d.repairs, d.maxRepairs))),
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
                      h('div.rh', null, icon(x.kind === 'review' ? 'eye' : 'code'), t(x.kind === 'review' ? 'verdict' : 'report'), x.running ? null : h(`span.tag.${x.kind !== 'review' ? 'q' : x.came.result === 'pass' ? 'ok' : x.came.result === 'fail' ? 'bad' : 'q'}`, null, cameWords(x.came, x.kind === 'review'))),
                      runFacts(x, x.came),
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
        return h(`a${r.slug === p.slug ? '.on' : ''}`, { href: href(p.slug), 'data-k': p.slug }, h(`i.dot${c === 'q' ? '' : '.' + c}`), h('span', null, rec('span.nm', p.name || p.folder), h('span.st', null, t(k), p.stage && !p.stage.allClosed ? `${t('comma')}${stageText(p.stage)}` : '', p.mandate ? `${t('comma')}${t('mandateBadge', tv('mb_', p.mandate.state))}` : '')));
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
  /** A project's name as the home screen knows it; its address until then. */
  const nameOf = slug => {
    const hd = SNAP ? SNAP.home : st.homeMeta,
      p = hd && hd.projects.find(x => x.slug === slug);
    return (p && (p.name || p.folder)) || slug;
  };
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
    else if (r.slug && unread(d)) body = project(d, r);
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
    if (e.target.closest('a[href^="#"]')) byLink = true;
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
      // "Copied" is said only when it was. When the browser refuses, the words are selected for the owner to copy, and the page says so.
      const said = (ok, no) => {
        S.copied = ok;
        S.notCopied = no;
        draw();
        clearTimeout(said.t);
        if (ok) said.t = setTimeout(() => ((S.copied = null), draw()), 1500);
      };
      const select = () => {
        const w = el.parentElement.querySelector('.w'),
          g = window.getSelection(),
          range = document.createRange();
        range.selectNodeContents(w);
        g.removeAllRanges();
        g.addRange(range);
        let ok = false;
        try {
          ok = document.execCommand('copy');
        } catch {}
        if (ok) g.removeAllRanges();
        said(ok ? ds.copy : null, ok ? null : ds.copy);
      };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(ds.copy).then(() => said(ds.copy, null), select);
      else select();
      return;
    }
    S.notCopied = null;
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
  // Where the reader was on each screen. A link opens a screen at its top; Back and Forward return to where he was on it.
  const was = new Map();
  let byLink = false;
  window.addEventListener(
    'scroll',
    () => {
      if (st.loadedFor && st.loadedFor === pathOf(parse())) was.set(st.loadedFor, window.scrollY);
    },
    { passive: true }
  );
  window.addEventListener('hashchange', () => {
    const before = st.loadedFor,
      to = pathOf(parse()),
      y = byLink ? 0 : was.get(to) || 0;
    byLink = false;
    if (to !== before) {
      S.side = false;
      app.style.minHeight = '';
    }
    load().then(() => {
      if (to === before) return;
      if (y) app.style.minHeight = `${y + window.innerHeight}px`;
      window.scrollTo(0, y);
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
