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
    status: 'planned',
    phase: 3,
    capabilities: {
      en: [
        'Channel-aware video concept generation and angle validation',
        'Multi-provider switching (Gemini / OpenAI) through AiOrchestrator',
        'Persistent content projects linked directly to scripts, SEO, and calendar entries',
      ],
      ar: [
        'توليد أفكار حلقات متوافقة مع هوية القناة وتحقق من زوايا الطرح',
        'تبديل سلس بين مزودي الذكاء الاصطناعي (Gemini / OpenAI) عبر AiOrchestrator',
        'مشاريع محتوى محفوظة ومرتبطة مباشرة بالنصوص والسيو وتقويم المحتوى',
      ],
    },
    dependencies: {
      en: ['Phase 1 AI Provider Gateway', 'PostgreSQL content_projects schema'],
      ar: ['بوابة مزودي الذكاء الاصطناعي من المرحلة الأولى', 'جدول content_projects في PostgreSQL'],
    },
    externalCredentials: {
      en: ['GEMINI_API_KEY and/or OPENAI_API_KEY configured on server'],
      ar: ['إعداد GEMINI_API_KEY أو OPENAI_API_KEY على الخادم'],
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
    status: 'planned',
    phase: 3,
    capabilities: {
      en: [
        'Monthly and weekly editorial views filtered by channel and production stage',
        'Pipeline tracking from IDEA -> SCRIPTING -> EDITING -> READY_FOR_APPROVAL -> PUBLISHED',
        'Direct links into Script Writer, Video Processing, and Publishing Workflow',
      ],
      ar: [
        'عرض شهري وأسبوعي لجدول الإنتاج مع تصفية حسب القناة والمرحلة',
        'تتبع خط الإنتاج من الفكرة والكتابة والمونتاج حتى الموافقة والنشر',
        'روابط مباشرة لكاتب النصوص ومعالجة الفيديو وسير عمل النشر',
      ],
    },
    dependencies: {
      en: ['Phase 3 content_projects & calendar_entries tables'],
      ar: ['جداول content_projects و calendar_entries في المرحلة الثالثة'],
    },
    externalCredentials: {
      en: ['None required — operates natively on local PostgreSQL workspace'],
      ar: ['لا يتطلب بيانات خارجية — يعمل محلياً على قاعدة بيانات PostgreSQL'],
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
    status: 'planned',
    phase: 6,
    capabilities: {
      en: [
        'Release candidate packaging (title, description, chapters, tags, privacy, schedule, video + thumbnail checksums)',
        'Hard server-side enforcement blocking upload without a matching SHA-256 ApprovalRecord',
        'Resumable chunked videos.insert + thumbnails.set with unique DB idempotency lock preventing duplicate uploads',
      ],
      ar: [
        'تجميع حزمة النشر الكاملة (العنوان، الوصف، الفصول، الوسوم، الخصوصية، الجدولة، وبصمات الملفات)',
        'منع صارم على الخادم يمنع أي رفع دون سجل موافقة نشط مطابق لبصمة SHA-256',
        'رفع مستأنف مجزأ عبر videos.insert مع قفل عدم التكرار (Idempotency) في قاعدة البيانات',
      ],
    },
    dependencies: {
      en: ['Phase 2 YouTube OAuth', 'Phase 5 Media Assets', 'Phase 6 Approval Management'],
      ar: ['ربط YouTube OAuth', 'أصول الفيديو من المرحلة الخامسة', 'إدارة الموافقات من المرحلة السادسة'],
    },
    externalCredentials: {
      en: ['Google OAuth youtube.upload scope', 'Redis/BullMQ upload execution queue'],
      ar: ['صلاحية youtube.upload عبر Google OAuth', 'طابور تنفيذ الرفع Redis/BullMQ'],
    },
    youtubeComplianceNote: {
      en: 'CRITICAL: Google locks all videos.insert uploads from unverified projects created after July 28, 2020 to PRIVATE visibility until the Google Cloud project passes Google\'s YouTube API Services Compliance Audit.',
      ar: 'تنبيه حرج: تفرض Google وضع «خاص» (Private) تلقائياً على كل فيديو يُرفع عبر videos.insert من أي مشروع غير موثّق أُنشئ بعد 28 يوليو 2020 حتى اجتياز تدقيق الامتثال لخدمات YouTube API.',
    },
  },
  {
    id: 'approval-management',
    number: 17,
    domain: 'governance',
    icon: CheckSquare,
    status: 'planned',
    phase: 6,
    capabilities: {
      en: [
        'Pre-publish review queue with full metadata diff and media checksum display',
        'Cryptographic SHA-256 content digest bound to each immutable ApprovalRecord',
        'Automatic transition to NEEDS_REAPPROVAL if any single field or asset is modified post-approval',
      ],
      ar: [
        'قائمة مراجعة قبل النشر تعرض كامل الفروقات وبصمات ملفات الفيديو والصورة المصغرة',
        'ربط كل سجل موافقة غير قابل للتعديل ببصمة SHA-256 للمحتوى المعتمد',
        'انتقال تلقائي إلى حالة «يتطلب إعادة موافقة» عند تعديل أي حرف أو ملف بعد الاعتماد',
      ],
    },
    dependencies: {
      en: ['Phase 1 canonical SHA-256 digest & audit log', 'Phase 6 publish_requests & approval_records tables'],
      ar: ['دالة البصمة SHA-256 وسجل التدقيق من المرحلة الأولى', 'جداول publish_requests و approval_records'],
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
];

export function getModuleById(id: ModuleId): ModuleBlueprint {
  return MODULE_REGISTRY.find((m) => m.id === id) ?? MODULE_REGISTRY[0];
}
