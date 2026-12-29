import {
  Activity,
  BarChart3,
  Bot,
  CalendarDays,
  CheckSquare,
  Clapperboard,
  Cpu,
  FileText,
  Film,
  FolderKanban,
  History,
  Image,
  LayoutDashboard,
  ListOrdered,
  MessageSquareText,
  Scissors,
  Search,
  Settings,
  Sparkles,
  Terminal,
  UploadCloud,
  Youtube,
  type LucideIcon,
} from 'lucide-react';
import type { DomainId, Locale, ModuleId } from '../types/studio';

export interface ModuleBlueprint {
  id: ModuleId;
  number: number;
  domain: DomainId;
  icon: LucideIcon;
  status: 'implemented' | 'planned';
  phase: number;
  capabilities: Record<Locale, string[]>;
  dependencies: Record<Locale, string[]>;
  externalCredentials: Record<Locale, string[]>;
  youtubeComplianceNote?: Record<Locale, string>;
}

export const DOMAIN_ORDER: DomainId[] = [
  'overview',
  'channels',
  'ai-creation',
  'intelligence',
  'production',
  'governance',
  'system',
];

export const MODULE_REGISTRY: ModuleBlueprint[] = [
  {
    id: 'dashboard',
    number: 1,
    domain: 'overview',
    icon: LayoutDashboard,
    status: 'implemented',
    phase: 1,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'youtube-accounts',
    number: 2,
    domain: 'channels',
    icon: Youtube,
    status: 'implemented',
    phase: 2,
    capabilities: {
      en: [
        'Real Google OAuth 2.0 Authorization Code + PKCE connection flow',
        'AES-256-GCM encrypted access/refresh token vault with Redis refresh lock',
        'Multi-channel discovery, manual/scheduled metadata sync, and ETag caching',
        'Real-time YouTube Data API v3 daily quota ledger with configurable safety stop',
      ],
      ar: [
        'ربط حقيقي عبر Google OAuth 2.0 مع PKCE وحالة CSRF موقّعة',
        'تخزين رموز الوصول والتحديث مشفّرة بـ AES-256-GCM مع قفل تدوير متزامن',
        'اكتشاف القنوات المتعددة ومزامنة البيانات باستخدام ETag لتقليل استهلاك الحصة',
        'دفتر استهلاك يومي لحظي لحصة YouTube Data API v3 مع سقف أمان قابل للضبط',
      ],
    },
    dependencies: {
      en: ['Phase 1 encryption vault & audit logging', 'PostgreSQL youtube_accounts & youtube_quota_ledger tables'],
      ar: ['خزنة التشفير وسجل التدقيق من المرحلة الأولى', 'جداول youtube_accounts و youtube_quota_ledger في PostgreSQL'],
    },
    externalCredentials: {
      en: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REDIRECT_URI', 'Google Cloud Project with YouTube Data API v3 enabled'],
      ar: ['YOUTUBE_CLIENT_ID', 'YOUTUBE_CLIENT_SECRET', 'YOUTUBE_REDIRECT_URI', 'مشروع Google Cloud مفعّل به YouTube Data API v3'],
    },
    youtubeComplianceNote: {
      en: 'While the Google OAuth consent screen remains in Testing mode, refresh tokens expire every 7 days. Moving to Production requires Google OAuth verification.',
      ar: 'بينما تبقى شاشة موافقة Google OAuth في وضع الاختبار، تنتهي صلاحية رموز التحديث كل 7 أيام. الانتقال للإنتاج يتطلب توثيق Google OAuth.',
    },
  },
  {
    id: 'ai-content-studio',
    number: 3,
    domain: 'ai-creation',
    icon: Sparkles,
    status: 'implemented',
    phase: 7,
    capabilities: {
      en: [
        'Guided end-to-end creation lifecycle from idea and structured brief through review, Draft Library save, and publishing package handoff',
        'Orchestrates existing AI Gateway, Script Writer, Hook Lab, Title & Thumbnail Lab, SEO Studio, Draft Library, and Publishing Workflow without duplication',
        'Variant history, explicit selection, no-silent-overwrite protection for user edits, partial-failure retry/cancel, and AI usage breakdown',
      ],
      ar: [
        'دورة حياة موجهة من الفكرة والموجز المنظم حتى المراجعة والحفظ في مكتبة المسودات والتسليم لحزمة النشر',
        'تنسق بوابة الذكاء الاصطناعي وكاتب السيناريو ومختبر المقدمات والعناوين والسيو ومكتبة المسودات وسير عمل النشر دون تكرار',
        'سجل نسخ بديلة واختيار صريح وحماية تعديلات المستخدم من الاستبدال التلقائي وإعادة المحاولة للخطوات الفاشلة وملخص الاستهلاك',
      ],
    },
    dependencies: {
      en: [
        'Phase 1 AI Provider Gateway & PostgreSQL session/audit layer',
        'Phase 3 AI Content Engine & Content Draft Library',
        'Phase 6 Publishing Package & Approval Workflow (external publishing disabled)',
      ],
      ar: [
        'بوابة مزودي الذكاء الاصطناعي وطبقة الجلسات والتدقيق من المرحلة الأولى',
        'محرك المحتوى بالذكاء الاصطناعي ومكتبة المسودات من المرحلة الثالثة',
        'سير عمل حزم النشر والموافقات من المرحلة السادسة (النشر الخارجي معطّل)',
      ],
    },
    externalCredentials: {
      en: ['Server-side AI provider key (GEMINI_API_KEY, OPENAI_API_KEY, ANTHROPIC_API_KEY, or CUSTOM_OPENAI_API_KEY) for live generation'],
      ar: ['مفتاح مزود ذكاء اصطناعي على الخادم (GEMINI_API_KEY أو OPENAI_API_KEY أو ANTHROPIC_API_KEY أو CUSTOM_OPENAI_API_KEY) للتوليد المباشر'],
    },
  },
  {
    id: 'script-writer',
    number: 4,
    domain: 'ai-creation',
    icon: FileText,
    status: 'implemented',
    phase: 3,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'hook-generator',
    number: 5,
    domain: 'ai-creation',
    icon: Bot,
    status: 'implemented',
    phase: 3,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'title-thumbnail',
    number: 6,
    domain: 'ai-creation',
    icon: Image,
    status: 'implemented',
    phase: 3,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'seo-assistant',
    number: 7,
    domain: 'ai-creation',
    icon: Search,
    status: 'implemented',
    phase: 3,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'ai-history',
    number: 20,
    domain: 'ai-creation',
    icon: History,
    status: 'implemented',
    phase: 3,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'draft-library',
    number: 21,
    domain: 'production',
    icon: FolderKanban,
    status: 'implemented',
    phase: 3,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'channel-analytics',
    number: 8,
    domain: 'intelligence',
    icon: BarChart3,
    status: 'implemented',
    phase: 2,
    capabilities: {
      en: [
        'Real YouTube Analytics API time-series views, watch time, average view duration, and subscriber growth',
        'PostgreSQL snapshot caching with explicit last-synced timestamps',
        'Multi-period comparison charts with tabular numeral formatting and RTL support',
      ],
      ar: [
        'مزامنة حقيقية من YouTube Analytics API للمشاهدات وساعات المشاهدة ومتوسط مدة المشاهدة والمشتركين',
        'تخزين لقطات تاريخية في PostgreSQL مع عرض وقت آخر مزامنة بدقة',
        'رسوم بيانية للمقارنة الزمنية بأرقام متراصة ودعم كامل للاتجاه RTL',
      ],
    },
    dependencies: {
      en: ['Phase 2 YouTube OAuth connection', 'PostgreSQL channel_analytics_snapshots table'],
      ar: ['ربط Google OAuth من المرحلة الثانية', 'جدول channel_analytics_snapshots في PostgreSQL'],
    },
    externalCredentials: {
      en: ['YouTube Analytics API enabled', 'yt-analytics.readonly OAuth scope granted'],
      ar: ['تفعيل YouTube Analytics API', 'منح صلاحية yt-analytics.readonly عبر OAuth'],
    },
  },
  {
    id: 'audience-retention',
    number: 9,
    domain: 'intelligence',
    icon: Activity,
    status: 'implemented',
    phase: 4,
    capabilities: {
      en: [
        'Normalized audienceWatchRatio curves plotted over video timeline percentages',
        'Automated detection of sharp intro drop-offs and replay spikes',
        'AI-assisted root-cause correlation against video script chapters',
      ],
      ar: [
        'عرض منحنيات audienceWatchRatio على امتداد الخط الزمني للفيديو',
        'اكتشاف آلي لنقاط الهبوط الحاد في المقدمة ولحظات الإعادة المرتفعة',
        'ربط تشخيصي بالذكاء الاصطناعي بين هبوط الاحتفاظ وفصول النص',
      ],
    },
    dependencies: {
      en: ['Phase 2 YouTube OAuth', 'Phase 4 YouTube Analytics API sync'],
      ar: ['ربط YouTube OAuth', 'مزامنة YouTube Analytics API من المرحلة الرابعة'],
    },
    externalCredentials: {
      en: ['YouTube Analytics API enabled with yt-analytics.readonly scope'],
      ar: ['تفعيل YouTube Analytics API مع صلاحية yt-analytics.readonly'],
    },
  },
  {
    id: 'competitor-intelligence',
    number: 10,
    domain: 'intelligence',
    icon: Clapperboard,
    status: 'implemented',
    phase: 4,
    capabilities: {
      en: [
        'Watchlist of public competitor channels synced through quota-guarded Data API endpoints',
        'Upload cadence, outlier view velocity, and title pattern comparison',
        'Strict read-through caching to prevent exhausting the search.list daily quota bucket',
      ],
      ar: [
        'قائمة متابعة لقنوات المنافسين العامة عبر نقاط YouTube Data API محمية بحصة الاستهلاك',
        'مقارنة وتيرة النشر والفيديوهات المتفوقة وأنماط العناوين',
        'تخزين مؤقت صارم لمنع استنزاف حصة search.list اليومية',
      ],
    },
    dependencies: {
      en: ['Phase 2 YoutubeQuotaGuard & Data API client'],
      ar: ['حارس حصص يوتيوب YoutubeQuotaGuard من المرحلة الثانية'],
    },
    externalCredentials: {
      en: ['YouTube Data API v3 credentials with daily quota budget'],
      ar: ['بيانات YouTube Data API v3 ضمن ميزانية الحصة اليومية'],
    },
  },
  {
    id: 'content-calendar',
    number: 11,
    domain: 'production',
    icon: CalendarDays,
    status: 'implemented',
    phase: 6,
    capabilities: {
      en: [
        'Month, Week, and Agenda views with explicit IANA timezone display',
        'Internal schedule conflict detection with reschedule and cancel history',
        'Unscheduled approved package queue and draft visibility (internal only — no external YouTube upload)',
      ],
      ar: [
        'عرض شهري وأسبوعي وقائمة مهام مع دعم صريح للمناطق الزمنية IANA',
        'كشف تعارضات الجدولة الداخلية مع سجل إعادة الجدولة والإلغاء',
        'قائمة الحزم المعتمدة غير المجدولة والمسودات (جدولة داخلية فقط دون رفع خارجي ليوتيوب)',
      ],
    },
    dependencies: {
      en: ['Phase 6 publishing_schedules & approval invalidation workflow'],
      ar: ['جداول publishing_schedules وإبطال الموافقات من المرحلة السادسة'],
    },
    externalCredentials: {
      en: ['None required — operates strictly on local PostgreSQL workspace'],
      ar: ['لا يتطلب بيانات خارجية — يعمل محلياً داخل مساحة العمل'],
    },
  },
  {
    id: 'comments-intelligence',
    number: 12,
    domain: 'intelligence',
    icon: MessageSquareText,
    status: 'implemented',
    phase: 2,
    capabilities: {
      en: [
        'Paginated commentThreads.list ingestion with quota budgeting',
        'AI clustering of viewer questions, sentiment trends, and requested video topics',
        'Direct traceability from every clustered theme back to real YouTube comment IDs',
      ],
      ar: [
        'جلب التعليقات عبر commentThreads.list ضمن ميزانية الحصة اليومية',
        'تصنيف أسئلة الجمهور واتجاهات الانطباع وأفكار الحلقات المطلوبة بالذكاء الاصطناعي',
        'ربط مباشر لكل محور مستخرج بمعرفات تعليقات يوتيوب الأصلية',
      ],
    },
    dependencies: {
      en: ['Phase 2 YouTube Data API client', 'Phase 1 AI Provider Gateway'],
      ar: ['عميل YouTube Data API من المرحلة الثانية', 'بوابة الذكاء الاصطناعي من المرحلة الأولى'],
    },
    externalCredentials: {
      en: ['YouTube Data API v3 + active AI provider key'],
      ar: ['YouTube Data API v3 + مفتاح مزود ذكاء اصطناعي فعّال'],
    },
  },
  {
    id: 'video-processing',
    number: 13,
    domain: 'production',
    icon: Film,
    status: 'implemented',
    phase: 5,
    capabilities: {
      en: [
        'Streaming media upload with magic-byte validation, SHA-256 verification, and FFprobe metadata extraction',
        'Isolated FFmpeg worker via Redis/BullMQ (video-media queue) with reusable profiles and cancellation',
        'Original source preservation with linked web derivatives, audio extraction, and thumbnail frames',
      ],
      ar: [
        'رفع وسائط متدفق مع فحص التوقيع الثنائي وبصمة SHA-256 واستخراج بيانات FFprobe',
        'حاوية معالجة FFmpeg معزولة عبر Redis/BullMQ مع ملفات معالجة قابلة لإعادة الاستخدام وإلغاء فوري',
        'حفظ كامل للملف الأصلي مع نسخ مشتقة للويب واستخراج الصوت ولقطات مصغرة',
      ],
    },
    dependencies: {
      en: ['Self-hosted Docker Compose with Redis & worker-media container', 'Confined media storage volume'],
      ar: ['بيئة Docker Compose ذاتية الاستضافة مع Redis وحاوية worker-media', 'وحدة تخزين وسائط معزولة'],
    },
    externalCredentials: {
      en: ['REDIS_URL & MEDIA_STORAGE_PATH'],
      ar: ['إعداد REDIS_URL و MEDIA_STORAGE_PATH'],
    },
  },
  {
    id: 'shorts-discovery',
    number: 14,
    domain: 'production',
    icon: Scissors,
    status: 'implemented',
    phase: 5,
    capabilities: {
      en: [
        'Transcript, chapter, and verified retention-grounded Shorts candidate discovery',
        'Strict separation of measured signals vs AI editorial assessment scores',
        'Interactive clip editor, approval workflow, and FFmpeg 9:16 vertical clip rendering',
      ],
      ar: [
        'اكتشاف مرشحات Shorts مستند إلى التفريغ النصي والفصول وبيانات الاحتفاظ الحقيقية إن توفرت',
        'فصل واضح بين الإشارات المقاسة وتقييم الذكاء الاصطناعي التحريري',
        'محرر توقيتات وقص عمودي 9:16 عبر FFmpeg بعد الموافقة الصريحة',
      ],
    },
    dependencies: {
      en: ['Phase 5 Video Processing pipeline & FFmpeg worker', 'Phase 1 AI Provider Gateway'],
      ar: ['خط معالجة الفيديو وعامل FFmpeg من المرحلة الخامسة', 'بوابة الذكاء الاصطناعي'],
    },
    externalCredentials: {
      en: ['Redis + FFmpeg media worker + active AI provider key'],
      ar: ['Redis + عامل FFmpeg + مفتاح مزود ذكاء اصطناعي فعّال'],
    },
  },
  {
    id: 'chapters-generator',
    number: 15,
    domain: 'production',
    icon: ListOrdered,
    status: 'implemented',
    phase: 5,
    capabilities: {
      en: [
        'Transcript ingestion (SRT, WebVTT, timestamped text, JSON) and AI chapter generation',
        'Deterministic YouTube chapter compliance validator (00:00 start, >=3 chapters, >=10s spacing)',
        'Versioned drafts, explicit approval with auto-invalidation on edits, and plain-text export',
      ],
      ar: [
        'استيراد التفريغ النصي (SRT و WebVTT ونص بزمن) وتوليد الفصول بالذكاء الاصطناعي',
        'تحقق آلي صارم من قواعد فصول يوتيوب (البداية 00:00 و 3 فصول على الأقل وبفاصل 10 ثوانٍ)',
        'مسودات بإصدارات وموافقة صريحة تُبطل تلقائياً عند التعديل مع تصدير نصي مباشر',
      ],
    },
    dependencies: {
      en: ['Timestamped transcript upload or saved transcript', 'Phase 1 AI Provider Gateway'],
      ar: ['تفريغ نصي مؤقت زمنياً', 'بوابة الذكاء الاصطناعي'],
    },
    externalCredentials: {
      en: ['Active server-side AI provider key'],
      ar: ['مفتاح مزود ذكاء اصطناعي فعّال على الخادم'],
    },
  },
  {
    id: 'publishing-workflow',
    number: 16,
    domain: 'governance',
    icon: UploadCloud,
    status: 'implemented',
    phase: 6,
    capabilities: {
      en: [
        'Versioned publishing packages linking existing drafts, media assets, chapters, Shorts, and channels',
        'Preflight readiness engine validating title, description bytes, tags, media, chapters, Shorts, and approvals',
        'Safe local handoff export (JSON, Markdown, plain text) with hard EXTERNAL_PUBLISHING_DISABLED guard',
      ],
      ar: [
        'حزم نشر بإصدارات مرتبطة بالمسودات والوسائط والفصول ومقاطع Shorts والقنوات المحلية',
        'محرك فحص جاهزية قبل النشر يتحقق من العنوان والوصف والوسوم والوسائط والفصول والموافقات',
        'تصدير محلي آمن (JSON و Markdown ونص) مع حارس صارم يمنع النشر الخارجي على يوتيوب',
      ],
    },
    dependencies: {
      en: ['Phase 2 YouTube references', 'Phase 3 drafts', 'Phase 5 media/chapters/shorts', 'Phase 6 approvals'],
      ar: ['مراجع يوتيوب من المرحلة الثانية', 'المسودات والوسائط والفصول', 'الموافقات من المرحلة السادسة'],
    },
    externalCredentials: {
      en: ['None required — external YouTube publishing is intentionally disabled in Phase 6'],
      ar: ['لا يتطلب بيانات خارجية — النشر الخارجي على يوتيوب معطّل عمداً في المرحلة السادسة'],
    },
    youtubeComplianceNote: {
      en: 'External YouTube publishing is intentionally disabled in Phase 6. All packages, schedules, preflight checks, and exports stay strictly inside your workspace.',
      ar: 'النشر الخارجي على يوتيوب معطّل عمداً في المرحلة السادسة. تبقى جميع الحزم والجداول والفحوصات والتصديرات داخل مساحة العمل فقط.',
    },
  },
  {
    id: 'approval-management',
    number: 17,
    domain: 'governance',
    icon: CheckSquare,
    status: 'implemented',
    phase: 6,
    capabilities: {
      en: [
        'Explicit pending approval queue with package metadata preview and validation summary',
        'Immutable, version-bound approval decisions with role-based permissions',
        'Automatic approval, schedule, and preflight invalidation on any substantive package edit',
      ],
      ar: [
        'قائمة انتظار موافقات صريحة مع معاينة بيانات الحزمة وملخص التحقق',
        'قرارات اعتماد غير قابلة للتعديل مرتبطة بإصدار الحزمة وصلاحيات المستخدم',
        'إبطال تلقائي للموافقة والجدولة وفحص الجاهزية عند أي تعديل جوهري',
      ],
    },
    dependencies: {
      en: ['Phase 1 RBAC & hash-chained audit logs', 'Phase 6 publishing_approval_decisions table'],
      ar: ['صلاحيات المستخدمين وسجل التدقيق', 'جدول publishing_approval_decisions في المرحلة السادسة'],
    },
    externalCredentials: {
      en: ['None required — enforced natively on server database'],
      ar: ['لا يتطلب بيانات خارجية — يُفرض مباشرة في خادم قاعدة البيانات'],
    },
  },
  {
    id: 'ai-provider-settings',
    number: 18,
    domain: 'system',
    icon: Cpu,
    status: 'implemented',
    phase: 1,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'application-settings',
    number: 19,
    domain: 'system',
    icon: Settings,
    status: 'implemented',
    phase: 1,
    capabilities: { en: [], ar: [] },
    dependencies: { en: [], ar: [] },
    externalCredentials: { en: [], ar: [] },
  },
  {
    id: 'toolkit',
    number: 20,
    domain: 'system',
    icon: Terminal,
    status: 'implemented',
    phase: 8,
    capabilities: {
      en: [
        'Execute the 6 stdlib-only Python tools from the vendored youtube-agent-skill toolkit',
        'Browse and copy all 11 unmodified SKILL.md prompt files',
      ],
      ar: [
        'تشغيل أدوات Python الست الأصلية من حزمة youtube-agent-skill المدمجة',
        'استعراض ونسخ ملفات الأوامر SKILL.md الأحد عشر الأصلية',
      ],
    },
    dependencies: {
      en: ['Vendored youtube-agent-skill at TOOLKIT_ROOT', 'Python 3.10+ standard library runtime'],
      ar: ['حزمة youtube-agent-skill المدمجة في TOOLKIT_ROOT', 'بيئة Python 3.10+ بالمكتبة القياسية'],
    },
    externalCredentials: {
      en: ['None required — executes locally in read-only mode'],
      ar: ['لا يتطلب بيانات خارجية — يعمل محلياً بوضع القراءة فقط'],
    },
  },
];

export function getModuleById(id: ModuleId): ModuleBlueprint {
  return MODULE_REGISTRY.find((m) => m.id === id) ?? MODULE_REGISTRY[0];
}
