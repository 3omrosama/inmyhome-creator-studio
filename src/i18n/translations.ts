import type { DomainId, Locale, ModuleId, AiTaskType } from '../types/studio';

export interface TranslationDictionary {
  brand: {
    name: string;
    subtitle: string;
  };
  common: {
    darkMode: string;
    lightMode: string;
    language: string;
    signOut: string;
    refresh: string;
    save: string;
    saving: string;
    saved: string;
    loading: string;
    error: string;
    configured: string;
    notConfigured: string;
    implemented: string;
    planned: string;
    active: string;
    disabled: string;
    healthy: string;
    untested: string;
    failed: string;
    success: string;
    denied: string;
    searchPlaceholder: string;
    allOutcomes: string;
    noDataYet: string;
    phaseLabel: string;
    moduleNumber: string;
  };
  auth: {
    bootstrapTitle: string;
    bootstrapDesc: string;
    loginTitle: string;
    loginDesc: string;
    passcodeDesc: string;
    displayName: string;
    email: string;
    password: string;
    passcode: string;
    createAdminBtn: string;
    signInBtn: string;
    securityNote: string;
  };
  domains: Record<DomainId, string>;
  modules: Record<ModuleId, { title: string; shortDesc: string }>;
  tasks: Record<AiTaskType, string>;
  dashboard: {
    heading: string;
    subheading: string;
    kpiPhase: string;
    kpiPhaseDetail: string;
    kpiAiProviders: string;
    kpiAiDetail: string;
    kpiYoutube: string;
    kpiYoutubeDetail: string;
    kpiAudit: string;
    kpiAuditDetail: string;
    providerSectionTitle: string;
    providerSectionAction: string;
    youtubeReadinessTitle: string;
    youtubeReadinessEmpty: string;
    youtubeAuditNoticeTitle: string;
    youtubeAuditNoticeBody: string;
    securityPostureTitle: string;
    recentAuditTitle: string;
    viewAllLogs: string;
    noAuditYet: string;
  };
  aiSettings: {
    heading: string;
    subheading: string;
    envNoticeTitle: string;
    envNoticeBody: string;
    providersTitle: string;
    testConnection: string;
    testing: string;
    defaultModel: string;
    envVariable: string;
    capabilities: string;
    capStreaming: string;
    capJson: string;
    capVision: string;
    capAudio: string;
    routingTitle: string;
    routingDesc: string;
    taskColumn: string;
    providerColumn: string;
    modelColumn: string;
    verifierTitle: string;
    verifierDesc: string;
    verifierPromptLabel: string;
    verifierPromptPlaceholder: string;
    verifierRunBtn: string;
    verifierRunning: string;
    verifierResultLabel: string;
    usageTitle: string;
    usageEmpty: string;
    colTime: string;
    colTask: string;
    colProviderModel: string;
    colTokens: string;
    colLatency: string;
    colStatus: string;
  };
  appSettings: {
    heading: string;
    subheading: string;
    workspaceSection: string;
    workspaceName: string;
    defaultLocale: string;
    defaultTheme: string;
    timezone: string;
    quotaHardStop: string;
    quotaHardStopHint: string;
    governanceSection: string;
    requireApprovalLabel: string;
    requireApprovalDesc: string;
    invalidateEditLabel: string;
    invalidateEditDesc: string;
    lockedInvariant: string;
    envSection: string;
    auditSection: string;
    auditDesc: string;
    colActor: string;
    colAction: string;
    colResource: string;
    colOutcome: string;
  };
  plannedView: {
    statusBanner: string;
    capabilitiesTitle: string;
    dependenciesTitle: string;
    credentialsTitle: string;
    complianceTitle: string;
    noMockGuarantee: string;
    goToAiSettings: string;
    goToDashboard: string;
  };
}

export const TRANSLATIONS: Record<Locale, TranslationDictionary> = {
  en: {
    brand: {
      name: 'NDS Creator Studio',
      subtitle: 'Self-Hosted YouTube Platform',
    },
    common: {
      darkMode: 'Dark',
      lightMode: 'Light',
      language: 'العربية',
      signOut: 'Sign Out',
      refresh: 'Refresh',
      save: 'Save Changes',
      saving: 'Saving...',
      saved: 'Saved',
      loading: 'Loading...',
      error: 'Error',
      configured: 'Configured',
      notConfigured: 'Not Configured',
      implemented: 'Implemented',
      planned: 'Planned',
      active: 'Enabled',
      disabled: 'Disabled',
      healthy: 'Verified',
      untested: 'Untested',
      failed: 'Failed',
      success: 'Success',
      denied: 'Denied',
      searchPlaceholder: 'Filter by action, actor, or resource...',
      allOutcomes: 'All Outcomes',
      noDataYet: 'No records yet',
      phaseLabel: 'Phase',
      moduleNumber: 'Module',
    },
    auth: {
      bootstrapTitle: 'Initialize Studio Administrator',
      bootstrapDesc: 'Create the primary administrator account for this self-hosted NDS Creator Studio instance. Credentials are hashed server-side with scrypt.',
      loginTitle: 'Sign In to NDS Creator Studio',
      loginDesc: 'Authenticate with your administrator credentials. Session tokens remain strictly in memory and are never persisted in browser storage.',
      passcodeDesc: 'This instance is secured by an external ADMIN_PASSCODE environment secret.',
      displayName: 'Administrator Name',
      email: 'Email Address',
      password: 'Password',
      passcode: 'Admin Passcode',
      createAdminBtn: 'Create Administrator & Continue',
      signInBtn: 'Sign In',
      securityNote: 'API keys and OAuth tokens are never stored in browser localStorage. All authentication events are recorded in the immutable audit log.',
    },
    domains: {
      overview: 'Overview',
      channels: 'Channels',
      'ai-creation': 'AI Creation',
      intelligence: 'Intelligence',
      production: 'Production',
      governance: 'Governance',
      system: 'System',
    },
    modules: {
      dashboard: {
        title: 'Dashboard',
        shortDesc: 'Live operational overview, integration readiness, AI gateway status, and recent audit activity.',
      },
      'youtube-accounts': {
        title: 'YouTube Accounts & Channels',
        shortDesc: 'Google OAuth 2.0 connection vault, multi-channel discovery, encrypted refresh tokens, and daily quota ledger.',
      },
      'ai-content-studio': {
        title: 'AI Content Studio',
        shortDesc: 'Unified ideation workspace orchestrated through the provider-agnostic AI gateway.',
      },
      'script-writer': {
        title: 'Script Writer',
        shortDesc: 'Versioned bilingual long-form and Shorts script editor with streaming AI generation.',
      },
      'hook-generator': {
        title: 'Hook Generator & Scoring',
        shortDesc: 'Opening-hook ideation with structured rubric scoring across retention and clarity dimensions.',
      },
      'title-thumbnail': {
        title: 'Title & Thumbnail Analyzer',
        shortDesc: 'Multimodal title and thumbnail legibility, contrast, and curiosity-gap evaluation.',
      },
      'seo-assistant': {
        title: 'SEO Assistant',
        shortDesc: 'Search-intent keyword research, description structuring, and metadata optimization for Arabic and English.',
      },
      'channel-analytics': {
        title: 'Channel Analytics',
        shortDesc: 'Cached YouTube Analytics API time-series views, watch time, subscriber deltas, and video comparisons.',
      },
      'audience-retention': {
        title: 'Audience Retention Analysis',
        shortDesc: 'Second-by-second retention curve diagnostics highlighting intro drop-offs and replay spikes.',
      },
      'competitor-intelligence': {
        title: 'Competitor Intelligence',
        shortDesc: 'Quota-guarded watchlist tracking competitor upload cadence, title formats, and breakout videos.',
      },
      'content-calendar': {
        title: 'Content Calendar',
        shortDesc: 'Multi-channel editorial schedule tracking production stages from idea to approval-gated publish.',
      },
      'comments-intelligence': {
        title: 'Comments Intelligence',
        shortDesc: 'Comment ingestion and AI clustering for audience questions, feedback themes, and content ideas.',
      },
      'video-processing': {
        title: 'Video Processing',
        shortDesc: 'Isolated Python + FFmpeg media pipeline via Redis/BullMQ for probing, transcoding, and audio extraction.',
      },
      'shorts-discovery': {
        title: 'Shorts Discovery',
        shortDesc: 'Highlight segment detection and 9:16 vertical clip rendering from long-form studio masters.',
      },
      'chapters-generator': {
        title: 'Chapters Generator',
        shortDesc: 'Transcript-driven YouTube timestamped chapter generation ready for release descriptions.',
      },
      'publishing-workflow': {
        title: 'Publishing Workflow',
        shortDesc: 'Idempotent resumable YouTube uploads strictly gated behind verified content-hashed approvals.',
      },
      'approval-management': {
        title: 'Approval Management',
        shortDesc: 'Explicit pre-publish review queue with SHA-256 content digests and automatic invalidation on edit.',
      },
      'ai-provider-settings': {
        title: 'AI Provider Settings',
        shortDesc: 'Multi-provider abstraction registry, live server-side verification, task model routing, and real usage telemetry.',
      },
      'application-settings': {
        title: 'Application Settings',
        shortDesc: 'Workspace preferences, security invariants, externalized environment readiness, and immutable audit logs.',
      },
    },
    tasks: {
      content_ideation: 'Content Ideation',
      script_writing: 'Script Writing',
      hook_generation_scoring: 'Hook Generation & Scoring',
      title_thumbnail_analysis: 'Title & Thumbnail Analysis',
      seo_optimization: 'SEO Optimization',
      comment_intelligence: 'Comments Intelligence',
      chapters_generation: 'Chapters Generation',
      shorts_discovery: 'Shorts Discovery',
    },
    dashboard: {
      heading: 'Studio Overview',
      subheading: 'Phase 1 Core Platform active. Real server telemetry and integration status — zero simulated YouTube data.',
      kpiPhase: 'Implementation Phase',
      kpiPhaseDetail: 'Core shell, auth, audit & AI gateway active',
      kpiAiProviders: 'Active AI Providers',
      kpiAiDetail: 'Configured in server environment',
      kpiYoutube: 'Connected YouTube Channels',
      kpiYoutubeDetail: 'Scheduled for Phase 2 real OAuth',
      kpiAudit: 'Audit Events Logged',
      kpiAuditDetail: 'Immutable server-side trail',
      providerSectionTitle: 'AI Provider Gateway Status',
      providerSectionAction: 'Configure Providers',
      youtubeReadinessTitle: 'YouTube Integration Readiness',
      youtubeReadinessEmpty: 'No YouTube accounts connected. Real Google OAuth 2.0 channel sync is scheduled for Phase 2 and requires valid Google Cloud OAuth credentials.',
      youtubeAuditNoticeTitle: 'YouTube Compliance Audit Requirement',
      youtubeAuditNoticeBody: 'Google restricts unverified projects created after July 28, 2020 to private-only video uploads via videos.insert until a YouTube API Services Compliance Audit is approved. Testing-mode OAuth refresh tokens also expire every 7 days.',
      securityPostureTitle: 'Security & Governance Invariants',
      recentAuditTitle: 'Recent Audit Trail',
      viewAllLogs: 'View Full Audit Log',
      noAuditYet: 'No audit events recorded yet.',
    },
    aiSettings: {
      heading: 'AI Provider Settings',
      subheading: 'Manage vendor-agnostic provider adapters, run live connection verification, and map creator tasks to specific models.',
      envNoticeTitle: 'Externalized Server-Side Credentials',
      envNoticeBody: 'API keys are read strictly from server environment variables (GEMINI_API_KEY, OPENAI_API_KEY) and never entered in browser forms or stored in localStorage.',
      providersTitle: 'Registered Provider Adapters',
      testConnection: 'Test Connection',
      testing: 'Testing...',
      defaultModel: 'Default Model',
      envVariable: 'Server Env Var',
      capabilities: 'Capabilities',
      capStreaming: 'Streaming',
      capJson: 'Structured JSON',
      capVision: 'Vision',
      capAudio: 'Audio',
      routingTitle: 'Task-to-Model Routing Matrix',
      routingDesc: 'Business modules invoke semantic tasks through AiOrchestrator without coupling to any single AI vendor.',
      taskColumn: 'Creator Task',
      providerColumn: 'Assigned Provider',
      modelColumn: 'Target Model',
      verifierTitle: 'Live Gateway Verification',
      verifierDesc: 'Execute a real prompt through the active task route to verify provider abstraction, response quality, and token accounting.',
      verifierPromptLabel: 'Verification Prompt',
      verifierPromptPlaceholder: 'Example: Suggest 3 high-retention opening hooks for a YouTube video about self-hosted Docker workflows.',
      verifierRunBtn: 'Run Routed Verification',
      verifierRunning: 'Running via AI Gateway...',
      verifierResultLabel: 'Verified Provider Output',
      usageTitle: 'Verified AI Usage Log',
      usageEmpty: 'No live AI provider calls recorded yet. Run a connection test or routed prompt above to record real latency and token metrics.',
      colTime: 'Timestamp',
      colTask: 'Task',
      colProviderModel: 'Provider / Model',
      colTokens: 'Tokens',
      colLatency: 'Latency',
      colStatus: 'Status',
    },
    appSettings: {
      heading: 'Application Settings',
      subheading: 'Configure workspace defaults, review mandatory publishing safety invariants, and inspect the immutable audit trail.',
      workspaceSection: 'Workspace Preferences',
      workspaceName: 'Studio Workspace Name',
      defaultLocale: 'Default Interface Language',
      defaultTheme: 'Default Interface Theme',
      timezone: 'Scheduling Timezone',
      quotaHardStop: 'YouTube Daily Quota Safety Ceiling (%)',
      quotaHardStopHint: 'Background sync jobs pause above this threshold to preserve daily quota headroom for approved uploads.',
      governanceSection: 'Publishing Governance Invariants',
      requireApprovalLabel: 'Require Explicit Pre-Publish Approval',
      requireApprovalDesc: 'Publishing execution is blocked unless an active ApprovalRecord exists for the release candidate.',
      invalidateEditLabel: 'Auto-Invalidate Approval on Content Modification',
      invalidateEditDesc: 'Any change to title, description, tags, thumbnail, or video asset alters the SHA-256 digest and forces re-approval.',
      lockedInvariant: 'Enforced by Architecture',
      envSection: 'Externalized Infrastructure Readiness',
      auditSection: 'Immutable Security Audit Log',
      auditDesc: 'All sensitive operations — authentication, provider tests, routing changes, and settings mutations — are recorded server-side.',
      colActor: 'Actor',
      colAction: 'Action',
      colResource: 'Resource',
      colOutcome: 'Outcome',
    },
    plannedView: {
      statusBanner: 'Planned Module — Not Yet Implemented',
      capabilitiesTitle: 'Planned Architecture & Scope',
      dependenciesTitle: 'Technical & Phase Dependencies',
      credentialsTitle: 'External Credentials & Configuration Required',
      complianceTitle: 'YouTube API Compliance & Verification Notes',
      noMockGuarantee: 'In accordance with NDS Creator Studio engineering rules, this module renders an honest architectural blueprint until its implementation phase begins — no mock YouTube data, simulated OAuth, or non-functional action stubs are displayed.',
      goToAiSettings: 'Open AI Provider Settings',
      goToDashboard: 'Return to Dashboard',
    },
  },
  ar: {
    brand: {
      name: 'NDS Creator Studio',
      subtitle: 'منصة إدارة قنوات يوتيوب ذاتية الاستضافة',
    },
    common: {
      darkMode: 'داكن',
      lightMode: 'فاتح',
      language: 'English',
      signOut: 'تسجيل الخروج',
      refresh: 'تحديث',
      save: 'حفظ التغييرات',
      saving: 'جارٍ الحفظ...',
      saved: 'تم الحفظ',
      loading: 'جارٍ التحميل...',
      error: 'خطأ',
      configured: 'مُعدّ',
      notConfigured: 'غير مُعدّ',
      implemented: 'مُنفّذ',
      planned: 'مخطط',
      active: 'مُفعّل',
      disabled: 'معطّل',
      healthy: 'تم التحقق',
      untested: 'غير مختبر',
      failed: 'فشل',
      success: 'نجاح',
      denied: 'مرفوض',
      searchPlaceholder: 'تصفية حسب الإجراء أو المستخدم أو المورد...',
      allOutcomes: 'كل النتائج',
      noDataYet: 'لا توجد سجلات بعد',
      phaseLabel: 'المرحلة',
      moduleNumber: 'الوحدة',
    },
    auth: {
      bootstrapTitle: 'تهيئة حساب مدير المنصة',
      bootstrapDesc: 'أنشئ حساب المدير الرئيسي لنسخة NDS Creator Studio ذاتية الاستضافة. تُشفّر كلمة المرور على الخادم باستخدام scrypt.',
      loginTitle: 'تسجيل الدخول إلى NDS Creator Studio',
      loginDesc: 'سجّل الدخول ببيانات المدير. تبقى رموز الجلسة في الذاكرة فقط ولا تُحفظ إطلاقاً في تخزين المتصفح.',
      passcodeDesc: 'هذه النسخة محمية برمز مرور خارجي مضبوط عبر متغير البيئة ADMIN_PASSCODE.',
      displayName: 'اسم المدير',
      email: 'البريد الإلكتروني',
      password: 'كلمة المرور',
      passcode: 'رمز مرور المدير',
      createAdminBtn: 'إنشاء حساب المدير والمتابعة',
      signInBtn: 'تسجيل الدخول',
      securityNote: 'لا تُحفظ مفاتيح API أو رموز OAuth في localStorage أبداً. جميع عمليات المصادقة تُسجّل في سجل التدقيق غير القابل للتعديل.',
    },
    domains: {
      overview: 'نظرة عامة',
      channels: 'القنوات',
      'ai-creation': 'الإنتاج بالذكاء الاصطناعي',
      intelligence: 'التحليلات والذكاء',
      production: 'الإنتاج والمعالجة',
      governance: 'الحوكمة والنشر',
      system: 'النظام',
    },
    modules: {
      dashboard: {
        title: 'لوحة التحكم',
        shortDesc: 'نظرة تشغيلية حقيقية على جاهزية النظام، مزودي الذكاء الاصطناعي، حالة الربط، وآخر أحداث التدقيق.',
      },
      'youtube-accounts': {
        title: 'حسابات وقنوات يوتيوب',
        shortDesc: 'خزنة ربط Google OAuth 2.0 المشفرة، اكتشاف القنوات، تدوير الرموز، ومتابعة حصص YouTube API.',
      },
      'ai-content-studio': {
        title: 'استوديو المحتوى بالذكاء الاصطناعي',
        shortDesc: 'مساحة توليد الأفكار وتخطيط الحلقات عبر بوابة الذكاء الاصطناعي المستقلة عن المزودين.',
      },
      'script-writer': {
        title: 'كاتب النصوص',
        shortDesc: 'محرر نصوص بإصدارات متعددة للعربية والإنجليزية مع بث مباشر للتوليد بالذكاء الاصطناعي.',
      },
      'hook-generator': {
        title: 'مولّد وتقييم الخطافات',
        shortDesc: 'توليد مقدمات جذابة وتقييمها وفق معايير الاحتفاظ بالمشاهد والوضوح.',
      },
      'title-thumbnail': {
        title: 'محلل العناوين والصور المصغرة',
        shortDesc: 'تقييم متعدد الوسائط لوضوح الصورة المصغرة وتباينها وجاذبية العنوان.',
      },
      'seo-assistant': {
        title: 'مساعد السيو (SEO)',
        shortDesc: 'تحسين الكلمات المفتاحية وهيكلة الوصف والوسوم لمحرك بحث يوتيوب بالعربية والإنجليزية.',
      },
      'channel-analytics': {
        title: 'تحليلات القناة',
        shortDesc: 'مؤشرات الأداء المتزامنة من YouTube Analytics API للمشاهدات وساعات المشاهدة ونمو المشتركين.',
      },
      'audience-retention': {
        title: 'تحليل احتفاظ الجمهور',
        shortDesc: 'تشخيص منحنى الاحتفاظ ثانية بثانية لكشف نقاط الهبوط واللحظات الأكثر إعادة.',
      },
      'competitor-intelligence': {
        title: 'ذكاء المنافسين',
        shortDesc: 'مراقبة قنوات المنافسين ووتيرة النشر وأنماط العناوين ضمن حدود حصة API.',
      },
      'content-calendar': {
        title: 'تقويم المحتوى',
        shortDesc: 'جدولة المحتوى عبر القنوات وتتبع المراحل من الفكرة حتى النشر المعتمد.',
      },
      'comments-intelligence': {
        title: 'ذكاء التعليقات',
        shortDesc: 'تجميع تعليقات الجمهور وتصنيف الأسئلة والمقترحات والانطباعات بالذكاء الاصطناعي.',
      },
      'video-processing': {
        title: 'معالجة الفيديو',
        shortDesc: 'خط معالجة معزول عبر Python و FFmpeg و Redis/BullMQ للفحص والتحويل واستخراج الصوت.',
      },
      'shorts-discovery': {
        title: 'اكتشاف مقاطع Shorts',
        shortDesc: 'رصد اللحظات البارزة وقصها بصيغة عمودية 9:16 من الفيديوهات الطويلة.',
      },
      'chapters-generator': {
        title: 'مولّد الفصول الزمنية',
        shortDesc: 'توليد فصول يوتيوب زمنية دقيقة من التفريغ النصي جاهزة لوصف الفيديو.',
      },
      'publishing-workflow': {
        title: 'سير عمل النشر',
        shortDesc: 'رفع الفيديوهات بشكل مستأنف ومضمون ضد التكرار ومقيّد بموافقة صريحة وموقّعة رقمياً.',
      },
      'approval-management': {
        title: 'إدارة الموافقات',
        shortDesc: 'قائمة مراجعة صريحة قبل النشر ببصمة SHA-256 مع إبطال تلقائي للموافقة عند أي تعديل.',
      },
      'ai-provider-settings': {
        title: 'إعدادات مزودي الذكاء الاصطناعي',
        shortDesc: 'إدارة واجهة المزودين الموحدة، اختبار الاتصال المباشر، توجيه المهام للنماذج، وسجل الاستهلاك الفعلي.',
      },
      'application-settings': {
        title: 'إعدادات التطبيق',
        shortDesc: 'تفضيلات مساحة العمل، ثوابت الأمان والحوكمة، جاهزية البيئة الخارجية، وسجل التدقيق غير القابل للتعديل.',
      },
    },
    tasks: {
      content_ideation: 'توليد أفكار المحتوى',
      script_writing: 'كتابة النصوص',
      hook_generation_scoring: 'توليد وتقييم الخطافات',
      title_thumbnail_analysis: 'تحليل العنوان والصورة المصغرة',
      seo_optimization: 'تحسين محركات البحث (SEO)',
      comment_intelligence: 'تحليل التعليقات',
      chapters_generation: 'توليد الفصول الزمنية',
      shorts_discovery: 'اكتشاف مقاطع Shorts',
    },
    dashboard: {
      heading: 'نظرة عامة على الاستوديو',
      subheading: 'المرحلة الأولى من البنية الأساسية نشطة. جميع المؤشرات تعكس حالة الخادم الفعلية دون أي بيانات يوتيوب وهمية.',
      kpiPhase: 'مرحلة التنفيذ الحالية',
      kpiPhaseDetail: 'الواجهة، المصادقة، التدقيق، وبوابة الذكاء الاصطناعي',
      kpiAiProviders: 'مزودو الذكاء الاصطناعي النشطون',
      kpiAiDetail: 'مُعدّون في متغيرات بيئة الخادم',
      kpiYoutube: 'قنوات يوتيوب المتصلة',
      kpiYoutubeDetail: 'مجدولة للمرحلة الثانية عبر OAuth حقيقي',
      kpiAudit: 'أحداث سجل التدقيق',
      kpiAuditDetail: 'سجل خادمي غير قابل للتعديل',
      providerSectionTitle: 'حالة بوابة مزودي الذكاء الاصطناعي',
      providerSectionAction: 'إدارة المزودين',
      youtubeReadinessTitle: 'جاهزية التكامل مع يوتيوب',
      youtubeReadinessEmpty: 'لا توجد حسابات يوتيوب متصلة حالياً. ربط Google OAuth 2.0 الحقيقي ومزامنة القنوات مجدولان للمرحلة الثانية ويتطلبان بيانات مشروع Google Cloud.',
      youtubeAuditNoticeTitle: 'متطلب تدقيق الامتثال لـ YouTube API',
      youtubeAuditNoticeBody: 'تقيد Google المشاريع غير الموثّقة المنشأة بعد 28 يوليو 2020 برفع الفيديوهات بوضع «خاص» فقط عبر videos.insert حتى اجتياز تدقيق امتثال YouTube API Services. كما تنتهي صلاحية رموز التحديث في وضع الاختبار كل 7 أيام.',
      securityPostureTitle: 'ثوابت الأمان والحوكمة',
      recentAuditTitle: 'أحدث عمليات سجل التدقيق',
      viewAllLogs: 'عرض السجل الكامل',
      noAuditYet: 'لا توجد أحداث تدقيق مسجلة بعد.',
    },
    aiSettings: {
      heading: 'إعدادات مزودي الذكاء الاصطناعي',
      subheading: 'إدارة محوّلات المزودين المستقلين، التحقق الفعلي من الاتصال، وتوجيه مهام الإنتاج إلى النماذج المناسبة.',
      envNoticeTitle: 'بيانات الاعتماد محفوظة خارجياً على الخادم',
      envNoticeBody: 'تُقرأ مفاتيح API حصرياً من متغيرات بيئة الخادم (GEMINI_API_KEY و OPENAI_API_KEY) ولا تُدخل في نماذج المتصفح ولا تُحفظ في localStorage.',
      providersTitle: 'محوّلات المزودين المسجّلة',
      testConnection: 'اختبار الاتصال',
      testing: 'جارٍ الاختبار...',
      defaultModel: 'النموذج الافتراضي',
      envVariable: 'متغير البيئة على الخادم',
      capabilities: 'القدرات',
      capStreaming: 'بث مباشر',
      capJson: 'JSON مهيكل',
      capVision: 'رؤية متعددة الوسائط',
      capAudio: 'مدخلات صوتية',
      routingTitle: 'مصفوفة توجيه المهام إلى النماذج',
      routingDesc: 'تستدعي وحدات العمل مهام دلالية عبر AiOrchestrator دون ارتباط مباشر بأي مزود محدد.',
      taskColumn: 'مهمة الإنتاج',
      providerColumn: 'المزود المعيّن',
      modelColumn: 'النموذج المستهدف',
      verifierTitle: 'التحقق المباشر من بوابة الذكاء الاصطناعي',
      verifierDesc: 'أرسل مطالبة فعلية عبر مسار المهمة النشط للتحقق من طبقة التجريد وزمن الاستجابة وحساب الرموز.',
      verifierPromptLabel: 'مطالبة الاختبار',
      verifierPromptPlaceholder: 'مثال: اقترح 3 خطافات افتتاحية قوية لفيديو يوتيوب حول بناء بيئة Docker ذاتية الاستضافة.',
      verifierRunBtn: 'تشغيل التحقق عبر البوابة',
      verifierRunning: 'جارٍ التنفيذ عبر البوابة...',
      verifierResultLabel: 'مخرجات المزود الفعلية',
      usageTitle: 'سجل استهلاك الذكاء الاصطناعي الفعلي',
      usageEmpty: 'لم تُسجّل مكالمات ذكاء اصطناعي بعد. نفّذ اختبار اتصال أو مطالبة تحقق أعلاه لتسجيل زمن الاستجابة والرموز.',
      colTime: 'الوقت',
      colTask: 'المهمة',
      colProviderModel: 'المزود / النموذج',
      colTokens: 'الرموز',
      colLatency: 'الاستجابة',
      colStatus: 'الحالة',
    },
    appSettings: {
      heading: 'إعدادات التطبيق',
      subheading: 'تخصيص تفضيلات مساحة العمل، مراجعة ثوابت أمان النشر، وتصفح سجل التدقيق غير القابل للتعديل.',
      workspaceSection: 'تفضيلات مساحة العمل',
      workspaceName: 'اسم مساحة العمل',
      defaultLocale: 'اللغة الافتراضية للواجهة',
      defaultTheme: 'المظهر الافتراضي للواجهة',
      timezone: 'المنطقة الزمنية للجدولة',
      quotaHardStop: 'سقف أمان حصة YouTube API اليومية (%)',
      quotaHardStopHint: 'تتوقف مهام المزامنة الخلفية عند تجاوز هذا الحد للحفاظ على رصيد الحصة لعمليات النشر المعتمدة.',
      governanceSection: 'ثوابت حوكمة النشر',
      requireApprovalLabel: 'اشتراط الموافقة الصريحة قبل النشر',
      requireApprovalDesc: 'يُمنع تنفيذ النشر على يوتيوب ما لم يوجد سجل موافقة نشط ومطابق لمرشّح النشر.',
      invalidateEditLabel: 'إبطال الموافقة تلقائياً عند أي تعديل',
      invalidateEditDesc: 'أي تعديل على العنوان أو الوصف أو الوسوم أو الصورة المصغرة أو ملف الفيديو يغيّر بصمة SHA-256 ويفرض إعادة الموافقة.',
      lockedInvariant: 'مفروض معمارياً',
      envSection: 'جاهزية البنية التحتية الخارجية',
      auditSection: 'سجل التدقيق الأمني غير القابل للتعديل',
      auditDesc: 'تُسجّل جميع العمليات الحساسة — تسجيل الدخول، اختبارات المزودين، تغييرات التوجيه، وتحديث الإعدادات — على الخادم.',
      colActor: 'المنفّذ',
      colAction: 'الإجراء',
      colResource: 'المورد',
      colOutcome: 'النتيجة',
    },
    plannedView: {
      statusBanner: 'وحدة مخططة — لم يبدأ تنفيذها بعد',
      capabilitiesTitle: 'النطاق والمعمارية المخططة',
      dependenciesTitle: 'الاعتماديات التقنية والمرحلية',
      credentialsTitle: 'بيانات الاعتماد والإعدادات الخارجية المطلوبة',
      complianceTitle: 'ملاحظات امتثال وتوثيق YouTube API',
      noMockGuarantee: 'التزاماً بقواعد هندسة NDS Creator Studio، تعرض هذه الوحدة مخططاً معمارياً صريحاً حتى بدء مرحلتها التنفيذية — دون بيانات يوتيوب وهمية أو مصادقة OAuth صورية أو أزرار غير فعالة.',
      goToAiSettings: 'فتح إعدادات مزودي الذكاء الاصطناعي',
      goToDashboard: 'العودة إلى لوحة التحكم',
    },
  },
};
