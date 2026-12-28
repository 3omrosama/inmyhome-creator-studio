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
  youtube: {
    heading: string;
    subheading: string;
    tabConnections: string;
    tabVideos: string;
    tabSync: string;
    tabQuota: string;
    connectBtn: string;
    connecting: string;
    oauthNotConfiguredTitle: string;
    oauthNotConfiguredBody: string;
    oauthConnectedBanner: string;
    oauthErrorBanner: string;
    noChannelsTitle: string;
    noChannelsBody: string;
    connectedBadge: string;
    disconnectedBadge: string;
    revokedBadge: string;
    expiredBadge: string;
    subscribers: string;
    views: string;
    videosCount: string;
    hiddenSubscribers: string;
    uploadsPlaylist: string;
    lastSync: string;
    neverSynced: string;
    syncChannel: string;
    syncVideosInitial: string;
    syncVideosIncremental: string;
    syncAnalytics: string;
    syncComments: string;
    disconnectBtn: string;
    disconnectConfirmTitle: string;
    disconnectConfirmBody: string;
    confirmDisconnect: string;
    cancel: string;
    openAnalytics: string;
    openComments: string;
    channelDetails: string;
    accountEmail: string;
    grantedScopes: string;
    searchVideosPlaceholder: string;
    allPrivacy: string;
    allAvailability: string;
    sortNewest: string;
    sortViews: string;
    sortLikes: string;
    noVideosYet: string;
    duration: string;
    publishedAt: string;
    videoDetailTitle: string;
    close: string;
    syncCenterTitle: string;
    syncCenterSubtitle: string;
    triggerSyncTitle: string;
    selectChannel: string;
    selectSyncType: string;
    selectSyncMode: string;
    runSyncBtn: string;
    retryJob: string;
    noSyncJobs: string;
    colJobType: string;
    colChannel: string;
    colMode: string;
    colJobStatus: string;
    colProcessed: string;
    colQuotaUsed: string;
    colUpdated: string;
    quotaTitle: string;
    quotaSubtitle: string;
    quotaDatePacific: string;
    quotaNextReset: string;
    quotaDailyLimit: string;
    quotaHardStopCap: string;
    quotaUsedToday: string;
    quotaRemaining: string;
    quotaHardStopAlert: string;
    quotaByOperation: string;
    quotaRecentFailures: string;
    noQuotaUsageToday: string;
    readOnlyBadge: string;
    openYouTubeHub: string;
  };
  analytics: {
    heading: string;
    subheading: string;
    selectChannel: string;
    range7d: string;
    range28d: string;
    range90d: string;
    customRange: string;
    applyRange: string;
    syncAnalyticsNow: string;
    kpiViews: string;
    kpiWatchTimeMin: string;
    kpiAvgViewDuration: string;
    kpiAvgViewPct: string;
    kpiNetSubscribers: string;
    kpiEstimatedRevenue: string;
    metricUnavailable: string;
    metricUnauthorized: string;
    metricUnauthorizedHint: string;
    chartViewsTitle: string;
    chartWatchTimeTitle: string;
    chartSubscribersTitle: string;
    noAnalyticsTitle: string;
    noAnalyticsBody: string;
    videoPerformanceTitle: string;
    noVideoAnalytics: string;
    colVideo: string;
    colViews: string;
    colWatchMin: string;
    colAvgDuration: string;
    colAvgPct: string;
    colSubsDelta: string;
    colRevenue: string;
    dataHonestyNote: string;
  };
  comments: {
    heading: string;
    subheading: string;
    readOnlyNoticeTitle: string;
    readOnlyNoticeBody: string;
    selectChannel: string;
    allVideos: string;
    searchPlaceholder: string;
    syncCommentsNow: string;
    noCommentsTitle: string;
    noCommentsBody: string;
    repliesCount: string;
    showReplies: string;
    hideReplies: string;
    likes: string;
    openOnYouTube: string;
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
      subheading: 'Phase 2 YouTube Integration & Data Foundation active. Real PostgreSQL, Redis/BullMQ, AI gateway, and YouTube read-only sync telemetry.',
      kpiPhase: 'Implementation Phase',
      kpiPhaseDetail: 'Core platform + YouTube OAuth, sync, analytics & comments',
      kpiAiProviders: 'Active AI Providers',
      kpiAiDetail: 'Configured in server environment',
      kpiYoutube: 'Connected YouTube Channels',
      kpiYoutubeDetail: 'Active OAuth connections in PostgreSQL',
      kpiAudit: 'Audit Events Logged',
      kpiAuditDetail: 'Immutable server-side trail',
      providerSectionTitle: 'AI Provider Gateway Status',
      providerSectionAction: 'Configure Providers',
      youtubeReadinessTitle: 'YouTube Integration Status',
      youtubeReadinessEmpty: 'No YouTube channels are connected yet. Configure Google OAuth credentials on the server and connect a channel from the YouTube Hub.',
      youtubeAuditNoticeTitle: 'YouTube Compliance & Scope Notice',
      youtubeAuditNoticeBody: 'Phase 2 operates strictly with read-only OAuth scopes (youtube.readonly, yt-analytics.readonly). Video publishing and compliance-audited uploads are reserved for Phase 6. Testing-mode OAuth refresh tokens expire every 7 days.',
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
    youtube: {
      heading: 'YouTube Accounts & Channels',
      subheading: 'Connect Google OAuth 2.0 channels, browse synced videos, monitor background BullMQ sync jobs, and track daily YouTube API quota.',
      tabConnections: 'Channels',
      tabVideos: 'Videos',
      tabSync: 'Sync Center',
      tabQuota: 'Quota Monitor',
      connectBtn: 'Connect YouTube Channel',
      connecting: 'Redirecting to Google...',
      oauthNotConfiguredTitle: 'Google OAuth Server Configuration Required',
      oauthNotConfiguredBody: 'Set YOUTUBE_CLIENT_ID, YOUTUBE_CLIENT_SECRET, and YOUTUBE_REDIRECT_URI in the server environment to enable live Google OAuth 2.0 connections.',
      oauthConnectedBanner: 'YouTube account connected successfully. Initial channel and video sync has been queued.',
      oauthErrorBanner: 'YouTube OAuth authorization did not complete.',
      noChannelsTitle: 'No YouTube channels connected',
      noChannelsBody: 'Connect a YouTube account using Google OAuth 2.0 to discover channels and begin read-only video, analytics, and comment synchronization.',
      connectedBadge: 'Connected',
      disconnectedBadge: 'Disconnected',
      revokedBadge: 'Revoked',
      expiredBadge: 'Token Expired',
      subscribers: 'Subscribers',
      views: 'Total Views',
      videosCount: 'Videos',
      hiddenSubscribers: 'Hidden',
      uploadsPlaylist: 'Uploads Playlist',
      lastSync: 'Last Sync',
      neverSynced: 'Not synced yet',
      syncChannel: 'Sync Channel',
      syncVideosInitial: 'Full Video Sync',
      syncVideosIncremental: 'Incremental Videos',
      syncAnalytics: 'Sync Analytics',
      syncComments: 'Sync Comments',
      disconnectBtn: 'Disconnect',
      disconnectConfirmTitle: 'Disconnect YouTube Channel?',
      disconnectConfirmBody: 'This will revoke the Google OAuth token, wipe encrypted credentials from the server, and stop background sync jobs. Previously synced channel, video, analytics, and comment history will be preserved.',
      confirmDisconnect: 'Disconnect & Wipe Tokens',
      cancel: 'Cancel',
      openAnalytics: 'Analytics',
      openComments: 'Comments',
      channelDetails: 'Channel Details',
      accountEmail: 'Google Account',
      grantedScopes: 'Granted Read-Only Scopes',
      searchVideosPlaceholder: 'Search videos by title, description, or video ID...',
      allPrivacy: 'All Privacy',
      allAvailability: 'All Statuses',
      sortNewest: 'Newest First',
      sortViews: 'Most Viewed',
      sortLikes: 'Most Liked',
      noVideosYet: 'No synced videos found for this channel yet. Run a Video Sync to ingest uploads.',
      duration: 'Duration',
      publishedAt: 'Published',
      videoDetailTitle: 'Video Details',
      close: 'Close',
      syncCenterTitle: 'Background Sync Jobs',
      syncCenterSubtitle: 'Managed via PostgreSQL YouTubeSyncJob ledger and Redis/BullMQ queue with automatic deduplication and quota deferral.',
      triggerSyncTitle: 'Trigger Manual Sync',
      selectChannel: 'Target Channel',
      selectSyncType: 'Sync Type',
      selectSyncMode: 'Sync Mode',
      runSyncBtn: 'Queue Sync Job',
      retryJob: 'Retry',
      noSyncJobs: 'No sync jobs have been queued yet.',
      colJobType: 'Type',
      colChannel: 'Channel',
      colMode: 'Mode',
      colJobStatus: 'Status',
      colProcessed: 'Items',
      colQuotaUsed: 'Quota Units',
      colUpdated: 'Updated',
      quotaTitle: 'YouTube Data API v3 Quota Ledger',
      quotaSubtitle: 'Calculated against Google\'s official midnight America/Los_Angeles (Pacific Time) daily reset window.',
      quotaDatePacific: 'Pacific Quota Date',
      quotaNextReset: 'Next Reset (UTC)',
      quotaDailyLimit: 'Daily Pool Limit',
      quotaHardStopCap: 'Safety Hard-Stop Cap',
      quotaUsedToday: 'Units Used Today',
      quotaRemaining: 'Remaining Before Hard Stop',
      quotaHardStopAlert: 'Daily quota safety hard-stop cap has been reached. Non-essential Data API sync calls are deferred until the next Pacific Time reset.',
      quotaByOperation: 'Usage Breakdown by Operation',
      quotaRecentFailures: 'Recent Blocked / Failed API Calls',
      noQuotaUsageToday: 'No YouTube Data API units consumed today.',
      readOnlyBadge: 'Phase 2 Read-Only',
      openYouTubeHub: 'Open YouTube Hub',
    },
    analytics: {
      heading: 'Channel Analytics',
      subheading: 'Daily channel and video-level metrics sourced from YouTube Analytics API v2. Unavailable or unauthorized metrics are explicitly marked — never substituted with zero.',
      selectChannel: 'Channel',
      range7d: '7 Days',
      range28d: '28 Days',
      range90d: '90 Days',
      customRange: 'Custom',
      applyRange: 'Apply',
      syncAnalyticsNow: 'Sync Analytics',
      kpiViews: 'Views',
      kpiWatchTimeMin: 'Watch Time (min)',
      kpiAvgViewDuration: 'Avg View Duration',
      kpiAvgViewPct: 'Avg View %',
      kpiNetSubscribers: 'Net Subscribers',
      kpiEstimatedRevenue: 'Estimated Revenue',
      metricUnavailable: 'Unavailable',
      metricUnauthorized: 'Unauthorized',
      metricUnauthorizedHint: 'Requires optional yt-analytics-monetary.readonly scope and monetized channel.',
      chartViewsTitle: 'Daily Views',
      chartWatchTimeTitle: 'Daily Watch Time (Minutes)',
      chartSubscribersTitle: 'Daily Subscribers Gained vs Lost',
      noAnalyticsTitle: 'No analytics synced for this date range',
      noAnalyticsBody: 'Trigger an Analytics Sync for this connected channel to fetch real daily reports from YouTube Analytics API v2.',
      videoPerformanceTitle: 'Video-Level Performance',
      noVideoAnalytics: 'No video-level analytics records stored for this period yet.',
      colVideo: 'Video',
      colViews: 'Views',
      colWatchMin: 'Watch Min',
      colAvgDuration: 'Avg Dur',
      colAvgPct: 'Avg %',
      colSubsDelta: 'Subs +/-',
      colRevenue: 'Revenue',
      dataHonestyNote: 'Numeric 0 indicates a verified zero reported by YouTube Analytics API. Unavailable and Unauthorized states are never coerced to 0.',
    },
    comments: {
      heading: 'Comments Explorer',
      subheading: 'Read-only viewer comments and reply threads synchronized from YouTube Data API v3.',
      readOnlyNoticeTitle: 'Strictly Read-Only in Phase 2',
      readOnlyNoticeBody: 'Comment posting, replies, editing, deletion, and moderation are disabled by architecture in Phase 2.',
      selectChannel: 'Channel',
      allVideos: 'All Synced Videos',
      searchPlaceholder: 'Search comment text or author...',
      syncCommentsNow: 'Sync Comments',
      noCommentsTitle: 'No comments synchronized yet',
      noCommentsBody: 'Run a Comments Sync on a connected channel with synced videos to browse viewer discussions and replies.',
      repliesCount: 'replies',
      showReplies: 'Show replies',
      hideReplies: 'Hide replies',
      likes: 'likes',
      openOnYouTube: 'View Video on YouTube',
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
      subheading: 'المرحلة الثانية (تكامل يوتيوب وأساس البيانات) نشطة. جميع المؤشرات تعكس حالة PostgreSQL وRedis وYouTube API الفعلية دون أي بيانات وهمية.',
      kpiPhase: 'مرحلة التنفيذ الحالية',
      kpiPhaseDetail: 'المنصة الأساسية + ربط OAuth ومزامنة يوتيوب والتحليلات والتعليقات',
      kpiAiProviders: 'مزودو الذكاء الاصطناعي النشطون',
      kpiAiDetail: 'مُعدّون في متغيرات بيئة الخادم',
      kpiYoutube: 'قنوات يوتيوب المتصلة',
      kpiYoutubeDetail: 'اتصالات OAuth النشطة في PostgreSQL',
      kpiAudit: 'أحداث سجل التدقيق',
      kpiAuditDetail: 'سجل خادمي غير قابل للتعديل',
      providerSectionTitle: 'حالة بوابة مزودي الذكاء الاصطناعي',
      providerSectionAction: 'إدارة المزودين',
      youtubeReadinessTitle: 'حالة التكامل مع يوتيوب',
      youtubeReadinessEmpty: 'لا توجد قنوات يوتيوب متصلة حالياً. اضبط بيانات Google OAuth على الخادم واربط قناتك من مركز حسابات وقنوات يوتيوب.',
      youtubeAuditNoticeTitle: 'ملاحظة الصلاحيات والامتثال لـ YouTube API',
      youtubeAuditNoticeBody: 'تعمل المرحلة الثانية بصلاحيات قراءة فقط (youtube.readonly و yt-analytics.readonly). نشر الفيديوهات وتدقيق الامتثال مخصصان للمرحلة السادسة. تنتهي رموز التحديث في وضع الاختبار كل 7 أيام.',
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
    youtube: {
      heading: 'حسابات وقنوات يوتيوب',
      subheading: 'ربط قنوات يوتيوب عبر Google OAuth 2.0، استعراض الفيديوهات المتزامنة، متابعة مهام BullMQ الخلفية، ومراقبة حصة YouTube API اليومية.',
      tabConnections: 'القنوات',
      tabVideos: 'الفيديوهات',
      tabSync: 'مركز المزامنة',
      tabQuota: 'مراقبة الحصة',
      connectBtn: 'ربط قناة يوتيوب',
      connecting: 'جارٍ التحويل إلى Google...',
      oauthNotConfiguredTitle: 'يلزم إعداد بيانات Google OAuth على الخادم',
      oauthNotConfiguredBody: 'اضبط YOUTUBE_CLIENT_ID و YOUTUBE_CLIENT_SECRET و YOUTUBE_REDIRECT_URI في متغيرات بيئة الخادم لتفعيل ربط Google OAuth 2.0 الفعلي.',
      oauthConnectedBanner: 'تم ربط حساب يوتيوب بنجاح، وتمت جدولة المزامنة الأولية للقناة والفيديوهات.',
      oauthErrorBanner: 'لم تكتمل عملية تفويض Google OAuth.',
      noChannelsTitle: 'لا توجد قنوات يوتيوب متصلة',
      noChannelsBody: 'اربط حساب يوتيوب عبر Google OAuth 2.0 لاكتشاف القنوات وبدء المزامنة للقراءة فقط للفيديوهات والتحليلات والتعليقات.',
      connectedBadge: 'متصلة',
      disconnectedBadge: 'مفصولة',
      revokedBadge: 'ملغاة الصلاحية',
      expiredBadge: 'منتهية الصلاحية',
      subscribers: 'المشتركون',
      views: 'إجمالي المشاهدات',
      videosCount: 'الفيديوهات',
      hiddenSubscribers: 'مخفي',
      uploadsPlaylist: 'قائمة الرفع',
      lastSync: 'آخر مزامنة',
      neverSynced: 'لم تُزامن بعد',
      syncChannel: 'مزامنة القناة',
      syncVideosInitial: 'مزامنة كاملة للفيديوهات',
      syncVideosIncremental: 'مزامنة تزايدية',
      syncAnalytics: 'مزامنة التحليلات',
      syncComments: 'مزامنة التعليقات',
      disconnectBtn: 'فصل القناة',
      disconnectConfirmTitle: 'فصل قناة يوتيوب؟',
      disconnectConfirmBody: 'سيتم إلغاء صلاحية رمز Google OAuth ومسح الرموز المشفّرة من الخادم وإيقاف مهام المزامنة الخلفية، مع الحفاظ الكامل على سجل القناة والفيديوهات والتحليلات والتعليقات السابقة.',
      confirmDisconnect: 'فصل ومسح الرموز',
      cancel: 'إلغاء',
      openAnalytics: 'التحليلات',
      openComments: 'التعليقات',
      channelDetails: 'تفاصيل القناة',
      accountEmail: 'حساب Google',
      grantedScopes: 'صلاحيات القراءة الممنوحة',
      searchVideosPlaceholder: 'ابحث بالعنوان أو الوصف أو معرف الفيديو...',
      allPrivacy: 'كل حالات الخصوصية',
      allAvailability: 'كل الحالات',
      sortNewest: 'الأحدث نشراً',
      sortViews: 'الأكثر مشاهدة',
      sortLikes: 'الأكثر إعجاباً',
      noVideosYet: 'لا توجد فيديوهات متزامنة لهذه القناة بعد. شغّل مزامنة الفيديوهات لجلب المقاطع.',
      duration: 'المدة',
      publishedAt: 'تاريخ النشر',
      videoDetailTitle: 'تفاصيل الفيديو',
      close: 'إغلاق',
      syncCenterTitle: 'مهام المزامنة الخلفية',
      syncCenterSubtitle: 'تُدار عبر جدول YouTubeSyncJob في PostgreSQL وطابور Redis/BullMQ مع منع التكرار وتأجيل المهام عند نفاد الحصة.',
      triggerSyncTitle: 'تشغيل مزامنة يدوية',
      selectChannel: 'القناة المستهدفة',
      selectSyncType: 'نوع المزامنة',
      selectSyncMode: 'وضع المزامنة',
      runSyncBtn: 'جدولة مهمة المزامنة',
      retryJob: 'إعادة المحاولة',
      noSyncJobs: 'لا توجد مهام مزامنة مجدولة بعد.',
      colJobType: 'النوع',
      colChannel: 'القناة',
      colMode: 'الوضع',
      colJobStatus: 'الحالة',
      colProcessed: 'العناصر',
      colQuotaUsed: 'وحدات الحصة',
      colUpdated: 'آخر تحديث',
      quotaTitle: 'دفتر حصة YouTube Data API v3',
      quotaSubtitle: 'يُحتسب وفق توقيت منتصف الليل الرسمي في America/Los_Angeles (توقيت المحيط الهادئ).',
      quotaDatePacific: 'تاريخ الحصة (المحيط الهادئ)',
      quotaNextReset: 'موعد التصفير القادم (UTC)',
      quotaDailyLimit: 'الحد اليومي الكلي',
      quotaHardStopCap: 'سقف الإيقاف الوقائي',
      quotaUsedToday: 'الوحدات المستهلكة اليوم',
      quotaRemaining: 'المتبقي قبل سقف الإيقاف',
      quotaHardStopAlert: 'تم بلوغ سقف الإيقاف الوقائي للحصة اليومية. سيتم تأجيل مهام Data API غير الضرورية حتى موعد التصفير القادم.',
      quotaByOperation: 'تفصيل الاستهلاك حسب العملية',
      quotaRecentFailures: 'أحدث الطلبات المحظورة أو الفاشلة',
      noQuotaUsageToday: 'لم تُستهلك أي وحدات من حصة YouTube Data API اليوم.',
      readOnlyBadge: 'المرحلة 2 — قراءة فقط',
      openYouTubeHub: 'فتح مركز يوتيوب',
    },
    analytics: {
      heading: 'تحليلات القناة',
      subheading: 'بيانات يومية على مستوى القناة والفيديو من YouTube Analytics API v2. تُعرض المقاييس غير المتاحة أو غير المصرح بها بوضوح دون استبدالها بصفر.',
      selectChannel: 'القناة',
      range7d: '7 أيام',
      range28d: '28 يوماً',
      range90d: '90 يوماً',
      customRange: 'مخصص',
      applyRange: 'تطبيق',
      syncAnalyticsNow: 'مزامنة التحليلات',
      kpiViews: 'المشاهدات',
      kpiWatchTimeMin: 'وقت المشاهدة (دقيقة)',
      kpiAvgViewDuration: 'متوسط مدة المشاهدة',
      kpiAvgViewPct: 'متوسط نسبة المشاهدة',
      kpiNetSubscribers: 'صافي المشتركين',
      kpiEstimatedRevenue: 'الأرباح التقديرية',
      metricUnavailable: 'غير متاح',
      metricUnauthorized: 'غير مصرح به',
      metricUnauthorizedHint: 'يتطلب صلاحية yt-analytics-monetary.readonly الاختيارية وقناة مفعّل بها تحقيق الربح.',
      chartViewsTitle: 'المشاهدات اليومية',
      chartWatchTimeTitle: 'دقائق المشاهدة اليومية',
      chartSubscribersTitle: 'المشتركون المكتسبون مقابل المفقودين يومياً',
      noAnalyticsTitle: 'لا توجد تحليلات متزامنة لهذه الفترة',
      noAnalyticsBody: 'شغّل مزامنة التحليلات لهذه القناة المتصلة لجلب التقارير اليومية الحقيقية من YouTube Analytics API v2.',
      videoPerformanceTitle: 'أداء الفيديوهات',
      noVideoAnalytics: 'لا توجد بيانات أداء على مستوى الفيديو مخزّنة لهذه الفترة بعد.',
      colVideo: 'الفيديو',
      colViews: 'المشاهدات',
      colWatchMin: 'دقائق المشاهدة',
      colAvgDuration: 'متوسط المدة',
      colAvgPct: 'متوسط النسبة',
      colSubsDelta: 'المشتركون +/-',
      colRevenue: 'الأرباح',
      dataHonestyNote: 'القيمة 0 تعني صفراً فعلياً ورد من YouTube Analytics API، ولا يتم تحويل الحالات غير المتاحة أو غير المصرح بها إلى 0 أبداً.',
    },
    comments: {
      heading: 'مستكشف التعليقات',
      subheading: 'استعراض تعليقات الجمهور والردود المتزامنة من YouTube Data API v3 بوضع القراءة فقط.',
      readOnlyNoticeTitle: 'وضع القراءة فقط في المرحلة الثانية',
      readOnlyNoticeBody: 'إرسال الردود أو نشر التعليقات أو تعديلها أو حذفها أو إدارتها معطّل معمارياً في المرحلة الثانية.',
      selectChannel: 'القناة',
      allVideos: 'كل الفيديوهات المتزامنة',
      searchPlaceholder: 'ابحث في نص التعليق أو اسم الكاتب...',
      syncCommentsNow: 'مزامنة التعليقات',
      noCommentsTitle: 'لا توجد تعليقات متزامنة بعد',
      noCommentsBody: 'شغّل مزامنة التعليقات على قناة متصلة تحتوي على فيديوهات متزامنة لاستعراض النقاشات والردود.',
      repliesCount: 'ردود',
      showReplies: 'عرض الردود',
      hideReplies: 'إخفاء الردود',
      likes: 'إعجاب',
      openOnYouTube: 'مشاهدة الفيديو على يوتيوب',
    },
  },
};
