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
    noChannelsForVideos: string;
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
    quotaConsumedPctLabel: string;
    quotaCapOfPoolLabel: string;
    quotaUnitsLeftBeforeStop: string;
    quotaHardStopAlert: string;
    quotaByOperation: string;
    quotaRecentFailures: string;
    noQuotaUsageToday: string;
    readOnlyBadge: string;
    openYouTubeHub: string;
    syncTypes: Record<string, string>;
    syncModes: Record<string, string>;
    syncStatuses: Record<string, string>;
    availabilityStatuses: Record<string, string>;
    connectionStatuses: Record<string, string>;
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
  aiContent: {
    providerNotConfiguredTitle: string;
    providerNotConfiguredBody: string;
    openAiSettings: string;
    optionalContextLabel: string;
    noChannelContext: string;
    outputLanguage: string;
    arabicLabel: string;
    englishLabel: string;
    copy: string;
    copied: string;
    exportTxt: string;
    exportMd: string;
    saveDraft: string;
    saveNewVersion: string;
    savedDraftNotice: string;
    savedVersionNotice: string;
    aiEstimateBadge: string;
    aiRecommendationBadge: string;
    internalApprovalNote: string;
    scriptWriter: {
      heading: string;
      subheading: string;
      topicLabel: string;
      topicPlaceholder: string;
      audienceLabel: string;
      audiencePlaceholder: string;
      formatLabel: string;
      toneLabel: string;
      durationLabel: string;
      keyPointsLabel: string;
      keyPointsPlaceholder: string;
      ctaLabel: string;
      ctaPlaceholder: string;
      generateBtn: string;
      generating: string;
      regenerateBtn: string;
      improveSection: string;
      expandSection: string;
      shortenSection: string;
      changeTone: string;
      switchLanguage: string;
      workingTitle: string;
      hookSection: string;
      introSection: string;
      mainSections: string;
      talkingPoints: string;
      transitions: string;
      ctaSection: string;
      closingSection: string;
      emptyState: string;
    };
    hookLab: {
      heading: string;
      subheading: string;
      hookInputLabel: string;
      hookInputPlaceholder: string;
      topicLabel: string;
      topicPlaceholder: string;
      audienceLabel: string;
      styleLabel: string;
      evaluateBtn: string;
      evaluating: string;
      improveBtn: string;
      improving: string;
      overallScore: string;
      criteriaTitle: string;
      strengths: string;
      weaknesses: string;
      explanation: string;
      suggestions: string;
      alternatives: string;
      compareTitle: string;
      originalLabel: string;
      improvedLabel: string;
      useHook: string;
      emptyState: string;
      toolkitTopPick: string;
      toolkitScoreLabel: string;
    };
    titleThumbLab: {
      heading: string;
      subheading: string;
      tabTitles: string;
      tabThumbnail: string;
      tabCompare: string;
      candidatesLabel: string;
      addCandidate: string;
      analyzeTitlesBtn: string;
      analyzing: string;
      recommendedTitle: string;
      alternativeTitles: string;
      uploadLabel: string;
      uploadHint: string;
      associatedTitleLabel: string;
      analyzeThumbBtn: string;
      visionUnsupportedTitle: string;
      actionableSuggestions: string;
      alignmentNotes: string;
      compareEmpty: string;
      saveTitleDraft: string;
      saveThumbDraft: string;
      thumbTextLabel: string;
      thumbTextPlaceholder: string;
      lintTitlesBtn: string;
      linting: string;
      lintResultsTitle: string;
      lintScoreLabel: string;
      lintCharsUnit: string;
      lintIssuesTitle: string;
      lintGoodTitle: string;
      lintNoIssues: string;
      lintUnavailableTitle: string;
      lintUnavailableHint: string;
    };
    seoStudio: {
      heading: string;
      subheading: string;
      workingTitleLabel: string;
      summaryLabel: string;
      summaryPlaceholder: string;
      generateBtn: string;
      improveDescBtn: string;
      altTitlesBtn: string;
      generating: string;
      recommendedTitle: string;
      altTitles: string;
      description: string;
      primaryKeywords: string;
      secondaryKeywords: string;
      tagsLabel: string;
      tagBudgetLabel: string;
      hashtagsLabel: string;
      structureLabel: string;
      searchIntentsLabel: string;
      emptyState: string;
    };
    draftLibrary: {
      heading: string;
      subheading: string;
      searchPlaceholder: string;
      allTypes: string;
      allStatuses: string;
      allLanguages: string;
      showArchived: string;
      noDraftsTitle: string;
      noDraftsBody: string;
      openInEditor: string;
      duplicate: string;
      archive: string;
      deleteBtn: string;
      deleteConfirmTitle: string;
      deleteConfirmBody: string;
      confirmDelete: string;
      versionsTitle: string;
      compareVersions: string;
      saveChanges: string;
      saveAsNewVersion: string;
      changeSummaryPlaceholder: string;
      statusLabels: Record<string, string>;
      typeLabels: Record<string, string>;
    };
    aiHistory: {
      heading: string;
      subheading: string;
      tabRuns: string;
      tabUsage: string;
      allTypes: string;
      allProviders: string;
      allStatuses: string;
      noRuns: string;
      colTime: string;
      colType: string;
      colProvider: string;
      colLanguage: string;
      colStatus: string;
      colTokens: string;
      colDuration: string;
      colDraft: string;
      openDraft: string;
      runDetailTitle: string;
      totalCalls: string;
      successRate: string;
      totalTokens: string;
      estCost: string;
      usageByProvider: string;
      usageByTask: string;
      statusLabels: Record<string, string>;
      generationTypeLabels: Record<string, string>;
    };
  };
  phase4: {
    availabilityLabels: Record<string, string>;
    freshnessLabels: Record<string, string>;
    analytics: {
      tabOverview: string;
      tabVideos: string;
      tabVideoDetail: string;
      range365d: string;
      previousPeriod: string;
      noBaseline: string;
      lastSynced: string;
      daysWithData: string;
      searchVideosPlaceholder: string;
      sortViews: string;
      sortWatchTime: string;
      sortAvgPct: string;
      sortAvgDur: string;
      sortSubscribers: string;
      sortPublished: string;
      inspectVideo: string;
      viewRetention: string;
      backToVideos: string;
      lifetimeViews: string;
      lifetimeLikes: string;
      lifetimeComments: string;
      rangeSummaryTitle: string;
      dailyTrendsTitle: string;
    };
    retention: {
      heading: string;
      subheading: string;
      ownerOnlyNotice: string;
      selectChannel: string;
      selectVideo: string;
      noVideosAvailable: string;
      syncRetentionBtn: string;
      syncing: string;
      curveTitle: string;
      audienceWatchLabel: string;
      relativePerfLabel: string;
      elapsedAxisLabel: string;
      introRetention: string;
      medianWatch: string;
      endRetention: string;
      steepestDrop: string;
      pointsCount: string;
      generateInsightsBtn: string;
      generatingInsights: string;
      insightsUnavailableHint: string;
      observedDataTitle: string;
      aiInterpretationTitle: string;
      suggestedActionsTitle: string;
      dropOffHypotheses: string;
      strengthsObserved: string;
      emptyCurveTitle: string;
      csvPanelTitle: string;
      csvPanelHint: string;
      csvFileLabel: string;
      csvDurationLabel: string;
      csvAnalyzeBtn: string;
      csvAnalyzing: string;
      csvHookLeakLabel: string;
      csvHookLeakHint: string;
      csvSlideLabel: string;
      csvSlideHint: string;
      csvCliffsTitle: string;
      csvNoCliffs: string;
      csvPointsLabel: string;
      csvToolkitUnavailableTitle: string;
      csvToolkitUnavailableHint: string;
    };
    commentsIntel: {
      heading: string;
      subheading: string;
      readOnlyBannerTitle: string;
      readOnlyBannerBody: string;
      tabOverview: string;
      tabTopics: string;
      tabQuestions: string;
      tabExplorer: string;
      analyzeBtn: string;
      reanalyzeBtn: string;
      analyzing: string;
      syncCommentsBtn: string;
      totalSynced: string;
      analyzedCount: string;
      questionsCount: string;
      topicClustersCount: string;
      sentimentTitle: string;
      spamRiskTitle: string;
      spamAdvisoryNote: string;
      languageDistTitle: string;
      allSentiments: string;
      allSpamRisks: string;
      sentimentLabels: Record<string, string>;
      spamLabels: Record<string, string>;
      inspectSource: string;
      sourceModalTitle: string;
      contentOpportunity: string;
      firstLastObserved: string;
      sampleComments: string;
      noAnalyzedYetTitle: string;
      noAnalyzedYetBody: string;
      noTopicsYet: string;
      noQuestionsYet: string;
      jobStatusBanner: string;
    };
    competitors: {
      heading: string;
      subheading: string;
      publicOnlyBannerTitle: string;
      publicOnlyBannerBody: string;
      tabWatchlist: string;
      tabComparison: string;
      addCompetitorBtn: string;
      identifierLabel: string;
      identifierPlaceholder: string;
      identifierHint: string;
      notesLabel: string;
      tagsLabel: string;
      tagsPlaceholder: string;
      addSubmitBtn: string;
      adding: string;
      syncNow: string;
      syncing: string;
      pauseBtn: string;
      resumeBtn: string;
      deleteBtn: string;
      deleteConfirmTitle: string;
      deleteConfirmBody: string;
      confirmDelete: string;
      inspectDetail: string;
      backToWatchlist: string;
      noCompetitorsTitle: string;
      noCompetitorsBody: string;
      hiddenSubscribers: string;
      unavailableMetric: string;
      recentVideosTitle: string;
      noTrackedVideos: string;
      snapshotHistoryTitle: string;
      noSnapshotsYet: string;
      syncRunsTitle: string;
      generateInsightsBtn: string;
      generatingInsights: string;
      insightsTitle: string;
      titlePatterns: string;
      recurringTopics: string;
      cadenceAssessment: string;
      strategicTakeaways: string;
      compareOwnChannel: string;
      compareOwnBadge: string;
      compareCompBadge: string;
      colChannel: string;
      colSubscribers: string;
      colTotalViews: string;
      colVideos: string;
      colUploads30d: string;
      colAvgViews: string;
      colAvgLikes: string;
      colAvgComments: string;
      statusLabels: Record<string, string>;
      tabSwipe: string;
      swipePanelTitle: string;
      swipePanelHint: string;
      swipeImportBtn: string;
      swipeJsonLabel: string;
      swipeJsonPlaceholder: string;
      swipeMinLabel: string;
      swipeAnalyzeBtn: string;
      swipeAnalyzing: string;
      swipeInvalidJson: string;
      swipeOutliersTitle: string;
      swipeNoOutliers: string;
      swipeColTitle: string;
      swipeColChannel: string;
      swipeColMultiple: string;
      swipeColViewsVsMedian: string;
      swipeColFormula: string;
      swipeColLink: string;
      swipeSkippedTitle: string;
      swipeSkippedHint: string;
      swipeVideosUnit: string;
      swipeOpenVideo: string;
      swipeToolkitUnavailableTitle: string;
      swipeToolkitUnavailableHint: string;
      swipeSummaryVideos: string;
      swipeSummaryOutliers: string;
    };
  };
  phase5: {
    media: {
      heading: string;
      subheading: string;
      tabLibrary: string;
      tabJobs: string;
      uploadTitle: string;
      uploadDropHint: string;
      uploadFormatsHint: string;
      assetTitleLabel: string;
      assetTitlePlaceholder: string;
      linkVideoLabel: string;
      noLinkedVideo: string;
      uploadBtn: string;
      uploading: string;
      searchPlaceholder: string;
      noAssetsTitle: string;
      noAssetsBody: string;
      previewTitle: string;
      metadataTitle: string;
      profilesTitle: string;
      derivativesTitle: string;
      jobsTitle: string;
      runProfileBtn: string;
      runningJob: string;
      retryJob: string;
      cancelJob: string;
      deleteAsset: string;
      deleteConfirm: string;
      downloadFile: string;
      noDerivatives: string;
      noJobs: string;
      runtimeAvailable: string;
      runtimeUnavailable: string;
      sourcePreservedNote: string;
      duration: string;
      resolution: string;
      codecs: string;
      fileSize: string;
      compatibility: string;
      openChapters: string;
      openShorts: string;
      deadAirTitle: string;
      deadAirHint: string;
      deadAirFloorLabel: string;
      deadAirRunBtn: string;
      deadAirRunning: string;
      deadAirSummaryRemoved: string;
      deadAirSummaryShorter: string;
      deadAirSummaryCuts: string;
      deadAirColStart: string;
      deadAirColEnd: string;
      deadAirColDuration: string;
      deadAirNoCuts: string;
      deadAirNoTranscript: string;
      deadAirUnavailableTitle: string;
      deadAirUnavailableHint: string;
      deadAirSecondsUnit: string;
    };
    chapters: {
      heading: string;
      subheading: string;
      selectTargetLabel: string;
      noTargetsHint: string;
      transcriptTitle: string;
      transcriptEmpty: string;
      transcriptPlaceholder: string;
      uploadTranscriptFile: string;
      saveTranscriptBtn: string;
      savingTranscript: string;
      sttUnavailableTitle: string;
      generateBtn: string;
      generating: string;
      editorTitle: string;
      addChapter: string;
      saveDraftBtn: string;
      validateBtn: string;
      approveBtn: string;
      exportCopyBtn: string;
      copiedExport: string;
      validationPassed: string;
      validationFailed: string;
      reapprovalWarning: string;
      approvalNote: string;
      draftHistoryTitle: string;
      noDraftYet: string;
      colTime: string;
      colTitle: string;
      colDescription: string;
    };
    shorts: {
      heading: string;
      subheading: string;
      selectTargetLabel: string;
      discoverBtn: string;
      discovering: string;
      noCandidatesTitle: string;
      noCandidatesBody: string;
      measuredSignalsTitle: string;
      aiAssessmentTitle: string;
      retentionAvailable: string;
      retentionUnavailable: string;
      localMediaReady: string;
      localMediaMissing: string;
      cropModeLabel: string;
      cropCenter: string;
      cropCustomOffset: string;
      cropBlurBg: string;
      cropOffsetLabel: string;
      burnSubtitlesLabel: string;
      startSecLabel: string;
      endSecLabel: string;
      saveCandidateBtn: string;
      approveCandidateBtn: string;
      renderVerticalBtn: string;
      rendering: string;
      previewRenderedTitle: string;
      downloadShortBtn: string;
      noAutoPublishNote: string;
      reasonsTitle: string;
      excerptTitle: string;
    };
  };
  phase6: {
    disabledBannerTitle: string;
    disabledBannerBody: string;
    internalScheduleNotice: string;
    statusLabels: {
      DRAFT: string;
      IN_REVIEW: string;
      CHANGES_REQUESTED: string;
      APPROVED: string;
      SCHEDULED: string;
      READY_TO_PUBLISH: string;
      EXTERNAL_PUBLISHING_DISABLED: string;
      CANCELLED: string;
      ARCHIVED: string;
    };
    readinessLabels: {
      READY: string;
      BLOCKED: string;
      NEEDS_REVIEW: string;
      WARNING: string;
      UNAVAILABLE: string;
    };
    checkStatusLabels: {
      VALID: string;
      INVALID: string;
      WARNING: string;
      UNAVAILABLE: string;
      NOT_APPLICABLE: string;
    };
    decisionLabels: {
      SUBMITTED: string;
      APPROVED: string;
      CHANGES_REQUESTED: string;
      WITHDRAWN: string;
      CANCELLED: string;
      INVALIDATED: string;
    };
    workspace: {
      heading: string;
      subheading: string;
      createPackageBtn: string;
      searchPlaceholder: string;
      allStatuses: string;
      allTypes: string;
      noPackagesTitle: string;
      noPackagesBody: string;
      tabDetails: string;
      tabPreflight: string;
      tabHistory: string;
      tabApprovals: string;
      fieldTitle: string;
      fieldDescription: string;
      fieldTags: string;
      fieldContentType: string;
      fieldVisibility: string;
      fieldLanguage: string;
      fieldTimezone: string;
      fieldChannel: string;
      fieldVideoAsset: string;
      fieldThumbnailAsset: string;
      fieldDraft: string;
      fieldScriptDraft: string;
      fieldChapterDraft: string;
      fieldShortsCandidate: string;
      fieldIncludeChapters: string;
      fieldNotes: string;
      saveBtn: string;
      saving: string;
      submitReviewBtn: string;
      withdrawReviewBtn: string;
      deleteBtn: string;
      deleteConfirm: string;
      runPreflightBtn: string;
      runningPreflight: string;
      exportJson: string;
      exportMarkdown: string;
      exportText: string;
      exportModalTitle: string;
      copyContent: string;
      downloadFile: string;
      staleApprovalBanner: string;
      stalePreflightBanner: string;
      externalPublishingDisabledBtn: string;
      openApprovals: string;
      openCalendar: string;
      noSelection: string;
    };
    approvals: {
      heading: string;
      subheading: string;
      pendingTab: string;
      historyTab: string;
      noPendingTitle: string;
      noPendingBody: string;
      commentLabel: string;
      commentPlaceholder: string;
      approveBtn: string;
      requestChangesBtn: string;
      cancelApprovalBtn: string;
      staleWarning: string;
      versionBoundNote: string;
      colActor: string;
      colDecision: string;
      colVersion: string;
      colComment: string;
      colDate: string;
    };
    calendar: {
      heading: string;
      subheading: string;
      viewMonth: string;
      viewWeek: string;
      viewAgenda: string;
      timezoneLabel: string;
      unscheduledApprovedTitle: string;
      draftsTitle: string;
      noSchedulesTitle: string;
      noSchedulesBody: string;
      scheduleBtn: string;
      rescheduleBtn: string;
      cancelScheduleBtn: string;
      conflictWarning: string;
      modalScheduleTitle: string;
      dateTimeLabel: string;
      durationLabel: string;
      notesLabel: string;
      reasonLabel: string;
      confirmSchedule: string;
      confirmReschedule: string;
    };
  };
  phase7: {
    pageTitle: string;
    pageSubtitle: string;
    newProjectBtn: string;
    searchPlaceholder: string;
    allStatuses: string;
    includeArchived: string;
    emptyProjectsTitle: string;
    emptyProjectsBody: string;
    backToList: string;
    externalPublishingDisabledBanner: string;
    tabs: {
      brief: string;
      outline: string;
      script: string;
      hooks: string;
      titles: string;
      thumbnails: string;
      seo: string;
      assembly: string;
      sources: string;
      jobs: string;
      usage: string;
    };
    actions: {
      createProject: string;
      saveBrief: string;
      validateBrief: string;
      analyzeBrief: string;
      generateOutline: string;
      saveOutline: string;
      runFullPipeline: string;
      regenerateSection: string;
      saveSectionEdit: string;
      selectVariant: string;
      retryJob: string;
      cancelJob: string;
      saveToDraftLibrary: string;
      preparePublishing: string;
      openPublishingPackage: string;
      openDraft: string;
      archiveProject: string;
      deleteProject: string;
      addOutlineItem: string;
      removeItem: string;
      moveUp: string;
      moveDown: string;
      cancel: string;
    };
    labels: {
      projectTitle: string;
      contentIdea: string;
      workingTitle: string;
      mainTopic: string;
      intendedAudience: string;
      audienceLevel: string;
      primaryObjective: string;
      keyMessage: string;
      desiredOutcome: string;
      contentFormat: string;
      estimatedDuration: string;
      tone: string;
      language: string;
      primaryKeywords: string;
      secondaryKeywords: string;
      supportingPoints: string;
      excludedTopics: string;
      referenceMaterial: string;
      userInstructions: string;
      version: string;
      origin: string;
      variants: string;
      activeVariant: string;
      noSectionYet: string;
      noSourcesTitle: string;
      noSourcesBody: string;
      noJobsTitle: string;
      noJobsBody: string;
      noUsageData: string;
      totalRuns: string;
      totalTokens: string;
      estimatedCost: string;
      commaSeparatedHint: string;
      lineSeparatedHint: string;
      userEditedProtectedNote: string;
      draftSavedSuccess: string;
      publishingPreparedSuccess: string;
      readinessChecks: string;
      blockingIssue: string;
      warningIssue: string;
      readyForHandoff: string;
      notReadyYet: string;
    };
    status: Record<
      | 'IDEA'
      | 'BRIEF_READY'
      | 'GENERATING'
      | 'DRAFT_READY'
      | 'REFINING'
      | 'CONTENT_REVIEW'
      | 'SAVED'
      | 'READY_FOR_PUBLISHING'
      | 'ARCHIVED',
      string
    >;
    origin: Record<'AI_GENERATED' | 'USER_EDITED' | 'USER_SELECTED' | 'IMPORTED', string>;
    jobStatus: Record<'QUEUED' | 'PROCESSING' | 'COMPLETED' | 'PARTIAL' | 'FAILED' | 'CANCELLED', string>;
    modalCreateTitle: string;
    confirmDeleteProject: string;
  };
  toolkit: {
    heading: string;
    subheading: string;
    tabTools: string;
    tabSkills: string;
    notInstalledTitle: string;
    notInstalledBody: string;
    loadingTools: string;
    loadingSkills: string;
    selectFile: string;
    fileSelected: string;
    clearFile: string;
    fileTooLarge: string;
    fileReadError: string;
    textInputLabel: string;
    textInputPlaceholder: string;
    flagsLabel: string;
    runBtn: string;
    runningBtn: string;
    outputTitle: string;
    parsedJsonLabel: string;
    rawStdoutLabel: string;
    stderrLabel: string;
    exitCodeLabel: string;
    timedOutBanner: string;
    noOutputYet: string;
    runFailed: string;
    runSucceeded: string;
    exampleLabel: string;
    acceptedFormatsLabel: string;
    skillsListTitle: string;
    skillsCountLabel: string;
    skillDetailPlaceholder: string;
    copyPrompt: string;
    copiedPrompt: string;
    hasToolBadge: string;
    promptOnlyBadge: string;
    promptDisplayNote: string;
    skillsLoadError: string;
    skillDetailError: string;
    runnableBadge: string;
    runWithAiTitle: string;
    runWithAiInputLabel: string;
    runWithAiPlaceholder: string;
    runWithAiBtn: string;
    runningWithAiBtn: string;
    runWithAiResultTitle: string;
    runWithAiProviderLabel: string;
    runWithAiModelLabel: string;
    runWithAiLatencyLabel: string;
    runWithAiNoProviderTitle: string;
    runWithAiNoProviderBody: string;
    openAiSettingsLink: string;
    runWithAiToolBackedNote: string;
    goToToolCardBtn: string;
    runWithAiFailed: string;
    charsLabel: string;
    toolLabels: Record<string, { label: string; description: string; inputLabel: string; inputHint: string }>;
    flagLabels: Record<string, string>;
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
        title: 'SEO Studio',
        shortDesc: 'AI-assisted YouTube titles, descriptions, keyword clusters, and 500-char tag packages in Arabic and English.',
      },
      'ai-history': {
        title: 'AI History & Usage',
        shortDesc: 'Inspect AI generation runs, provider latency, token consumption, and linked content drafts.',
      },
      'draft-library': {
        title: 'Draft Library',
        shortDesc: 'Manage scripts, hooks, title/thumbnail analyses, and SEO packages with immutable version history.',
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
      toolkit: {
        title: 'Toolkit Bridge',
        shortDesc: 'Run the original vendored youtube-agent-skill Python tools and browse all 11 SKILL.md prompts.',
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
      subheading: 'Phase 5 Video Processing, Chapters Generator, and Shorts Discovery active alongside PostgreSQL, Redis/BullMQ, YouTube Data/Analytics v2, AI Studio, and Intelligence Engine.',
      kpiPhase: 'Implementation Phase',
      kpiPhaseDetail: 'Core + YouTube + AI Studio + Analytics + Video Processing & Shorts',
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
      noChannelsForVideos: 'Connect a YouTube channel first to sync and browse videos here.',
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
      quotaUsedToday: 'Consumed Today',
      quotaRemaining: 'Remaining Before Hard Stop',
      quotaConsumedPctLabel: 'consumed today',
      quotaCapOfPoolLabel: 'of daily pool',
      quotaUnitsLeftBeforeStop: 'units remaining before safety stop',
      quotaHardStopAlert: 'Daily quota safety hard-stop cap has been reached. Non-essential Data API sync calls are deferred until the next Pacific Time reset.',
      quotaByOperation: 'Usage Breakdown by Operation',
      quotaRecentFailures: 'Recent Blocked / Failed API Calls',
      noQuotaUsageToday: 'No YouTube Data API units consumed today.',
      readOnlyBadge: 'Phase 2 Read-Only',
      openYouTubeHub: 'Open YouTube Hub',
      syncTypes: {
        CHANNEL_SYNC: 'Channel Sync',
        VIDEO_SYNC: 'Video Sync',
        ANALYTICS_SYNC: 'Analytics Sync',
        COMMENTS_SYNC: 'Comments Sync',
        TOKEN_REFRESH: 'Token Refresh',
      },
      syncModes: {
        INITIAL: 'Initial Full Sync',
        INCREMENTAL: 'Incremental Sync',
        MANUAL: 'Manual Sync',
      },
      syncStatuses: {
        QUEUED: 'Queued',
        PROCESSING: 'Processing',
        COMPLETED: 'Completed',
        FAILED: 'Failed',
        DEFERRED_QUOTA: 'Deferred (Quota)',
        CANCELLED: 'Cancelled',
      },
      availabilityStatuses: {
        AVAILABLE: 'Available',
        UNAVAILABLE: 'Unavailable',
        DELETED: 'Deleted',
      },
      connectionStatuses: {
        CONNECTED: 'Connected',
        DISCONNECTED: 'Disconnected',
        REVOKED: 'Revoked',
        TOKEN_EXPIRED: 'Token Expired',
        ERROR: 'Error',
      },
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
    aiContent: {
      providerNotConfiguredTitle: 'AI Provider Configuration Required',
      providerNotConfiguredBody: 'No active AI provider is currently enabled and configured on the server. Enable Gemini or OpenAI in AI Provider Settings and configure its server API key to run live generations.',
      openAiSettings: 'Open AI Provider Settings',
      optionalContextLabel: 'Optional YouTube Channel Context',
      noChannelContext: 'None (general creator mode)',
      outputLanguage: 'Output Language',
      arabicLabel: 'Arabic (العربية)',
      englishLabel: 'English',
      copy: 'Copy',
      copied: 'Copied',
      exportTxt: 'Export TXT',
      exportMd: 'Export Markdown',
      saveDraft: 'Save Draft',
      saveNewVersion: 'Save New Version',
      savedDraftNotice: 'Saved to Draft Library.',
      savedVersionNotice: 'Saved new immutable version.',
      aiEstimateBadge: 'AI-Assisted Estimate (Not Real CTR / Retention)',
      aiRecommendationBadge: 'AI Recommendation (No Live Search Volume / Trends)',
      internalApprovalNote: 'Draft approval is internal review status only — does not publish to YouTube.',
      scriptWriter: {
        heading: 'AI Script Writer',
        subheading: 'Generate and edit structured bilingual YouTube scripts with hooks, sections, talking points, transitions, and immutable version drafts.',
        topicLabel: 'Video Topic / Core Angle',
        topicPlaceholder: 'e.g. How to build a reliable self-hosted Docker stack for creators',
        audienceLabel: 'Target Audience',
        audiencePlaceholder: 'e.g. Tech-savvy YouTube creators and solo developers',
        formatLabel: 'Script Format',
        toneLabel: 'Delivery Tone',
        durationLabel: 'Target Duration',
        keyPointsLabel: 'Key Points to Cover (one per line)',
        keyPointsPlaceholder: 'Point 1: Why self-hosting matters\nPoint 2: Docker Compose architecture\nPoint 3: Backup strategy',
        ctaLabel: 'Call-to-Action Goal',
        ctaPlaceholder: 'e.g. Subscribe and download the checklist in the description',
        generateBtn: 'Generate Script',
        generating: 'Generating Script...',
        regenerateBtn: 'Regenerate Full Script',
        improveSection: 'Improve',
        expandSection: 'Expand',
        shortenSection: 'Shorten',
        changeTone: 'Apply Tone',
        switchLanguage: 'Switch Output Language',
        workingTitle: 'Working Title',
        hookSection: 'Opening Hook (First 15–30s)',
        introSection: 'Introduction & Context',
        mainSections: 'Main Script Sections',
        talkingPoints: 'Supporting Talking Points',
        transitions: 'Transitions',
        ctaSection: 'Call to Action',
        closingSection: 'Closing',
        emptyState: 'Enter your video topic, audience, and format on the left to generate a structured, editable YouTube script.',
      },
      hookLab: {
        heading: 'Hook Lab',
        subheading: 'Evaluate opening hooks across 8 editorial criteria, uncover weak spots, generate stronger rewrites, and compare versions side by side.',
        hookInputLabel: 'Opening Hook Text',
        hookInputPlaceholder: 'Paste your opening 1–3 sentences here...',
        topicLabel: 'Video Topic',
        topicPlaceholder: 'e.g. Why most YouTube intros lose 40% of viewers',
        audienceLabel: 'Target Audience',
        styleLabel: 'Hook Style',
        evaluateBtn: 'Evaluate Hook',
        evaluating: 'Evaluating...',
        improveBtn: 'Improve & Generate Alternatives',
        improving: 'Improving...',
        overallScore: 'Overall AI Estimate',
        criteriaTitle: '8-Criterion Breakdown',
        strengths: 'Strengths',
        weaknesses: 'Weaknesses',
        explanation: 'Editorial Explanation',
        suggestions: 'Improvement Suggestions',
        alternatives: 'Alternative Hooks',
        compareTitle: 'Before / After Comparison',
        originalLabel: 'Original Hook',
        improvedLabel: 'Improved Hook',
        useHook: 'Load into Editor',
        emptyState: 'Paste a candidate opening hook and run an evaluation or improvement pass to view the 8-criterion scorecard and alternatives.',
        toolkitTopPick: 'Top Pick',
        toolkitScoreLabel: 'Hook Score',
      },
      titleThumbLab: {
        heading: 'Title & Thumbnail Lab',
        subheading: 'Score multiple title candidates across 8 clarity/clickbait criteria and run multimodal vision critiques on uploaded thumbnail drafts.',
        tabTitles: 'Title Analyzer',
        tabThumbnail: 'Thumbnail Critique',
        tabCompare: 'Title + Thumbnail Pairing',
        candidatesLabel: 'Candidate Titles (up to 8)',
        addCandidate: 'Add Candidate',
        analyzeTitlesBtn: 'Analyze Titles',
        analyzing: 'Analyzing...',
        recommendedTitle: 'Recommended Title',
        alternativeTitles: 'Suggested Alternatives',
        uploadLabel: 'Upload Thumbnail Image (PNG, JPEG, WEBP — max 5 MB)',
        uploadHint: 'Validated server-side by binary signature. No external image URLs are fetched.',
        associatedTitleLabel: 'Paired Video Title (Optional)',
        analyzeThumbBtn: 'Analyze Thumbnail',
        visionUnsupportedTitle: 'Vision Model Required for Thumbnail Analysis',
        actionableSuggestions: 'Actionable Visual Improvements',
        alignmentNotes: 'Title & Thumbnail Alignment',
        compareEmpty: 'Analyze at least one title and upload a thumbnail critique to compare your packaging side by side.',
        saveTitleDraft: 'Save Title Analysis Draft',
        saveThumbDraft: 'Save Thumbnail Analysis Draft',
        thumbTextLabel: 'Thumbnail Text (Optional, for lint check)',
        thumbTextPlaceholder: 'e.g. 3X FASTER',
        lintTitlesBtn: 'Lint Titles',
        linting: 'Linting...',
        lintResultsTitle: 'Title Lint Results',
        lintScoreLabel: 'Lint Score',
        lintCharsUnit: 'chars',
        lintIssuesTitle: 'Issues',
        lintGoodTitle: 'What Works',
        lintNoIssues: 'No issues found.',
        lintUnavailableTitle: 'Title Linter Unavailable',
        lintUnavailableHint: 'The youtube-agent-skill toolkit is not installed on this server. AI title analysis still works normally.',
      },
      seoStudio: {
        heading: 'SEO Studio',
        subheading: 'Generate structured YouTube titles, descriptions, keyword groups, hashtags, and 500-character compliant tags in Arabic or English.',
        workingTitleLabel: 'Working Title (Optional)',
        summaryLabel: 'Script Summary / Key Takeaways',
        summaryPlaceholder: 'Briefly summarize what viewers will learn in this video...',
        generateBtn: 'Generate SEO Package',
        improveDescBtn: 'Improve Description',
        altTitlesBtn: 'Generate Alternative Titles',
        generating: 'Generating SEO Package...',
        recommendedTitle: 'Recommended Title',
        altTitles: 'Alternative Titles',
        description: 'YouTube Description',
        primaryKeywords: 'Primary Keywords',
        secondaryKeywords: 'Secondary Keywords',
        tagsLabel: 'Suggested Tags',
        tagBudgetLabel: 'YouTube Tag Budget',
        hashtagsLabel: 'Hashtags',
        structureLabel: 'Description Structure Plan',
        searchIntentsLabel: 'Audience Search Intents',
        emptyState: 'Enter your video topic and optional script summary to generate an editable YouTube SEO package.',
      },
      draftLibrary: {
        heading: 'Draft Library',
        subheading: 'Central workspace for all AI-assisted scripts, hooks, title/thumbnail analyses, and SEO packages with immutable version snapshots.',
        searchPlaceholder: 'Search drafts by title...',
        allTypes: 'All Types',
        allStatuses: 'All Statuses',
        allLanguages: 'All Languages',
        showArchived: 'Include Archived',
        noDraftsTitle: 'No content drafts yet',
        noDraftsBody: 'Generate a script, hook, title analysis, thumbnail critique, or SEO package and save it to build your library.',
        openInEditor: 'Inspect / Edit',
        duplicate: 'Duplicate',
        archive: 'Archive',
        deleteBtn: 'Delete',
        deleteConfirmTitle: 'Delete Content Draft Permanently?',
        deleteConfirmBody: 'This permanently deletes the draft and all of its version snapshots from PostgreSQL. This action cannot be undone.',
        confirmDelete: 'Delete Permanently',
        versionsTitle: 'Immutable Version History',
        compareVersions: 'Compare Versions',
        saveChanges: 'Save Metadata / Status',
        saveAsNewVersion: 'Save as New Version',
        changeSummaryPlaceholder: 'Optional change note for this version...',
        statusLabels: {
          DRAFT: 'Draft',
          IN_REVIEW: 'In Review',
          APPROVED: 'Approved (Internal)',
          ARCHIVED: 'Archived',
        },
        typeLabels: {
          SCRIPT: 'Script',
          HOOK: 'Hook',
          TITLE_ANALYSIS: 'Title Analysis',
          THUMBNAIL_ANALYSIS: 'Thumbnail Analysis',
          SEO_PACKAGE: 'SEO Package',
        },
      },
      aiHistory: {
        heading: 'AI Generation History & Usage',
        subheading: 'Audit AI generation runs, inspect safe execution metadata, jump to linked drafts, and monitor token consumption.',
        tabRuns: 'Generation Runs',
        tabUsage: 'Usage & Token Summary',
        allTypes: 'All Generation Types',
        allProviders: 'All Providers',
        allStatuses: 'All Statuses',
        noRuns: 'No AI generation runs recorded yet.',
        colTime: 'Time',
        colType: 'Generation',
        colProvider: 'Provider / Model',
        colLanguage: 'Lang',
        colStatus: 'Status',
        colTokens: 'Tokens',
        colDuration: 'Duration',
        colDraft: 'Linked Draft',
        openDraft: 'Open Draft',
        runDetailTitle: 'Execution Details',
        totalCalls: 'Total AI Calls',
        successRate: 'Successful Calls',
        totalTokens: 'Total Tokens',
        estCost: 'Estimated Cost (USD)',
        usageByProvider: 'Breakdown by Provider',
        usageByTask: 'Breakdown by Task',
        statusLabels: {
          QUEUED: 'Queued',
          PROCESSING: 'Processing',
          COMPLETED: 'Completed',
          FAILED: 'Failed',
        },
        generationTypeLabels: {
          script_generate: 'Script Generate',
          script_regenerate: 'Script Revise',
          hook_evaluate: 'Hook Evaluate',
          hook_improve: 'Hook Improve',
          title_analyze: 'Title Analyze',
          thumbnail_analyze: 'Thumbnail Critique',
          seo_generate: 'SEO Package',
        },
      },
    },
    phase4: {
      availabilityLabels: {
        AVAILABLE: 'Available',
        NO_DATA: 'No Data',
        NOT_CONNECTED: 'Not Connected',
        NOT_AUTHORIZED: 'Not Authorized',
        NOT_SUPPORTED: 'Not Supported',
        PENDING: 'Pending',
        FAILED: 'Failed',
      },
      freshnessLabels: {
        fresh: 'Fresh',
        stale: 'Stale (>24h)',
        never_synced: 'Never Synced',
      },
      analytics: {
        tabOverview: 'Overview',
        tabVideos: 'Video Analytics',
        tabVideoDetail: 'Video Detail',
        range365d: '365 Days',
        previousPeriod: 'vs prev period',
        noBaseline: 'No baseline',
        lastSynced: 'Last synced',
        daysWithData: 'days with data',
        searchVideosPlaceholder: 'Search synced videos by title or video ID...',
        sortViews: 'Views',
        sortWatchTime: 'Watch Time',
        sortAvgPct: 'Avg View %',
        sortAvgDur: 'Avg Duration',
        sortSubscribers: 'Net Subscribers',
        sortPublished: 'Newest Published',
        inspectVideo: 'Inspect',
        viewRetention: 'View Audience Retention',
        backToVideos: 'Back to Video Analytics',
        lifetimeViews: 'Lifetime Views (Data API)',
        lifetimeLikes: 'Lifetime Likes',
        lifetimeComments: 'Lifetime Comments',
        rangeSummaryTitle: 'Selected Date Range Performance',
        dailyTrendsTitle: 'Video Daily Trends',
      },
      retention: {
        heading: 'Audience Retention',
        subheading: 'Owned-video retention curves sourced strictly from official YouTube Analytics API v2 (audienceWatchRatio & relativeRetentionPerformance).',
        ownerOnlyNotice: 'Audience retention is strictly available for your own connected YouTube channels. Competitor retention is never available via official YouTube APIs.',
        selectChannel: 'Channel',
        selectVideo: 'Video',
        noVideosAvailable: 'No synced videos found for this channel.',
        syncRetentionBtn: 'Sync Retention Curve',
        syncing: 'Syncing Retention...',
        curveTitle: 'Audience Watch Ratio Over Video Timeline',
        audienceWatchLabel: 'Audience Watch Ratio (%)',
        relativePerfLabel: 'Relative Retention (0–100%)',
        elapsedAxisLabel: 'Elapsed Video Progress (%)',
        introRetention: 'Intro Retention (~10%)',
        medianWatch: 'Median Watch Ratio',
        endRetention: 'End Retention',
        steepestDrop: 'Steepest Observed Drop',
        pointsCount: 'Curve Data Points',
        generateInsightsBtn: 'Generate AI Retention Insights',
        generatingInsights: 'Analyzing Curve...',
        insightsUnavailableHint: 'AI retention insights require an available retention curve for this video.',
        observedDataTitle: 'Observed YouTube Analytics Data',
        aiInterpretationTitle: 'AI Diagnostic Interpretation (Advisory)',
        suggestedActionsTitle: 'Suggested Editorial Actions',
        dropOffHypotheses: 'Drop-Off Hypotheses',
        strengthsObserved: 'Strengths Observed',
        emptyCurveTitle: 'Retention curve unavailable for this video',
        csvPanelTitle: 'Studio Retention CSV Analyzer',
        csvPanelHint: 'Upload a 2-column YouTube Studio retention CSV export (minimum 8 points, max 1 MB).',
        csvFileLabel: 'Choose Studio CSV (.csv)',
        csvDurationLabel: 'Video duration (sec)',
        csvAnalyzeBtn: 'Analyze CSV',
        csvAnalyzing: 'Analyzing...',
        csvHookLeakLabel: 'Hook Leak (First 30s)',
        csvHookLeakHint: 'Audience lost in the opening 30 seconds.',
        csvSlideLabel: 'Middle Slide Rate',
        csvSlideHint: 'Gradual drop across the flat middle.',
        csvCliffsTitle: 'Steepest Cliffs',
        csvNoCliffs: 'No steep drop-off cliffs detected.',
        csvPointsLabel: 'CSV Points',
        csvToolkitUnavailableTitle: 'Retention Analyzer Unavailable',
        csvToolkitUnavailableHint: 'The youtube-agent-skill toolkit is not installed on this server. Official YouTube Analytics curves remain available.',
      },
      commentsIntel: {
        heading: 'Comments Intelligence',
        subheading: 'Strictly read-only AI sentiment, topic clustering, audience questions, and advisory spam risk derived from your synced YouTube comments.',
        readOnlyBannerTitle: 'Strictly Read-Only Mode',
        readOnlyBannerBody: 'Comments Intelligence is read-only. Posting replies, deleting, hiding, or moderating comments on YouTube is disabled by architecture.',
        tabOverview: 'Overview & Sentiment',
        tabTopics: 'Topic Clusters',
        tabQuestions: 'Questions & Opportunities',
        tabExplorer: 'Raw Comments Explorer',
        analyzeBtn: 'Analyze New Comments',
        reanalyzeBtn: 'Re-Analyze All',
        analyzing: 'Starting Analysis...',
        syncCommentsBtn: 'Sync Comments',
        totalSynced: 'Synced Comments',
        analyzedCount: 'Analyzed by AI',
        questionsCount: 'Audience Questions',
        topicClustersCount: 'Topic Clusters',
        sentimentTitle: 'Sentiment Distribution',
        spamRiskTitle: 'Advisory Spam Risk',
        spamAdvisoryNote: 'Spam risk flags are advisory only — no comments are automatically hidden, deleted, or moderated.',
        languageDistTitle: 'Detected Languages',
        allSentiments: 'All Sentiments',
        allSpamRisks: 'All Spam Levels',
        sentimentLabels: {
          POSITIVE: 'Positive',
          NEUTRAL: 'Neutral',
          NEGATIVE: 'Negative',
          MIXED: 'Mixed',
          UNKNOWN: 'Unknown',
        },
        spamLabels: {
          LOW: 'Low Risk',
          MEDIUM: 'Medium Risk',
          HIGH: 'High Risk (Advisory)',
          UNKNOWN: 'Unknown',
        },
        inspectSource: 'Inspect Source',
        sourceModalTitle: 'Source Comment & AI Classification',
        contentOpportunity: 'Content Opportunity',
        firstLastObserved: 'Observed Window',
        sampleComments: 'Traceable Sample Comments',
        noAnalyzedYetTitle: 'No comments have been analyzed yet',
        noAnalyzedYetBody: 'Sync comments from a connected channel, then click "Analyze New Comments" to run read-only AI classification.',
        noTopicsYet: 'No recurring topic clusters have been generated yet.',
        noQuestionsYet: 'No audience questions or content opportunities detected yet.',
        jobStatusBanner: 'Analysis Job Status',
      },
      competitors: {
        heading: 'Competitor Intelligence',
        subheading: 'Track public YouTube competitor channels via official quota-guarded YouTube Data API v3 endpoints and compare strictly public metrics.',
        publicOnlyBannerTitle: 'Public YouTube Data Only',
        publicOnlyBannerBody: 'Only official public YouTube Data API v3 metadata is collected. Private analytics, revenue, CTR, impressions, and audience retention are never available for competitors.',
        tabWatchlist: 'Tracked Watchlist',
        tabComparison: 'Public Comparison',
        addCompetitorBtn: 'Add Competitor',
        identifierLabel: 'Channel ID, @handle, or YouTube Channel URL',
        identifierPlaceholder: 'e.g. UCxxxxxxxxxxxxxxxxxxxxxx or @channelhandle',
        identifierHint: 'Only canonical YouTube channel IDs (UC...), @handles, or official youtube.com channel URLs are accepted.',
        notesLabel: 'Internal Notes (Optional)',
        tagsLabel: 'Tags (comma-separated)',
        tagsPlaceholder: 'e.g. tech, arabic, tutorials',
        addSubmitBtn: 'Add & Sync Public Data',
        adding: 'Resolving Channel...',
        syncNow: 'Sync Public Data',
        syncing: 'Syncing...',
        pauseBtn: 'Pause',
        resumeBtn: 'Resume',
        deleteBtn: 'Remove',
        deleteConfirmTitle: 'Remove Tracked Competitor?',
        deleteConfirmBody: 'This permanently deletes the tracked competitor record, snapshots, and cached public videos from your workspace.',
        confirmDelete: 'Remove Competitor',
        inspectDetail: 'Inspect',
        backToWatchlist: 'Back to Watchlist',
        noCompetitorsTitle: 'No competitors tracked yet',
        noCompetitorsBody: 'Add a public YouTube channel by Channel ID (UC...) or @handle to track upload cadence, public video performance, and historical snapshots.',
        hiddenSubscribers: 'Hidden by channel',
        unavailableMetric: 'Unavailable',
        recentVideosTitle: 'Recent Public Videos',
        noTrackedVideos: 'No public videos synced yet. Run a sync to fetch recent uploads.',
        snapshotHistoryTitle: 'Historical Public Snapshots',
        noSnapshotsYet: 'Sync over multiple days to build a historical growth curve.',
        syncRunsTitle: 'Recent Sync Runs',
        generateInsightsBtn: 'Generate AI Public Pattern Insights',
        generatingInsights: 'Analyzing Public Patterns...',
        insightsTitle: 'AI Public Pattern Insights (Advisory)',
        titlePatterns: 'Observed Title Patterns',
        recurringTopics: 'Recurring Public Topics',
        cadenceAssessment: 'Upload Cadence Assessment',
        strategicTakeaways: 'Strategic Takeaways',
        compareOwnChannel: 'Own Channel (Public View)',
        compareOwnBadge: 'Your Channel',
        compareCompBadge: 'Competitor',
        colChannel: 'Channel',
        colSubscribers: 'Subscribers',
        colTotalViews: 'Total Views',
        colVideos: 'Videos',
        colUploads30d: 'Uploads (30d)',
        colAvgViews: 'Recent Avg Views',
        colAvgLikes: 'Recent Avg Likes',
        colAvgComments: 'Recent Avg Comments',
        statusLabels: {
          ACTIVE: 'Active',
          PAUSED: 'Paused',
          SYNC_ERROR: 'Sync Error',
          NOT_FOUND: 'Not Found',
        },
        tabSwipe: 'Viral Outliers (Swipe)',
        swipePanelTitle: 'Viral Outlier Ranker (yt-viral)',
        swipePanelHint:
          'Paste or import a collected.json array of videos (max 500 videos, 1 MB). Channels with fewer than 4 videos are skipped instead of ranked on noise.',
        swipeImportBtn: 'Import JSON file',
        swipeJsonLabel: 'Collected videos JSON',
        swipeJsonPlaceholder:
          '[{"channel": "Channel A", "title": "How I Built It", "views": 412000, "url": "https://youtube.com/watch?v=...", "duration": 613}]',
        swipeMinLabel: 'Min multiple',
        swipeAnalyzeBtn: 'Rank Outliers',
        swipeAnalyzing: 'Ranking...',
        swipeInvalidJson: 'Input must be a valid JSON array of video objects.',
        swipeOutliersTitle: 'Ranked Outlier Videos',
        swipeNoOutliers: 'No videos exceeded the selected channel-median multiple.',
        swipeColTitle: 'Video Title',
        swipeColChannel: 'Channel',
        swipeColMultiple: 'Multiple',
        swipeColViewsVsMedian: 'Views / Median',
        swipeColFormula: 'Formula',
        swipeColLink: 'Link',
        swipeSkippedTitle: 'Skipped thin channels (< 4 videos)',
        swipeSkippedHint: 'Excluded from outlier ranking to avoid noisy channel medians:',
        swipeVideosUnit: 'videos',
        swipeOpenVideo: 'Open',
        swipeToolkitUnavailableTitle: 'Toolkit unavailable on this server',
        swipeToolkitUnavailableHint:
          'The vendored yt-viral script (swipe.py) is not installed on this server. Your watchlist and public comparison tabs remain fully available.',
        swipeSummaryVideos: 'Videos analyzed',
        swipeSummaryOutliers: 'Outliers found',
      },
    },
    phase5: {
      media: {
        heading: 'Video Processing & Media Library',
        subheading: 'Upload local video/audio masters, inspect real FFprobe metadata, and run isolated FFmpeg transcoding, thumbnail capture, and audio extraction profiles.',
        tabLibrary: 'Media Library',
        tabJobs: 'Processing Jobs Monitor',
        uploadTitle: 'Upload Local Studio Media',
        uploadDropHint: 'Choose a video or audio file (MP4, MOV, WebM, MKV, MP3, WAV) to stream directly to persistent workspace storage.',
        uploadFormatsHint: 'Validated server-side via binary magic bytes and FFprobe. Originals are never overwritten.',
        assetTitleLabel: 'Asset Title (Optional)',
        assetTitlePlaceholder: 'e.g. Episode 14 Studio Master',
        linkVideoLabel: 'Link to Synced YouTube Video (Optional)',
        noLinkedVideo: 'Standalone local media asset',
        uploadBtn: 'Upload Media Asset',
        uploading: 'Uploading...',
        searchPlaceholder: 'Search media assets by title or filename...',
        noAssetsTitle: 'No media assets uploaded yet',
        noAssetsBody: 'Upload a local studio video or audio file above to inspect metadata, generate web derivatives, extract audio, or render vertical Shorts.',
        previewTitle: 'Authenticated Media Preview',
        metadataTitle: 'FFprobe Technical Metadata',
        profilesTitle: 'Processing Profiles',
        derivativesTitle: 'Generated Derivatives',
        jobsTitle: 'Processing Jobs',
        runProfileBtn: 'Run Profile',
        runningJob: 'Queueing...',
        retryJob: 'Retry',
        cancelJob: 'Cancel',
        deleteAsset: 'Delete Asset',
        deleteConfirm: 'Delete this media asset permanently from storage?',
        downloadFile: 'Download',
        noDerivatives: 'No derivative outputs generated for this asset yet.',
        noJobs: 'No processing jobs recorded yet.',
        runtimeAvailable: 'FFmpeg & FFprobe Ready',
        runtimeUnavailable: 'Worker FFmpeg Binary Required (worker-media)',
        sourcePreservedNote: 'Original source files are strictly preserved; every profile writes a new linked derivative.',
        duration: 'Duration',
        resolution: 'Resolution',
        codecs: 'Codecs',
        fileSize: 'File Size',
        compatibility: 'Compatibility',
        openChapters: 'Chapters',
        openShorts: 'Shorts',
        deadAirTitle: 'Dead Air / Cut List (yt-edit)',
        deadAirHint:
          'Pure transcript analysis via deadair.py: detects pauses above the floor threshold without touching your media file.',
        deadAirFloorLabel: 'Floor (sec)',
        deadAirRunBtn: 'Analyze Cut List',
        deadAirRunning: 'Analyzing...',
        deadAirSummaryRemoved: 'Total removed',
        deadAirSummaryShorter: 'Shorter',
        deadAirSummaryCuts: 'Cuts',
        deadAirColStart: 'Start',
        deadAirColEnd: 'End',
        deadAirColDuration: 'Duration',
        deadAirNoCuts: 'No dead-air pauses exceeded the selected floor threshold.',
        deadAirNoTranscript:
          'No transcript is saved for this asset yet. Add one in Chapters Generator to run dead-air analysis.',
        deadAirUnavailableTitle: 'Toolkit unavailable on this server',
        deadAirUnavailableHint:
          'The vendored yt-edit script (deadair.py) is not installed on this server. Media upload, preview, and FFmpeg transcoding remain fully available.',
        deadAirSecondsUnit: 's',
      },
      chapters: {
        heading: 'Chapters Generator',
        subheading: 'Upload SRT, WebVTT, or timestamped transcripts, generate AI-grounded YouTube chapters, validate official YouTube rules, approve, and export.',
        selectTargetLabel: 'Target Video or Media Asset',
        noTargetsHint: 'Upload a local video in Video Processing or sync a YouTube video first.',
        transcriptTitle: 'Timestamped Transcript Source',
        transcriptEmpty: 'No transcript saved for this video yet. Paste SRT, WebVTT, or MM:SS timestamped lines below.',
        transcriptPlaceholder: '00:00 Introduction and overview\n00:45 Architecture walkthrough\n02:10 Live benchmark results...',
        uploadTranscriptFile: 'Load .srt / .vtt / .txt File',
        saveTranscriptBtn: 'Save Transcript',
        savingTranscript: 'Saving...',
        sttUnavailableTitle: 'Automatic Speech-to-Text Not Configured',
        generateBtn: 'Generate Chapters with AI',
        generating: 'Generating Chapters...',
        editorTitle: 'Interactive Chapters Editor',
        addChapter: 'Add Chapter',
        saveDraftBtn: 'Save Draft',
        validateBtn: 'Validate Rules',
        approveBtn: 'Approve Chapters',
        exportCopyBtn: 'Copy YouTube Chapters',
        copiedExport: 'Copied!',
        validationPassed: 'All YouTube chapter rules passed (00:00 start, >=3 chapters, >=10s spacing).',
        validationFailed: 'YouTube chapter validation found issues that must be resolved before approval.',
        reapprovalWarning: 'Approved chapters were modified — explicit re-approval is required before release use.',
        approvalNote: 'Approval marks chapters ready for export/publishing workflows; NDS Creator Studio never modifies YouTube descriptions automatically.',
        draftHistoryTitle: 'Saved Draft Versions',
        noDraftYet: 'Save a timestamped transcript and click "Generate Chapters with AI" to create your first chapter draft.',
        colTime: 'Start (sec)',
        colTitle: 'Chapter Title',
        colDescription: 'Notes',
      },
      shorts: {
        heading: 'Shorts Discovery & Vertical Rendering',
        subheading: 'Discover short-form clip candidates grounded in transcripts, chapters, and verified retention curves, then render 9:16 vertical MP4 clips via FFmpeg.',
        selectTargetLabel: 'Target Video or Media Asset',
        discoverBtn: 'Discover Shorts Candidates',
        discovering: 'Discovering Clips...',
        noCandidatesTitle: 'No Shorts candidates discovered yet',
        noCandidatesBody: 'Save a timestamped transcript for this video in Chapters Generator (or select a video with a transcript), then run Shorts Discovery.',
        measuredSignalsTitle: 'Measured Signals (Verified Data)',
        aiAssessmentTitle: 'AI Editorial Assessment (Advisory)',
        retentionAvailable: 'Verified YouTube Retention Available',
        retentionUnavailable: 'Retention Data Unavailable (Not Fabricated)',
        localMediaReady: 'Local Source Video Ready for 9:16 Render',
        localMediaMissing: 'Local Source Video Missing — Upload in Video Processing to Render',
        cropModeLabel: 'Vertical 9:16 Framing Mode',
        cropCenter: 'Center Crop (1080x1920)',
        cropCustomOffset: 'Custom Horizontal Offset',
        cropBlurBg: 'Blurred Background Fill',
        cropOffsetLabel: 'Horizontal Crop Offset (-1 Left to +1 Right)',
        burnSubtitlesLabel: 'Burn Transcript Subtitles (SRT) into Rendered Short',
        startSecLabel: 'Start (sec)',
        endSecLabel: 'End (sec)',
        saveCandidateBtn: 'Save Edits',
        approveCandidateBtn: 'Approve Candidate',
        renderVerticalBtn: 'Render 9:16 Vertical Short',
        rendering: 'Rendering...',
        previewRenderedTitle: 'Rendered 9:16 Vertical Output',
        downloadShortBtn: 'Download MP4',
        noAutoPublishNote: 'Rendered Shorts are stored privately in your workspace media library and never published to YouTube automatically.',
        reasonsTitle: 'Discovery Grounding Reasons',
        excerptTitle: 'Transcript Excerpt',
      },
    },
    phase6: {
      disabledBannerTitle: 'External YouTube publishing is disabled in this phase.',
      disabledBannerBody:
        'Packages, approvals, preflight checks, internal calendar schedules, and local exports remain strictly inside NDS Creator Studio. No YouTube upload or remote mutation occurs.',
      internalScheduleNotice: 'Internal schedule only — no external YouTube upload will occur.',
      statusLabels: {
        DRAFT: 'Draft',
        IN_REVIEW: 'In Review',
        CHANGES_REQUESTED: 'Changes Requested',
        APPROVED: 'Approved',
        SCHEDULED: 'Scheduled (Internal)',
        READY_TO_PUBLISH: 'Ready for Handoff',
        EXTERNAL_PUBLISHING_DISABLED: 'External Publishing Disabled',
        CANCELLED: 'Cancelled',
        ARCHIVED: 'Archived',
      },
      readinessLabels: {
        READY: 'Ready',
        BLOCKED: 'Blocked',
        NEEDS_REVIEW: 'Needs Review',
        WARNING: 'Ready with Warnings',
        UNAVAILABLE: 'Unavailable',
      },
      checkStatusLabels: {
        VALID: 'Valid',
        INVALID: 'Invalid',
        WARNING: 'Warning',
        UNAVAILABLE: 'Unavailable',
        NOT_APPLICABLE: 'Not Applicable',
      },
      decisionLabels: {
        SUBMITTED: 'Submitted for Review',
        APPROVED: 'Approved',
        CHANGES_REQUESTED: 'Changes Requested',
        WITHDRAWN: 'Review Withdrawn',
        CANCELLED: 'Approval Cancelled',
        INVALIDATED: 'Invalidated by Edit',
      },
      workspace: {
        heading: 'Publishing Workspace',
        subheading: 'Assemble versioned video and Shorts release packages, link Phase 2–5 sources, run preflight validation, and export safe local handoff files.',
        createPackageBtn: 'New Package',
        searchPlaceholder: 'Search packages by title or description...',
        allStatuses: 'All Statuses',
        allTypes: 'All Types',
        noPackagesTitle: 'No publishing packages yet',
        noPackagesBody: 'Create a publishing package to link your approved scripts, drafts, media assets, chapters, or Shorts candidates.',
        tabDetails: 'Package Details',
        tabPreflight: 'Preflight Readiness',
        tabHistory: 'Version History',
        tabApprovals: 'Approval Log',
        fieldTitle: 'Title',
        fieldDescription: 'Description',
        fieldTags: 'Tags (comma-separated)',
        fieldContentType: 'Content Type',
        fieldVisibility: 'Visibility Preference',
        fieldLanguage: 'Language',
        fieldTimezone: 'Timezone (IANA)',
        fieldChannel: 'Target Channel (Optional)',
        fieldVideoAsset: 'Video Media Asset (Optional)',
        fieldThumbnailAsset: 'Thumbnail Asset (Optional)',
        fieldDraft: 'Draft Library Item (Optional)',
        fieldScriptDraft: 'Approved Script (Optional)',
        fieldChapterDraft: 'Chapters Draft (Optional)',
        fieldShortsCandidate: 'Shorts Candidate (Optional)',
        fieldIncludeChapters: 'Include chapters in preflight and export',
        fieldNotes: 'Internal Notes',
        saveBtn: 'Save New Version',
        saving: 'Saving...',
        submitReviewBtn: 'Submit for Review',
        withdrawReviewBtn: 'Withdraw Review',
        deleteBtn: 'Delete Package',
        deleteConfirm: 'Permanently delete this publishing package and its version history?',
        runPreflightBtn: 'Run Preflight Checks',
        runningPreflight: 'Running Preflight...',
        exportJson: 'Export JSON',
        exportMarkdown: 'Export Markdown',
        exportText: 'Export Plain Text',
        exportModalTitle: 'Local Handoff Export',
        copyContent: 'Copy',
        downloadFile: 'Download File',
        staleApprovalBanner: 'Approval invalidated or stale because the package was edited. Re-submit and approve the current version.',
        stalePreflightBanner: 'Previous preflight result is stale after edits. Re-run preflight checks for the current version.',
        externalPublishingDisabledBtn: 'External Publishing Disabled (Phase 6)',
        openApprovals: 'Open Approval Center',
        openCalendar: 'Open Calendar',
        noSelection: 'Select a publishing package or create a new one.',
      },
      approvals: {
        heading: 'Approval Center',
        subheading: 'Review pending publishing packages, verify version-bound validation checks, and record explicit immutable approval decisions.',
        pendingTab: 'Pending Review Queue',
        historyTab: 'Immutable Approval History',
        noPendingTitle: 'No packages waiting for review',
        noPendingBody: 'Submit a publishing package from the Publishing Workspace to review and approve it here.',
        commentLabel: 'Reviewer Comment',
        commentPlaceholder: 'Add approval notes or required change feedback (required when requesting changes)...',
        approveBtn: 'Approve Current Version',
        requestChangesBtn: 'Request Changes',
        cancelApprovalBtn: 'Cancel Approval',
        staleWarning: 'This package version changed after a prior approval. Review carefully before approving again.',
        versionBoundNote: 'Approvals bind strictly to the package version and SHA-256 content digest. Any substantive edit invalidates them automatically.',
        colActor: 'Reviewer',
        colDecision: 'Decision',
        colVersion: 'Version',
        colComment: 'Comment',
        colDate: 'Decided At',
      },
      calendar: {
        heading: 'Internal Publishing Calendar',
        subheading: 'Plan approved videos and Shorts internally across Month, Week, and Agenda views with full UTC and IANA timezone preservation.',
        viewMonth: 'Month',
        viewWeek: 'Week',
        viewAgenda: 'Agenda',
        timezoneLabel: 'Display Timezone',
        unscheduledApprovedTitle: 'Approved — Ready to Schedule',
        draftsTitle: 'In Progress & Drafts',
        noSchedulesTitle: 'No internal schedules in this range',
        noSchedulesBody: 'Schedule an approved publishing package to track your internal release plan here.',
        scheduleBtn: 'Schedule Internally',
        rescheduleBtn: 'Reschedule',
        cancelScheduleBtn: 'Cancel Schedule',
        conflictWarning: 'Schedule conflict detected for overlapping slots on the same channel.',
        modalScheduleTitle: 'Schedule Package (Internal Only)',
        dateTimeLabel: 'Local Date & Time',
        durationLabel: 'Slot Duration (min)',
        notesLabel: 'Notes (Optional)',
        reasonLabel: 'Reason (Optional)',
        confirmSchedule: 'Save Internal Schedule',
        confirmReschedule: 'Save New Time',
      },
    },
    phase7: {
      pageTitle: 'AI Content Studio',
      pageSubtitle:
        'Unified end-to-end creation workspace orchestrating briefs, outlines, scripts, hooks, titles, thumbnails, SEO, Draft Library, and publishing handoff.',
      newProjectBtn: 'New Content Project',
      searchPlaceholder: 'Search projects by title or topic...',
      allStatuses: 'All statuses',
      includeArchived: 'Include archived',
      emptyProjectsTitle: 'No AI Content Studio projects yet',
      emptyProjectsBody:
        'Start from a content idea, topic, or existing workspace item to build a complete YouTube production package.',
      backToList: 'All Projects',
      externalPublishingDisabledBanner:
        'External YouTube publishing is disabled (EXTERNAL_PUBLISHING_DISABLED). Prepared packages remain internal for review, approval, and local export.',
      tabs: {
        brief: 'Brief & Analysis',
        outline: 'Outline',
        script: 'Script',
        hooks: 'Hooks',
        titles: 'Titles',
        thumbnails: 'Thumbnails',
        seo: 'SEO',
        assembly: 'Assembly & Handoff',
        sources: 'Sources',
        jobs: 'Jobs',
        usage: 'AI Usage',
      },
      actions: {
        createProject: 'Create Project',
        saveBrief: 'Save Brief',
        validateBrief: 'Validate Brief',
        analyzeBrief: 'Analyze Brief',
        generateOutline: 'Generate Outline',
        saveOutline: 'Save Outline',
        runFullPipeline: 'Run Full Pipeline',
        regenerateSection: 'Regenerate Variant',
        saveSectionEdit: 'Save Edit',
        selectVariant: 'Use This Variant',
        retryJob: 'Retry Failed Steps',
        cancelJob: 'Cancel Job',
        saveToDraftLibrary: 'Save to Draft Library',
        preparePublishing: 'Prepare Publishing Package',
        openPublishingPackage: 'Open in Publishing Workflow',
        openDraft: 'Open in Draft Library',
        archiveProject: 'Archive',
        deleteProject: 'Delete',
        addOutlineItem: 'Add Outline Section',
        removeItem: 'Remove',
        moveUp: 'Move Up',
        moveDown: 'Move Down',
        cancel: 'Cancel',
      },
      labels: {
        projectTitle: 'Project Title',
        contentIdea: 'Content Idea',
        workingTitle: 'Working Title',
        mainTopic: 'Main Topic',
        intendedAudience: 'Intended Audience',
        audienceLevel: 'Audience Level',
        primaryObjective: 'Primary Objective',
        keyMessage: 'Key Message',
        desiredOutcome: 'Desired Viewer Outcome',
        contentFormat: 'Content Format',
        estimatedDuration: 'Estimated Duration',
        tone: 'Tone',
        language: 'Language',
        primaryKeywords: 'Primary Keywords',
        secondaryKeywords: 'Secondary Keywords',
        supportingPoints: 'Supporting Points',
        excludedTopics: 'Excluded Topics',
        referenceMaterial: 'Reference Material',
        userInstructions: 'Additional Instructions',
        version: 'Version',
        origin: 'Origin',
        variants: 'Variants',
        activeVariant: 'Active',
        noSectionYet: 'No content has been generated for this section yet. Run generation or the full pipeline to create a variant.',
        noSourcesTitle: 'No linked workspace sources',
        noSourcesBody: 'This project was started standalone. Optional links to drafts, videos, transcripts, chapters, or Shorts candidates appear here when attached.',
        noJobsTitle: 'No generation jobs recorded yet',
        noJobsBody: 'Run Brief Analysis, Outline Generation, or the Full Pipeline to track step progress, retries, and safe failure details.',
        noUsageData: 'No provider token usage recorded for this project yet.',
        totalRuns: 'AI Runs',
        totalTokens: 'Reported Tokens',
        estimatedCost: 'Estimated Cost (USD)',
        commaSeparatedHint: 'Comma-separated',
        lineSeparatedHint: 'One per line',
        userEditedProtectedNote:
          'User-edited content is protected. Regenerating creates a new candidate variant without overwriting your active text.',
        draftSavedSuccess: 'Saved to Draft Library.',
        publishingPreparedSuccess: 'Publishing package created in Phase 6 workflow.',
        readinessChecks: 'Assembly Readiness Checks',
        blockingIssue: 'Blocking',
        warningIssue: 'Advisory',
        readyForHandoff: 'Ready for Draft Library & Publishing handoff',
        notReadyYet: 'Complete blocking items before final handoff',
      },
      status: {
        IDEA: 'Idea',
        BRIEF_READY: 'Brief Ready',
        GENERATING: 'Generating',
        DRAFT_READY: 'Draft Ready',
        REFINING: 'Refining',
        CONTENT_REVIEW: 'Content Review',
        SAVED: 'Saved',
        READY_FOR_PUBLISHING: 'Ready for Publishing',
        ARCHIVED: 'Archived',
      },
      origin: {
        AI_GENERATED: 'AI Generated',
        USER_EDITED: 'User Edited',
        USER_SELECTED: 'User Selected',
        IMPORTED: 'Imported',
      },
      jobStatus: {
        QUEUED: 'Queued',
        PROCESSING: 'Processing',
        COMPLETED: 'Completed',
        PARTIAL: 'Partial',
        FAILED: 'Failed',
        CANCELLED: 'Cancelled',
      },
      modalCreateTitle: 'Start New Content Project',
      confirmDeleteProject: 'Delete this AI Content Studio project and all its variants and job history?',
    },
    toolkit: {
      heading: 'Toolkit Bridge',
      subheading: 'Execute the unmodified youtube-agent-skill Python tools locally and inspect all 11 SKILL.md prompts.',
      tabTools: 'Python Tools',
      tabSkills: 'SKILL.md Prompts',
      notInstalledTitle: 'Toolkit Not Installed on This Server',
      notInstalledBody: 'The vendored youtube-agent-skill directory (/opt/yt-skill) was not found in this runtime environment. Build and run the production Docker image to enable live tool execution and skill prompt loading.',
      loadingTools: 'Loading toolkit registry...',
      loadingSkills: 'Loading skill prompts...',
      selectFile: 'Choose file',
      fileSelected: 'Selected file',
      clearFile: 'Clear',
      fileTooLarge: 'Selected file exceeds the 2 MB limit.',
      fileReadError: 'Could not read the selected file.',
      textInputLabel: 'Input text',
      textInputPlaceholder: 'Paste your content here (one item per line)...',
      flagsLabel: 'Options & Flags',
      runBtn: 'Run Tool',
      runningBtn: 'Running...',
      outputTitle: 'Execution Output',
      parsedJsonLabel: 'Parsed JSON Result',
      rawStdoutLabel: 'Raw stdout',
      stderrLabel: 'stderr',
      exitCodeLabel: 'Exit code',
      timedOutBanner: 'Execution exceeded the 60-second timeout and was terminated.',
      noOutputYet: 'Run the tool to inspect JSON output, stdout, or diagnostics here.',
      runFailed: 'Run failed',
      runSucceeded: 'Completed',
      exampleLabel: 'Example',
      acceptedFormatsLabel: 'Accepted formats',
      skillsListTitle: 'Skills Library',
      skillsCountLabel: 'skills',
      skillDetailPlaceholder: 'Select a skill from the list to inspect its full SKILL.md prompt.',
      copyPrompt: 'Copy Prompt',
      copiedPrompt: 'Copied',
      hasToolBadge: 'Has Python Tool',
      promptOnlyBadge: 'Prompt Only',
      promptDisplayNote: 'Displayed verbatim from the vendored SKILL.md file for copying into your preferred workflow.',
      skillsLoadError: 'Unable to load skills from the toolkit directory.',
      skillDetailError: 'Unable to load the selected SKILL.md prompt.',
      runnableBadge: 'Runnable with AI',
      runWithAiTitle: 'Run Skill with AI',
      runWithAiInputLabel: 'Your input',
      runWithAiPlaceholder: 'Describe your channel, paste comments, draft topic, or video details...',
      runWithAiBtn: 'Run with AI',
      runningWithAiBtn: 'Running...',
      runWithAiResultTitle: 'AI Reply',
      runWithAiProviderLabel: 'Provider',
      runWithAiModelLabel: 'Model',
      runWithAiLatencyLabel: 'Latency',
      runWithAiNoProviderTitle: 'No AI provider configured',
      runWithAiNoProviderBody: 'Configure and enable at least one AI provider in AI Provider Settings to run prompt-only skills.',
      openAiSettingsLink: 'Open AI Provider Settings',
      runWithAiToolBackedNote: 'This skill is backed by a local Python script. Run it directly from its tool card above.',
      goToToolCardBtn: 'Go to Tool Card',
      runWithAiFailed: 'Failed to run skill with AI.',
      charsLabel: 'chars',
      toolLabels: {
        'yt-chapters': {
          label: 'Chapters Generator',
          description: 'Generates YouTube chapter timestamps from an SRT, VTT, or Whisper JSON transcript.',
          inputLabel: 'Transcript file (.srt, .vtt, .json)',
          inputHint: 'Upload a caption or Whisper JSON transcript file.',
        },
        'yt-edit': {
          label: 'Dead Air Detector',
          description: 'Finds pauses and dead-air segments in a transcript above the configured floor threshold.',
          inputLabel: 'Transcript file (.srt, .vtt, .json)',
          inputHint: 'Upload a caption or JSON transcript file.',
        },
        'yt-package': {
          label: 'Title & Thumbnail Checker',
          description: 'Checks a single title + thumbnail pairing or a newline-separated list of candidate titles.',
          inputLabel: 'Candidate titles (one per line, optional when Title is provided)',
          inputHint: 'Paste multiple titles one per line, or leave empty and enter Title + Thumbnail text below.',
        },
        'yt-retention': {
          label: 'Retention Curve Analyzer',
          description: 'Analyzes a YouTube Studio audience retention CSV export and surfaces drop-off points.',
          inputLabel: 'Retention CSV file (.csv)',
          inputHint: 'Upload a YouTube Studio retention CSV export.',
        },
        'yt-script': {
          label: 'Hook Scorer',
          description: 'Scores opening hooks for strength and retention potential from a list or a single line.',
          inputLabel: 'Hooks list (one per line, optional when Single hook is provided)',
          inputHint: 'Paste one or more hooks per line, or use the Single hook field below.',
        },
        'yt-viral': {
          label: 'Viral Outliers (Swipe)',
          description: 'Filters collected channel video JSON data for outlier performance above a multiplier.',
          inputLabel: 'Collected videos JSON (.json)',
          inputHint: 'Upload a collected.json file.',
        },
      },
      flagLabels: {
        target: 'Target chapters (--target)',
        floor: 'Silence floor in seconds (--floor)',
        title: 'Title (--title)',
        thumb: 'Thumbnail text (--thumb)',
        duration: 'Video duration in seconds (--duration)',
        hook: 'Single hook (--hook)',
        min: 'Minimum outlier ratio (--min)',
        json: 'JSON output (--json)',
      },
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
        title: 'استوديو السيو (SEO)',
        shortDesc: 'إنشاء عناوين وأوصاف وكلمات مفتاحية ووسوم متوافقة مع حد 500 حرف بالذكاء الاصطناعي للعربية والإنجليزية.',
      },
      'ai-history': {
        title: 'سجل التوليد والاستهلاك',
        shortDesc: 'متابعة عمليات التوليد بالذكاء الاصطناعي وزمن الاستجابة واستهلاك الرموز والمسودات المرتبطة.',
      },
      'draft-library': {
        title: 'مكتبة المسودات',
        shortDesc: 'إدارة مسودات النصوص والخطافات وتحليلات العناوين والصور المصغرة وحزم السيو بسجل إصدارات محفوظ.',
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
      toolkit: {
        title: 'جسر الأدوات (Toolkit)',
        shortDesc: 'تشغيل أدوات Python الأصلية من حزمة youtube-agent-skill واستعراض ملفات SKILL.md الأحد عشر.',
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
      subheading: 'المرحلة الثالثة (محرك إنتاج المحتوى بالذكاء الاصطناعي) نشطة جنباً إلى جنب مع PostgreSQL وRedis وأساس يوتيوب.',
      kpiPhase: 'مرحلة التنفيذ الحالية',
      kpiPhaseDetail: 'المنصة الأساسية + أساس يوتيوب + محرك المحتوى بالذكاء الاصطناعي',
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
      noChannelsForVideos: 'اربط قناة يوتيوب أولاً لمزامنة الفيديوهات واستعراضها هنا.',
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
      quotaUsedToday: 'المستهلك اليوم',
      quotaRemaining: 'المتبقي قبل سقف الإيقاف',
      quotaConsumedPctLabel: 'مستهلك اليوم',
      quotaCapOfPoolLabel: 'من الرصيد اليومي',
      quotaUnitsLeftBeforeStop: 'وحدة متبقية قبل الإيقاف الوقائي',
      quotaHardStopAlert: 'تم بلوغ سقف الإيقاف الوقائي للحصة اليومية. سيتم تأجيل مهام Data API غير الضرورية حتى موعد التصفير القادم.',
      quotaByOperation: 'تفصيل الاستهلاك حسب العملية',
      quotaRecentFailures: 'أحدث الطلبات المحظورة أو الفاشلة',
      noQuotaUsageToday: 'لم تُستهلك أي وحدات من حصة YouTube Data API اليوم.',
      readOnlyBadge: 'المرحلة 2 — قراءة فقط',
      openYouTubeHub: 'فتح مركز يوتيوب',
      syncTypes: {
        CHANNEL_SYNC: 'مزامنة القناة',
        VIDEO_SYNC: 'مزامنة الفيديوهات',
        ANALYTICS_SYNC: 'مزامنة التحليلات',
        COMMENTS_SYNC: 'مزامنة التعليقات',
        TOKEN_REFRESH: 'تحديث الرمز',
      },
      syncModes: {
        INITIAL: 'مزامنة أولية كاملة',
        INCREMENTAL: 'مزامنة تزايدية',
        MANUAL: 'مزامنة يدوية',
      },
      syncStatuses: {
        QUEUED: 'في الانتظار',
        PROCESSING: 'قيد التنفيذ',
        COMPLETED: 'مكتملة',
        FAILED: 'فشلت',
        DEFERRED_QUOTA: 'مؤجلة (الحصة)',
        CANCELLED: 'ملغاة',
      },
      availabilityStatuses: {
        AVAILABLE: 'متاح',
        UNAVAILABLE: 'غير متاح',
        DELETED: 'محذوف',
      },
      connectionStatuses: {
        CONNECTED: 'متصلة',
        DISCONNECTED: 'مفصولة',
        REVOKED: 'ملغاة الصلاحية',
        TOKEN_EXPIRED: 'منتهية الصلاحية',
        ERROR: 'خطأ',
      },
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
    aiContent: {
      providerNotConfiguredTitle: 'يلزم تفعيل وإعداد مزود ذكاء اصطناعي',
      providerNotConfiguredBody: 'لا يوجد مزود ذكاء اصطناعي مُفعّل ومضبوط حالياً على الخادم. فعّل Gemini أو OpenAI من إعدادات مزودي الذكاء الاصطناعي واضبط مفتاح API في بيئة الخادم.',
      openAiSettings: 'فتح إعدادات مزودي الذكاء الاصطناعي',
      optionalContextLabel: 'سياق قناة يوتيوب (اختياري)',
      noChannelContext: 'بدون قناة (وضع الإنتاج العام)',
      outputLanguage: 'لغة الإخراج',
      arabicLabel: 'العربية',
      englishLabel: 'English',
      copy: 'نسخ',
      copied: 'تم النسخ',
      exportTxt: 'تصدير TXT',
      exportMd: 'تصدير Markdown',
      saveDraft: 'حفظ كمسودة',
      saveNewVersion: 'حفظ كإصدار جديد',
      savedDraftNotice: 'تم الحفظ في مكتبة المسودات.',
      savedVersionNotice: 'تم حفظ إصدار جديد غير قابل للتعديل.',
      aiEstimateBadge: 'تقدير بالذكاء الاصطناعي فقط (وليس CTR أو احتفاظاً فعلياً)',
      aiRecommendationBadge: 'توصية بالذكاء الاصطناعي (دون بيانات حجم بحث مباشرة أو Trends)',
      internalApprovalNote: 'اعتماد المسودة هو حالة مراجعة داخلية فقط ولا يؤدي إلى النشر على يوتيوب.',
      scriptWriter: {
        heading: 'كاتب النصوص بالذكاء الاصطناعي',
        subheading: 'إنشاء وتحرير سيناريوهات يوتيوب مهيكلة بالعربية والإنجليزية مع الافتتاحية والمحاور ونقاط الحديث والانتقالات وسجل الإصدارات.',
        topicLabel: 'موضوع الفيديو / الزاوية الأساسية',
        topicPlaceholder: 'مثال: كيف تبني بيئة Docker ذاتية الاستضافة لصناع المحتوى',
        audienceLabel: 'الجمهور المستهدف',
        audiencePlaceholder: 'مثال: صناع المحتوى التقني والمطورون المستقلون',
        formatLabel: 'قالب السيناريو',
        toneLabel: 'نبرة الإلقاء',
        durationLabel: 'المدة المتوقعة',
        keyPointsLabel: 'النقاط الأساسية (نقطة في كل سطر)',
        keyPointsPlaceholder: 'النقطة 1: لماذا الاستضافة الذاتية\nالنقطة 2: معمارية Docker Compose\nالنقطة 3: خطة النسخ الاحتياطي',
        ctaLabel: 'هدف الدعوة لاتخاذ إجراء (CTA)',
        ctaPlaceholder: 'مثال: الاشتراك في القناة وتحميل قائمة التحقق من الوصف',
        generateBtn: 'توليد السيناريو',
        generating: 'جارٍ توليد السيناريو...',
        regenerateBtn: 'إعادة توليد السيناريو بالكامل',
        improveSection: 'تحسين',
        expandSection: 'توسيع',
        shortenSection: 'اختصار',
        changeTone: 'تطبيق النبرة',
        switchLanguage: 'تغيير لغة الإخراج',
        workingTitle: 'العنوان المقترح',
        hookSection: 'الافتتاحية (أول 15–30 ثانية)',
        introSection: 'المقدمة والتمهيد',
        mainSections: 'المحاور الرئيسية للسيناريو',
        talkingPoints: 'نقاط الحديث الداعمة',
        transitions: 'جمل الانتقال',
        ctaSection: 'الدعوة لاتخاذ إجراء (CTA)',
        closingSection: 'الخاتمة',
        emptyState: 'أدخل موضوع الفيديو والجمهور المستهدف والقالب لإنشاء سيناريو يوتيوب مهيكل وقابل للتحرير.',
      },
      hookLab: {
        heading: 'مختبر الخطافات (Hook Lab)',
        subheading: 'قيّم افتتاحيات الفيديوهات عبر 8 معايير دقيقة، اكتشف نقاط الضعف، طوّر الصياغة، وقارن النسخ جنباً إلى جنب.',
        hookInputLabel: 'نص الافتتاحية (Hook)',
        hookInputPlaceholder: 'اكتب أو الصق أول 1–3 جمل افتتاحية هنا...',
        topicLabel: 'موضوع الفيديو',
        topicPlaceholder: 'مثال: لماذا تخسر أغلب مقدمات يوتيوب 40% من المشاهدين',
        audienceLabel: 'الجمهور المستهدف',
        styleLabel: 'أسلوب الخطاف',
        evaluateBtn: 'تقييم الافتتاحية',
        evaluating: 'جارٍ التقييم...',
        improveBtn: 'تحسين وتوليد بدائل',
        improving: 'جارٍ التحسين...',
        overallScore: 'التقييم الإجمالي التقديري',
        criteriaTitle: 'تحليل المعايير الثمانية',
        strengths: 'نقاط القوة',
        weaknesses: 'نقاط الضعف',
        explanation: 'التفسير التحريري',
        suggestions: 'مقترحات التحسين',
        alternatives: 'افتتاحيات بديلة',
        compareTitle: 'مقارنة قبل وبعد',
        originalLabel: 'الافتتاحية الأصلية',
        improvedLabel: 'الافتتاحية المحسّنة',
        useHook: 'اعتماد في المحرر',
        emptyState: 'أدخل افتتاحية مقترحة وشغّل التقييم أو التحسين لعرض بطاقة المعايير الثمانية والبدائل.',
        toolkitTopPick: 'الأعلى تقييماً',
        toolkitScoreLabel: 'تقييم الخطاف',
      },
      titleThumbLab: {
        heading: 'مختبر العناوين والصور المصغرة',
        subheading: 'قيّم عدة عناوين مرشحة عبر 8 معايير للوضوح ومخاطر العناوين المضللة، وحلّل الصور المصغرة المرفوعة عبر نماذج الرؤية.',
        tabTitles: 'محلل العناوين',
        tabThumbnail: 'نقد الصورة المصغرة',
        tabCompare: 'مقارنة العنوان والصورة',
        candidatesLabel: 'العناوين المرشحة (حتى 8 عناوين)',
        addCandidate: 'إضافة عنوان مرشح',
        analyzeTitlesBtn: 'تحليل العناوين',
        analyzing: 'جارٍ التحليل...',
        recommendedTitle: 'العنوان الموصى به',
        alternativeTitles: 'عناوين بديلة مقترحة',
        uploadLabel: 'رفع صورة مصغرة (PNG أو JPEG أو WEBP — بحد أقصى 5 ميجابايت)',
        uploadHint: 'يتم فحص نوع الملف على الخادم عبر البصمة الثنائية دون جلب أي روابط خارجية.',
        associatedTitleLabel: 'عنوان الفيديو المقترن (اختياري)',
        analyzeThumbBtn: 'تحليل الصورة المصغرة',
        visionUnsupportedTitle: 'يتطلب تحليل الصورة المصغرة نموذج رؤية بصرية',
        actionableSuggestions: 'تحسينات بصرية عملية',
        alignmentNotes: 'توافق العنوان والصورة المصغرة',
        compareEmpty: 'حلّل عنواناً واحداً على الأقل وارفع صورة مصغرة لتحليلها ثم قارن التناسق بينهما هنا.',
        saveTitleDraft: 'حفظ تحليل العناوين كمسودة',
        saveThumbDraft: 'حفظ تحليل الصورة كمسودة',
        thumbTextLabel: 'نص الصورة المصغرة (اختياري للفحص)',
        thumbTextPlaceholder: 'مثال: أسرع 3 مرات',
        lintTitlesBtn: 'فحص العناوين',
        linting: 'جارٍ الفحص...',
        lintResultsTitle: 'نتائج فحص العناوين',
        lintScoreLabel: 'درجة الفحص',
        lintCharsUnit: 'حرف',
        lintIssuesTitle: 'الملاحظات',
        lintGoodTitle: 'نقاط القوة',
        lintNoIssues: 'لا توجد ملاحظات.',
        lintUnavailableTitle: 'أداة فحص العناوين غير متاحة',
        lintUnavailableHint: 'حزمة youtube-agent-skill غير مثبّتة على هذا الخادم. يظل تحليل العناوين بالذكاء الاصطناعي يعمل بشكل طبيعي.',
      },
      seoStudio: {
        heading: 'استوديو السيو (SEO Studio)',
        subheading: 'أنشئ حزم سيو متكاملة تشمل العنوان والوصف والكلمات المفتاحية والهاشتاجات ووسوم يوتيوب ضمن حد 500 حرف.',
        workingTitleLabel: 'العنوان المبدئي (اختياري)',
        summaryLabel: 'ملخص السيناريو أو أبرز النقاط',
        summaryPlaceholder: 'لخّص بإيجاز ما سيتعلمه المشاهد في هذا الفيديو...',
        generateBtn: 'توليد حزمة السيو',
        improveDescBtn: 'تحسين الوصف',
        altTitlesBtn: 'توليد عناوين بديلة',
        generating: 'جارٍ توليد حزمة السيو...',
        recommendedTitle: 'العنوان الموصى به',
        altTitles: 'عناوين بديلة',
        description: 'وصف يوتيوب',
        primaryKeywords: 'الكلمات المفتاحية الأساسية',
        secondaryKeywords: 'الكلمات المفتاحية الثانوية',
        tagsLabel: 'الوسوم المقترحة (Tags)',
        tagBudgetLabel: 'ميزانية وسوم يوتيوب',
        hashtagsLabel: 'الهاشتاجات',
        structureLabel: 'هيكل الوصف المقترح',
        searchIntentsLabel: 'نيات البحث لدى الجمهور',
        emptyState: 'أدخل موضوع الفيديو وملخصاً اختيارياً لتوليد حزمة سيو قابلة للتحرير والحفظ.',
      },
      draftLibrary: {
        heading: 'مكتبة المسودات',
        subheading: 'مساحة موحدة لإدارة مسودات النصوص والخطافات وتحليلات العناوين والصور المصغرة وحزم السيو مع سجل إصدارات محفوظ.',
        searchPlaceholder: 'ابحث في المسودات بالعنوان...',
        allTypes: 'كل الأنواع',
        allStatuses: 'كل الحالات',
        allLanguages: 'كل اللغات',
        showArchived: 'عرض المؤرشفة',
        noDraftsTitle: 'لا توجد مسودات محتوى بعد',
        noDraftsBody: 'أنشئ سيناريو أو خطافاً أو تحليل عنوان أو صورة مصغرة أو حزمة سيو واحفظها لتظهر هنا.',
        openInEditor: 'عرض / تحرير',
        duplicate: 'نسخ المسودة',
        archive: 'أرشفة',
        deleteBtn: 'حذف',
        deleteConfirmTitle: 'حذف المسودة نهائياً؟',
        deleteConfirmBody: 'سيتم حذف هذه المسودة وجميع إصداراتها المحفوظة نهائياً من PostgreSQL ولا يمكن التراجع عن هذا الإجراء.',
        confirmDelete: 'حذف نهائي',
        versionsTitle: 'سجل الإصدارات المحفوظ',
        compareVersions: 'مقارنة إصدارين',
        saveChanges: 'حفظ البيانات والحالة',
        saveAsNewVersion: 'حفظ كإصدار جديد',
        changeSummaryPlaceholder: 'ملاحظة اختيارية عن التعديل في هذا الإصدار...',
        statusLabels: {
          DRAFT: 'مسودة',
          IN_REVIEW: 'قيد المراجعة',
          APPROVED: 'معتمدة (داخلياً)',
          ARCHIVED: 'مؤرشفة',
        },
        typeLabels: {
          SCRIPT: 'سيناريو',
          HOOK: 'خطاف',
          TITLE_ANALYSIS: 'تحليل عناوين',
          THUMBNAIL_ANALYSIS: 'تحليل صورة مصغرة',
          SEO_PACKAGE: 'حزمة سيو',
        },
      },
      aiHistory: {
        heading: 'سجل التوليد واستهلاك الذكاء الاصطناعي',
        subheading: 'استعرض عمليات التوليد المسجلة وبيانات التنفيذ الآمنة والانتقال إلى المسودات المرتبطة وملخص استهلاك الرموز.',
        tabRuns: 'سجل التوليد',
        tabUsage: 'ملخص الاستهلاك والرموز',
        allTypes: 'كل أنواع التوليد',
        allProviders: 'كل المزودين',
        allStatuses: 'كل الحالات',
        noRuns: 'لم تُسجّل أي عمليات توليد بالذكاء الاصطناعي بعد.',
        colTime: 'الوقت',
        colType: 'العملية',
        colProvider: 'المزود / النموذج',
        colLanguage: 'اللغة',
        colStatus: 'الحالة',
        colTokens: 'الرموز',
        colDuration: 'المدة',
        colDraft: 'المسودة المرتبطة',
        openDraft: 'فتح المسودة',
        runDetailTitle: 'تفاصيل التنفيذ',
        totalCalls: 'إجمالي الطلبات',
        successRate: 'الطلبات الناجحة',
        totalTokens: 'إجمالي الرموز',
        estCost: 'التكلفة التقديرية (USD)',
        usageByProvider: 'التوزيع حسب المزود',
        usageByTask: 'التوزيع حسب المهمة',
        statusLabels: {
          QUEUED: 'في الانتظار',
          PROCESSING: 'قيد التنفيذ',
          COMPLETED: 'مكتمل',
          FAILED: 'فشل',
        },
        generationTypeLabels: {
          script_generate: 'توليد سيناريو',
          script_regenerate: 'تعديل سيناريو',
          hook_evaluate: 'تقييم خطاف',
          hook_improve: 'تحسين خطاف',
          title_analyze: 'تحليل عناوين',
          thumbnail_analyze: 'نقد صورة مصغرة',
          seo_generate: 'توليد حزمة سيو',
        },
      },
    },
    phase4: {
      availabilityLabels: {
        AVAILABLE: 'متاح',
        NO_DATA: 'لا توجد بيانات',
        NOT_CONNECTED: 'غير متصل',
        NOT_AUTHORIZED: 'غير مصرح به',
        NOT_SUPPORTED: 'غير مدعوم',
        PENDING: 'قيد التنفيذ',
        FAILED: 'فشل',
      },
      freshnessLabels: {
        fresh: 'محدّث',
        stale: 'قديم (>24 ساعة)',
        never_synced: 'لم تتم المزامنة',
      },
      analytics: {
        tabOverview: 'نظرة عامة',
        tabVideos: 'تحليلات الفيديوهات',
        tabVideoDetail: 'تفاصيل الفيديو',
        range365d: '365 يوماً',
        previousPeriod: 'مقارنة بالفترة السابقة',
        noBaseline: 'لا يوجد أساس مقارنة',
        lastSynced: 'آخر مزامنة',
        daysWithData: 'أيام بها بيانات',
        searchVideosPlaceholder: 'ابحث في الفيديوهات المتزامنة بالعنوان أو المعرف...',
        sortViews: 'المشاهدات',
        sortWatchTime: 'وقت المشاهدة',
        sortAvgPct: 'متوسط نسبة المشاهدة',
        sortAvgDur: 'متوسط مدة المشاهدة',
        sortSubscribers: 'صافي المشتركين',
        sortPublished: 'الأحدث نشراً',
        inspectVideo: 'عرض التفاصيل',
        viewRetention: 'عرض احتفاظ الجمهور',
        backToVideos: 'العودة إلى تحليلات الفيديوهات',
        lifetimeViews: 'إجمالي المشاهدات (Data API)',
        lifetimeLikes: 'إجمالي الإعجابات',
        lifetimeComments: 'إجمالي التعليقات',
        rangeSummaryTitle: 'أداء الفترة الزمنية المحددة',
        dailyTrendsTitle: 'الاتجاه اليومي للفيديو',
      },
      retention: {
        heading: 'تحليل احتفاظ الجمهور',
        subheading: 'منحنيات احتفاظ الفيديوهات المملوكة حصرياً عبر YouTube Analytics API v2 الرسمي (audienceWatchRatio و relativeRetentionPerformance).',
        ownerOnlyNotice: 'بيانات احتفاظ الجمهور متاحة حصرياً لقنواتك المتصلة فقط. لا تتوفر بيانات احتفاظ المنافسين عبر واجهات يوتيوب الرسمية أبداً.',
        selectChannel: 'القناة',
        selectVideo: 'الفيديو',
        noVideosAvailable: 'لا توجد فيديوهات متزامنة لهذه القناة.',
        syncRetentionBtn: 'مزامنة منحنى الاحتفاظ',
        syncing: 'جارٍ مزامنة الاحتفاظ...',
        curveTitle: 'نسبة مشاهدة الجمهور على امتداد زمن الفيديو',
        audienceWatchLabel: 'نسبة بقاء الجمهور (%)',
        relativePerfLabel: 'الأداء النسبي (0–100%)',
        elapsedAxisLabel: 'التقدم الزمني للفيديو (%)',
        introRetention: 'الاحتفاظ في المقدمة (~10%)',
        medianWatch: 'متوسط نسبة المشاهدة',
        endRetention: 'الاحتفاظ عند النهاية',
        steepestDrop: 'أكبر هبوط مُلاحظ',
        pointsCount: 'نقاط المنحنى',
        generateInsightsBtn: 'توليد رؤى الاحتفاظ بالذكاء الاصطناعي',
        generatingInsights: 'جارٍ تحليل المنحنى...',
        insightsUnavailableHint: 'تتطلب رؤى الذكاء الاصطناعي توفر منحنى احتفاظ حقيقي لهذا الفيديو.',
        observedDataTitle: 'البيانات الفعلية من YouTube Analytics',
        aiInterpretationTitle: 'التشخيص الاستشاري بالذكاء الاصطناعي',
        suggestedActionsTitle: 'إجراءات تحريرية مقترحة',
        dropOffHypotheses: 'فرضيات أسباب الهبوط',
        strengthsObserved: 'نقاط القوة المُلاحظة',
        emptyCurveTitle: 'منحنى الاحتفاظ غير متاح لهذا الفيديو',
        csvPanelTitle: 'تحليل ملف CSV من استوديو يوتيوب',
        csvPanelHint: 'ارفع ملف تصدير الاحتفاظ المكوّن من عمودين من استوديو يوتيوب (8 نقاط على الأقل، حد أقصى 1 ميجابايت).',
        csvFileLabel: 'اختيار ملف CSV (.csv)',
        csvDurationLabel: 'مدة الفيديو (ثانية)',
        csvAnalyzeBtn: 'تحليل الملف',
        csvAnalyzing: 'جارٍ التحليل...',
        csvHookLeakLabel: 'تسرّب الخطاف (أول 30 ثانية)',
        csvHookLeakHint: 'نسبة الجمهور المفقودة في أول 30 ثانية.',
        csvSlideLabel: 'معدل الانحدار الأوسط',
        csvSlideHint: 'التراجع التدريجي خلال منتصف الفيديو.',
        csvCliffsTitle: 'أحدّ الهبوطات (Cliffs)',
        csvNoCliffs: 'لم يتم رصد هبوطات حادة.',
        csvPointsLabel: 'نقاط الملف',
        csvToolkitUnavailableTitle: 'أداة تحليل الاحتفاظ غير متاحة',
        csvToolkitUnavailableHint: 'حزمة youtube-agent-skill غير مثبّتة على هذا الخادم. تظل منحنيات YouTube Analytics الرسمية متاحة.',
      },
      commentsIntel: {
        heading: 'ذكاء التعليقات (Comments Intelligence)',
        subheading: 'تحليل انطباعات الجمهور والمحاور المتكررة وأسئلة المشاهدين ومؤشرات السبام الاستشارية بوضع القراءة فقط بالكامل.',
        readOnlyBannerTitle: 'وضع القراءة فقط بالكامل',
        readOnlyBannerBody: 'وحدة ذكاء التعليقات تعمل للقراءة فقط. إرسال الردود أو الحذف أو الإخفاء أو إدارة التعليقات على يوتيوب معطّل معمارياً.',
        tabOverview: 'الملخص والانطباعات',
        tabTopics: 'المحاور المتكررة',
        tabQuestions: 'الأسئلة وفرص المحتوى',
        tabExplorer: 'مستكشف التعليقات الخام',
        analyzeBtn: 'تحليل التعليقات الجديدة',
        reanalyzeBtn: 'إعادة تحليل الكل',
        analyzing: 'جارٍ بدء التحليل...',
        syncCommentsBtn: 'مزامنة التعليقات',
        totalSynced: 'التعليقات المتزامنة',
        analyzedCount: 'التعليقات المحلّلة',
        questionsCount: 'أسئلة الجمهور',
        topicClustersCount: 'المحاور المستخرجة',
        sentimentTitle: 'توزيع الانطباعات (Sentiment)',
        spamRiskTitle: 'مؤشر مخاطر السبام (استشاري)',
        spamAdvisoryNote: 'مؤشرات السبام استشارية فقط ولا يتم إخفاء أو حذف أو إدارة أي تعليق تلقائياً.',
        languageDistTitle: 'اللغات المكتشفة',
        allSentiments: 'كل الانطباعات',
        allSpamRisks: 'كل مستويات السبام',
        sentimentLabels: {
          POSITIVE: 'إيجابي',
          NEUTRAL: 'محايد',
          NEGATIVE: 'سلبي',
          MIXED: 'مختلط',
          UNKNOWN: 'غير محدد',
        },
        spamLabels: {
          LOW: 'منخفض',
          MEDIUM: 'متوسط',
          HIGH: 'مرتفع (استشاري)',
          UNKNOWN: 'غير محدد',
        },
        inspectSource: 'عرض المصدر',
        sourceModalTitle: 'التعليق الأصلي وتصنيف الذكاء الاصطناعي',
        contentOpportunity: 'فرصة محتوى مقترحة',
        firstLastObserved: 'نطاق الرصد',
        sampleComments: 'عينات قابلة للتتبع من التعليقات',
        noAnalyzedYetTitle: 'لم يتم تحليل أي تعليقات بعد',
        noAnalyzedYetBody: 'زامن التعليقات من قناة متصلة ثم اضغط «تحليل التعليقات الجديدة» لتشغيل التصنيف بوضع القراءة فقط.',
        noTopicsYet: 'لم تُستخرج أي محاور متكررة بعد.',
        noQuestionsYet: 'لم تُرصد أي أسئلة جمهور أو فرص محتوى بعد.',
        jobStatusBanner: 'حالة مهمة التحليل',
      },
      competitors: {
        heading: 'ذكاء المنافسين (Competitor Intelligence)',
        subheading: 'تتبّع قنوات المنافسين العامة عبر واجهة YouTube Data API v3 الرسمية المحمية بحصة الاستهلاك وقارن المقاييس العامة فقط.',
        publicOnlyBannerTitle: 'بيانات يوتيوب العامة فقط',
        publicOnlyBannerBody: 'يتم جمع البيانات العامة الرسمية من YouTube Data API v3 فقط. التحليلات الخاصة والأرباح ونسبة النقر CTR واحتفاظ الجمهور غير متاحة للمنافسين أبداً.',
        tabWatchlist: 'قائمة المتابعة',
        tabComparison: 'المقارنة العامة',
        addCompetitorBtn: 'إضافة منافس',
        identifierLabel: 'معرّف القناة (UC...) أو @handle أو رابط قناة يوتيوب',
        identifierPlaceholder: 'مثال: UCxxxxxxxxxxxxxxxxxxxxxx أو @channelhandle',
        identifierHint: 'يُقبل فقط معرّف قناة رسمي (UC...) أو @handle أو رابط youtube.com رسمي للقناة.',
        notesLabel: 'ملاحظات داخلية (اختياري)',
        tagsLabel: 'وسوم (مفصولة بفاصلة)',
        tagsPlaceholder: 'مثال: تقنية، عربي، شروحات',
        addSubmitBtn: 'إضافة ومزامنة البيانات العامة',
        adding: 'جارٍ التحقق من القناة...',
        syncNow: 'مزامنة البيانات العامة',
        syncing: 'جارٍ المزامنة...',
        pauseBtn: 'إيقاف مؤقت',
        resumeBtn: 'استئناف',
        deleteBtn: 'حذف',
        deleteConfirmTitle: 'إزالة قناة المنافس؟',
        deleteConfirmBody: 'سيؤدي ذلك إلى حذف سجل المنافس واللقطات التاريخية والفيديوهات العامة المخزّنة له نهائياً من مساحة العمل.',
        confirmDelete: 'حذف المنافس',
        inspectDetail: 'استعراض',
        backToWatchlist: 'العودة لقائمة المتابعة',
        noCompetitorsTitle: 'لا توجد قنوات منافسين قيد المتابعة بعد',
        noCompetitorsBody: 'أضف قناة يوتيوب عامة عبر معرّف القناة (UC...) أو @handle لتتبع وتيرة النشر وأداء الفيديوهات العامة واللقطات التاريخية.',
        hiddenSubscribers: 'مخفي من القناة',
        unavailableMetric: 'غير متاح',
        recentVideosTitle: 'أحدث الفيديوهات العامة',
        noTrackedVideos: 'لا توجد فيديوهات عامة متزامنة بعد. شغّل المزامنة لجلب أحدث الرفوعات.',
        snapshotHistoryTitle: 'اللقطات التاريخية العامة',
        noSnapshotsYet: 'زامن القناة عبر عدة أيام لبناء منحنى النمو التاريخي.',
        syncRunsTitle: 'سجل عمليات المزامنة',
        generateInsightsBtn: 'توليد رؤى الأنماط العامة بالذكاء الاصطناعي',
        generatingInsights: 'جارٍ تحليل الأنماط العامة...',
        insightsTitle: 'رؤى الأنماط العامة بالذكاء الاصطناعي (استشاري)',
        titlePatterns: 'أنماط العناوين المُلاحظة',
        recurringTopics: 'المواضيع العامة المتكررة',
        cadenceAssessment: 'تقييم وتيرة النشر',
        strategicTakeaways: 'توصيات استراتيجية',
        compareOwnChannel: 'قناتك (البيانات العامة)',
        compareOwnBadge: 'قناتك',
        compareCompBadge: 'منافس',
        colChannel: 'القناة',
        colSubscribers: 'المشتركون',
        colTotalViews: 'إجمالي المشاهدات',
        colVideos: 'الفيديوهات',
        colUploads30d: 'رفوعات (30 يوم)',
        colAvgViews: 'متوسط المشاهدات الحديثة',
        colAvgLikes: 'متوسط الإعجابات',
        colAvgComments: 'متوسط التعليقات',
        statusLabels: {
          ACTIVE: 'نشط',
          PAUSED: 'متوقف مؤقتاً',
          SYNC_ERROR: 'خطأ مزامنة',
          NOT_FOUND: 'غير موجود',
        },
        tabSwipe: 'الفيديوهات الاستثنائية (Swipe)',
        swipePanelTitle: 'ترتيب الفيديوهات الاستثنائية (yt-viral)',
        swipePanelHint:
          'الصق أو استورد مصفوفة JSON لقائمة الفيديوهات المجمّعة (بحد أقصى 500 فيديو و1 ميجابايت). يتم استبعاد القنوات التي تضم أقل من 4 فيديوهات لتجنّب النتائج المضلِّلة.',
        swipeImportBtn: 'استيراد ملف JSON',
        swipeJsonLabel: 'بيانات الفيديوهات بصيغة JSON',
        swipeJsonPlaceholder:
          '[{"channel": "Channel A", "title": "How I Built It", "views": 412000, "url": "https://youtube.com/watch?v=...", "duration": 613}]',
        swipeMinLabel: 'أدنى مضاعف',
        swipeAnalyzeBtn: 'ترتيب النتائج الاستثنائية',
        swipeAnalyzing: 'جارٍ الترتيب...',
        swipeInvalidJson: 'يجب أن يكون الإدخال مصفوفة JSON صالحة من عناصر الفيديو.',
        swipeOutliersTitle: 'الفيديوهات الاستثنائية المرتّبة',
        swipeNoOutliers: 'لم يتجاوز أي فيديو المضاعف المحدد مقارنة بوسيط قناته.',
        swipeColTitle: 'عنوان الفيديو',
        swipeColChannel: 'القناة',
        swipeColMultiple: 'المضاعف',
        swipeColViewsVsMedian: 'المشاهدات / الوسيط',
        swipeColFormula: 'الصيغة',
        swipeColLink: 'الرابط',
        swipeSkippedTitle: 'قنوات مستبعدة لقلّة البيانات (أقل من 4 فيديوهات)',
        swipeSkippedHint: 'تم استبعادها من الترتيب لتفادي تشوّه وسيط القناة:',
        swipeVideosUnit: 'فيديوهات',
        swipeOpenVideo: 'فتح',
        swipeToolkitUnavailableTitle: 'الأداة غير متوفرة على هذا الخادم',
        swipeToolkitUnavailableHint:
          'سكربت yt-viral (swipe.py) غير مثبّت حالياً على هذا الخادم. تظل قائمة المتابعة والمقارنة العامة متاحة بالكامل.',
        swipeSummaryVideos: 'الفيديوهات المحلَّلة',
        swipeSummaryOutliers: 'الفيديوهات الاستثنائية',
      },
    },
    phase5: {
      media: {
        heading: 'معالجة الفيديو ومكتبة الوسائط',
        subheading: 'ارفع ملفات الفيديو والصوت المحلية، افحص بيانات FFprobe الحقيقية، وشغّل مهام التحويل واستخراج الصوت واللقطات المصغرة عبر عامل FFmpeg المعزول.',
        tabLibrary: 'مكتبة الوسائط',
        tabJobs: 'مراقبة مهام المعالجة',
        uploadTitle: 'رفع ملف وسائط محلي',
        uploadDropHint: 'اختر ملف فيديو أو صوت (MP4, MOV, WebM, MKV, MP3, WAV) للرفع المباشر إلى مساحة التخزين المستمرة.',
        uploadFormatsHint: 'يتم التحقق من التوقيع الثنائي و FFprobe على الخادم. لا يُمس الملف الأصلي أبداً.',
        assetTitleLabel: 'عنوان الملف (اختياري)',
        assetTitlePlaceholder: 'مثال: الحلقة 14 النسخة الأصلية',
        linkVideoLabel: 'ربط بفيديو يوتيوب متزامن (اختياري)',
        noLinkedVideo: 'ملف وسائط محلي مستقل',
        uploadBtn: 'رفع ملف الوسائط',
        uploading: 'جارٍ الرفع...',
        searchPlaceholder: 'ابحث في ملفات الوسائط بالعنوان أو اسم الملف...',
        noAssetsTitle: 'لا توجد ملفات وسائط مرفوعة بعد',
        noAssetsBody: 'ارفع فيديو أو ملف صوت محلي أعلاه لفحص البيانات الفنية، توليد نسخ الويب، استخراج الصوت، أو تصدير مقاطع Shorts عمودية.',
        previewTitle: 'معاينة الوسائط المحمية',
        metadataTitle: 'بيانات FFprobe الفنية',
        profilesTitle: 'ملفات المعالجة الجاهزة',
        derivativesTitle: 'المخرجات المشتقة',
        jobsTitle: 'مهام المعالجة',
        runProfileBtn: 'تشغيل المعالجة',
        runningJob: 'جارٍ الجدولة...',
        retryJob: 'إعادة المحاولة',
        cancelJob: 'إلغاء',
        deleteAsset: 'حذف الأصل',
        deleteConfirm: 'هل تريد حذف ملف الوسائط هذا نهائياً من التخزين؟',
        downloadFile: 'تحميل',
        noDerivatives: 'لم يتم توليد مخرجات مشتقة لهذا الملف بعد.',
        noJobs: 'لا توجد مهام معالجة مسجلة بعد.',
        runtimeAvailable: 'FFmpeg و FFprobe جاهزان',
        runtimeUnavailable: 'يتطلب تشغيل حاوية عامل الوسائط (worker-media)',
        sourcePreservedNote: 'تُحفظ الملفات الأصلية دون تعديل؛ كل عملية معالجة تنتج ملفاً مشتقاً مرتبطاً بالأصل.',
        duration: 'المدة',
        resolution: 'الدقة',
        codecs: 'الترميز',
        fileSize: 'الحجم',
        compatibility: 'التوافق',
        openChapters: 'الفصول',
        openShorts: 'Shorts',
        deadAirTitle: 'الصمت الميت / قائمة القص (yt-edit)',
        deadAirHint:
          'تحليل نصّي خالص عبر deadair.py: يرصد وقفات الصمت التي تتجاوز الحد الأدنى دون المساس بملف الوسائط.',
        deadAirFloorLabel: 'الحد الأدنى (ثانية)',
        deadAirRunBtn: 'تحليل قائمة القص',
        deadAirRunning: 'جارٍ التحليل...',
        deadAirSummaryRemoved: 'إجمالي المحذوف',
        deadAirSummaryShorter: 'أقصر بنسبة',
        deadAirSummaryCuts: 'عدد القصّات',
        deadAirColStart: 'البداية',
        deadAirColEnd: 'النهاية',
        deadAirColDuration: 'المدة',
        deadAirNoCuts: 'لا توجد فترات صمت تتجاوز الحد الأدنى المحدد.',
        deadAirNoTranscript:
          'لا يوجد تفريغ نصي محفوظ لهذا الملف بعد. أضفه من مولّد الفصول لتشغيل تحليل الصمت.',
        deadAirUnavailableTitle: 'الأداة غير متوفرة على هذا الخادم',
        deadAirUnavailableHint:
          'سكربت yt-edit (deadair.py) غير مثبّت حالياً على هذا الخادم. تظل عمليات الرفع والمعاينة والتحويل عبر FFmpeg متاحة بالكامل.',
        deadAirSecondsUnit: 'ث',
      },
      chapters: {
        heading: 'مولّد الفصول الزمنية',
        subheading: 'ارفع تفريغاً نصياً (SRT أو WebVTT أو نص بزمن)، ولّد فصول يوتيوب بالذكاء الاصطناعي، تحقق من القواعد الرسمية، اعتمدها وصدّرها.',
        selectTargetLabel: 'الفيديو أو ملف الوسائط المستهدف',
        noTargetsHint: 'ارفع فيديو محلياً من معالجة الفيديو أو زامن فيديو يوتيوب أولاً.',
        transcriptTitle: 'مصدر التفريغ النصي الزمني',
        transcriptEmpty: 'لا يوجد تفريغ نصي محفوظ لهذا الفيديو بعد. الصق SRT أو WebVTT أو سطوراً تبدأ بـ MM:SS أدناه.',
        transcriptPlaceholder: '00:00 مقدمة ونظرة عامة\n00:45 شرح البنية الهندسية\n02:10 نتائج الاختبار العملي...',
        uploadTranscriptFile: 'تحميل ملف .srt / .vtt / .txt',
        saveTranscriptBtn: 'حفظ التفريغ النصي',
        savingTranscript: 'جارٍ الحفظ...',
        sttUnavailableTitle: 'التفريغ الصوتي التلقائي غير مُعدّ',
        generateBtn: 'توليد الفصول بالذكاء الاصطناعي',
        generating: 'جارٍ توليد الفصول...',
        editorTitle: 'محرر الفصول التفاعلي',
        addChapter: 'إضافة فصل',
        saveDraftBtn: 'حفظ المسودة',
        validateBtn: 'التحقق من قواعد يوتيوب',
        approveBtn: 'اعتماد الفصول',
        exportCopyBtn: 'نسخ فصول يوتيوب',
        copiedExport: 'تم النسخ!',
        validationPassed: 'تم اجتياز جميع قواعد فصول يوتيوب (البداية 00:00، 3 فصول على الأقل، فاصل 10 ثوانٍ).',
        validationFailed: 'يوجد مخالفات لقواعد فصول يوتيوب يجب إصلاحها قبل الاعتماد.',
        reapprovalWarning: 'تم تعديل الفصول المعتمدة — يتطلب الأمر إعادة اعتماد صريحة قبل الاستخدام.',
        approvalNote: 'الاعتماد يجهّز الفصول للتصدير وسير عمل النشر؛ المنصة لا تعدّل وصف فيديوهات يوتيوب تلقائياً.',
        draftHistoryTitle: 'إصدارات المسودات المحفوظة',
        noDraftYet: 'احفظ تفريغاً نصياً مؤقتاً ثم اضغط «توليد الفصول بالذكاء الاصطناعي» لإنشاء أول مسودة.',
        colTime: 'البداية (ثانية)',
        colTitle: 'عنوان الفصل',
        colDescription: 'ملاحظات',
      },
      shorts: {
        heading: 'اكتشاف مقاطع Shorts والتصدير العمودي',
        subheading: 'اكتشف مرشحات المقاطع القصيرة المستندة للتفريغ النصي والفصول وبيانات الاحتفاظ الحقيقية، ثم صدّر مقاطع عمودية 9:16 عبر FFmpeg.',
        selectTargetLabel: 'الفيديو أو ملف الوسائط المستهدف',
        discoverBtn: 'اكتشاف مرشحات Shorts',
        discovering: 'جارٍ اكتشاف المقاطع...',
        noCandidatesTitle: 'لا توجد مرشحات Shorts مكتشفة بعد',
        noCandidatesBody: 'احفظ تفريغاً نصياً زمنياً لهذا الفيديو في مولّد الفصول ثم شغّل اكتشاف المقاطع القصيرة.',
        measuredSignalsTitle: 'الإشارات المقاسة (بيانات حقيقية)',
        aiAssessmentTitle: 'التقييم التحريري بالذكاء الاصطناعي (استشاري)',
        retentionAvailable: 'بيانات احتفاظ يوتيوب الحقيقية متوفرة',
        retentionUnavailable: 'بيانات الاحتفاظ غير متوفرة (غير مُختلقة)',
        localMediaReady: 'ملف الفيديو المحلي جاهز للتصدير العمودي 9:16',
        localMediaMissing: 'لا يوجد ملف فيديو محلي — ارفع الفيديو في معالجة الفيديو لتفعيل التصدير',
        cropModeLabel: 'وضع التأطير العمودي 9:16',
        cropCenter: 'قص مركزي (1080x1920)',
        cropCustomOffset: 'إزاحة أفقية مخصصة',
        cropBlurBg: 'خلفية ضبابية (Blur Fill)',
        cropOffsetLabel: 'الإزاحة الأفقية (-1 يسار إلى +1 يمين)',
        burnSubtitlesLabel: 'دمج ترجمة التفريغ النصي (SRT) على المقطع العمودي',
        startSecLabel: 'البداية (ثانية)',
        endSecLabel: 'النهاية (ثانية)',
        saveCandidateBtn: 'حفظ التعديلات',
        approveCandidateBtn: 'اعتماد المرشّح',
        renderVerticalBtn: 'تصدير مقطع عمودي 9:16',
        rendering: 'جارٍ التصدير...',
        previewRenderedTitle: 'معاينة المقطع العمودي 9:16 المُصدّر',
        downloadShortBtn: 'تحميل MP4',
        noAutoPublishNote: 'تُحفظ مقاطع Shorts المُصدّرة داخل مكتبة الوسائط الخاصة بك ولا تُنشر على يوتيوب تلقائياً أبداً.',
        reasonsTitle: 'مبررات الاكتشاف المستندة للنص',
        excerptTitle: 'مقتطف التفريغ النصي',
      },
    },
    phase6: {
      disabledBannerTitle: 'النشر الخارجي على يوتيوب معطّل في هذه المرحلة.',
      disabledBannerBody:
        'تبقى جميع الحزم والموافقات وفحوصات الجاهزية والجداول الداخلية والتصديرات المحلية داخل NDS Creator Studio فقط. لا يتم تنفيذ أي رفع أو تعديل خارجي على يوتيوب.',
      internalScheduleNotice: 'جدولة داخلية فقط — لن يحدث أي رفع خارجي إلى يوتيوب.',
      statusLabels: {
        DRAFT: 'مسودة',
        IN_REVIEW: 'قيد المراجعة',
        CHANGES_REQUESTED: 'مطلوب تعديلات',
        APPROVED: 'معتمد',
        SCHEDULED: 'مجدول (داخلياً)',
        READY_TO_PUBLISH: 'جاهز للتسليم المحلي',
        EXTERNAL_PUBLISHING_DISABLED: 'النشر الخارجي معطّل',
        CANCELLED: 'ملغى',
        ARCHIVED: 'مؤرشف',
      },
      readinessLabels: {
        READY: 'جاهز',
        BLOCKED: 'محظور بأخطاء',
        NEEDS_REVIEW: 'يتطلب مراجعة وموافقة',
        WARNING: 'جاهز مع تحذيرات',
        UNAVAILABLE: 'غير متوفر',
      },
      checkStatusLabels: {
        VALID: 'صالح',
        INVALID: 'غير صالح',
        WARNING: 'تحذير',
        UNAVAILABLE: 'غير متوفر',
        NOT_APPLICABLE: 'غير منطبق',
      },
      decisionLabels: {
        SUBMITTED: 'أُرسل للمراجعة',
        APPROVED: 'تم الاعتماد',
        CHANGES_REQUESTED: 'طُلبت تعديلات',
        WITHDRAWN: 'سُحبت المراجعة',
        CANCELLED: 'أُلغي الاعتماد',
        INVALIDATED: 'أُبطل بسبب تعديل',
      },
      workspace: {
        heading: 'مساحة عمل النشر',
        subheading: 'أنشئ حزم نشر بإصدارات للفيديوهات ومقاطع Shorts واربطها بمخرجات المراحل السابقة وشغّل فحص الجاهزية وصدّر ملفات التسليم المحلية بأمان.',
        createPackageBtn: 'حزمة جديدة',
        searchPlaceholder: 'ابحث في الحزم بالعنوان أو الوصف...',
        allStatuses: 'جميع الحالات',
        allTypes: 'جميع الأنواع',
        noPackagesTitle: 'لا توجد حزم نشر بعد',
        noPackagesBody: 'أنشئ حزمة نشر لربط النصوص المعتمدة والمسودات وملفات الوسائط والفصول ومقاطع Shorts.',
        tabDetails: 'تفاصيل الحزمة',
        tabPreflight: 'فحص الجاهزية',
        tabHistory: 'سجل الإصدارات',
        tabApprovals: 'سجل الموافقات',
        fieldTitle: 'العنوان',
        fieldDescription: 'الوصف',
        fieldTags: 'الوسوم (مفصولة بفاصلة)',
        fieldContentType: 'نوع المحتوى',
        fieldVisibility: 'تفضيل الخصوصية',
        fieldLanguage: 'اللغة',
        fieldTimezone: 'المنطقة الزمنية (IANA)',
        fieldChannel: 'القناة المستهدفة (اختياري)',
        fieldVideoAsset: 'ملف الفيديو (اختياري)',
        fieldThumbnailAsset: 'الصورة المصغرة (اختياري)',
        fieldDraft: 'عنصر مكتبة المسودات (اختياري)',
        fieldScriptDraft: 'السيناريو المعتمد (اختياري)',
        fieldChapterDraft: 'مسودة الفصول (اختياري)',
        fieldShortsCandidate: 'مرشّح Shorts (اختياري)',
        fieldIncludeChapters: 'تضمين الفصول في الفحص والتصدير',
        fieldNotes: 'ملاحظات داخلية',
        saveBtn: 'حفظ إصدار جديد',
        saving: 'جارٍ الحفظ...',
        submitReviewBtn: 'إرسال للمراجعة',
        withdrawReviewBtn: 'سحب المراجعة',
        deleteBtn: 'حذف الحزمة',
        deleteConfirm: 'هل تريد حذف حزمة النشر وسجل إصداراتها نهائياً؟',
        runPreflightBtn: 'تشغيل فحص الجاهزية',
        runningPreflight: 'جارٍ الفحص...',
        exportJson: 'تصدير JSON',
        exportMarkdown: 'تصدير Markdown',
        exportText: 'تصدير نص عادي',
        exportModalTitle: 'تصدير التسليم المحلي الآمن',
        copyContent: 'نسخ',
        downloadFile: 'تحميل الملف',
        staleApprovalBanner: 'تم إبطال الموافقة أو أصبحت قديمة بسبب تعديل الحزمة. أعد الإرسال والاعتماد للإصدار الحالي.',
        stalePreflightBanner: 'نتيجة فحص الجاهزية السابقة قديمة بعد التعديلات. أعد تشغيل الفحص للإصدار الحالي.',
        externalPublishingDisabledBtn: 'النشر الخارجي معطّل (المرحلة 6)',
        openApprovals: 'فتح مركز الموافقات',
        openCalendar: 'فتح التقويم',
        noSelection: 'اختر حزمة نشر أو أنشئ حزمة جديدة.',
      },
      approvals: {
        heading: 'مركز الموافقات',
        subheading: 'راجع حزم النشر المعلقة وتحقق من نتائج الفحص وسجّل قرارات اعتماد صريحة وغير قابلة للتعديل مرتبطة بالإصدار.',
        pendingTab: 'قائمة انتظار المراجعة',
        historyTab: 'سجل الموافقات غير القابل للتعديل',
        noPendingTitle: 'لا توجد حزم بانتظار المراجعة',
        noPendingBody: 'أرسل حزمة نشر من مساحة عمل النشر لمراجعتها واعتمادها هنا.',
        commentLabel: 'تعليق المراجع',
        commentPlaceholder: 'أضف ملاحظات الاعتماد أو التعديلات المطلوبة (مطلوب عند طلب تعديلات)...',
        approveBtn: 'اعتماد الإصدار الحالي',
        requestChangesBtn: 'طلب تعديلات',
        cancelApprovalBtn: 'إلغاء الاعتماد',
        staleWarning: 'تغيّر إصدار الحزمة بعد اعتماد سابق. يرجى المراجعة الدقيقة قبل إعادة الاعتماد.',
        versionBoundNote: 'ترتبط الموافقات بصرامة بإصدار الحزمة وبصمة SHA-256 للمحتوى. أي تعديل جوهري يبطلها تلقائياً.',
        colActor: 'المراجع',
        colDecision: 'القرار',
        colVersion: 'الإصدار',
        colComment: 'التعليق',
        colDate: 'تاريخ القرار',
      },
      calendar: {
        heading: 'تقويم النشر الداخلي',
        subheading: 'خطّط الفيديوهات ومقاطع Shorts المعتمدة داخلياً عبر عروض الشهر والأسبوع وقائمة المهام مع حفظ UTC والمناطق الزمنية IANA.',
        viewMonth: 'شهري',
        viewWeek: 'أسبوعي',
        viewAgenda: 'قائمة المهام',
        timezoneLabel: 'المنطقة الزمنية للعرض',
        unscheduledApprovedTitle: 'معتمدة وجاهزة للجدولة',
        draftsTitle: 'قيد العمل والمسودات',
        noSchedulesTitle: 'لا توجد جداول داخلية في هذا النطاق',
        noSchedulesBody: 'جدول حزمة نشر معتمدة لتتبع خطتك الداخلية هنا.',
        scheduleBtn: 'جدولة داخلية',
        rescheduleBtn: 'إعادة جدولة',
        cancelScheduleBtn: 'إلغاء الجدولة',
        conflictWarning: 'تم رصد تعارض في الأوقات لحزمتين على نفس القناة.',
        modalScheduleTitle: 'جدولة حزمة (داخلياً فقط)',
        dateTimeLabel: 'التاريخ والوقت المحلي',
        durationLabel: 'مدة الفترة (دقيقة)',
        notesLabel: 'ملاحظات (اختياري)',
        reasonLabel: 'السبب (اختياري)',
        confirmSchedule: 'حفظ الجدولة الداخلية',
        confirmReschedule: 'حفظ الوقت الجديد',
      },
    },
    phase7: {
      pageTitle: 'استوديو المحتوى بالذكاء الاصطناعي',
      pageSubtitle:
        'مساحة عمل موحدة لإدارة الموجز والهيكل والسيناريو والمقدمات والعناوين والصور المصغرة والسيو ومكتبة المسودات والتسليم لحزم النشر.',
      newProjectBtn: 'مشروع محتوى جديد',
      searchPlaceholder: 'ابحث بالعنوان أو الموضوع...',
      allStatuses: 'كل الحالات',
      includeArchived: 'تضمين المؤرشفة',
      emptyProjectsTitle: 'لا توجد مشاريع في استوديو المحتوى بعد',
      emptyProjectsBody:
        'ابدأ من فكرة أو موضوع أو عنصر قائم في مساحة العمل لإعداد حزمة محتوى متكاملة ليوتيوب.',
      backToList: 'كل المشاريع',
      externalPublishingDisabledBanner:
        'النشر الخارجي على يوتيوب معطّل (EXTERNAL_PUBLISHING_DISABLED). تظل الحزم المُجهزة داخلية للمراجعة والاعتماد والتصدير المحلي.',
      tabs: {
        brief: 'الموجز والتحليل',
        outline: 'الهيكل',
        script: 'السيناريو',
        hooks: 'المقدمات (Hooks)',
        titles: 'العناوين',
        thumbnails: 'أفكار الصور المصغرة',
        seo: 'السيو',
        assembly: 'التجميع والتسليم',
        sources: 'المصادر',
        jobs: 'المهام',
        usage: 'الاستخدام',
      },
      actions: {
        createProject: 'إنشاء مشروع',
        saveBrief: 'حفظ الموجز',
        validateBrief: 'التحقق من الموجز',
        analyzeBrief: 'تحليل الموجز',
        generateOutline: 'توليد الهيكل',
        saveOutline: 'حفظ الهيكل',
        runFullPipeline: 'تشغيل المسار الكامل',
        regenerateSection: 'توليد نسخة بديلة',
        saveSectionEdit: 'حفظ التعديل',
        selectVariant: 'اعتماد هذه النسخة',
        retryJob: 'إعادة المحاولة للفاشل',
        cancelJob: 'إلغاء المهمة',
        saveToDraftLibrary: 'حفظ في مكتبة المسودات',
        preparePublishing: 'تجهيز حزمة النشر',
        openPublishingPackage: 'فتح في سير عمل النشر',
        openDraft: 'فتح في مكتبة المسودات',
        archiveProject: 'أرشفة',
        deleteProject: 'حذف',
        addOutlineItem: 'إضافة قسم للهيكل',
        removeItem: 'إزالة',
        moveUp: 'لأعلى',
        moveDown: 'لأسفل',
        cancel: 'إلغاء',
      },
      labels: {
        projectTitle: 'عنوان المشروع',
        contentIdea: 'فكرة المحتوى',
        workingTitle: 'العنوان المبدئي',
        mainTopic: 'الموضوع الرئيسي',
        intendedAudience: 'الجمهور المستهدف',
        audienceLevel: 'مستوى الجمهور',
        primaryObjective: 'الهدف الأساسي',
        keyMessage: 'الرسالة الأساسية',
        desiredOutcome: 'النتيجة المطلوبة للمشاهد',
        contentFormat: 'نوع المحتوى',
        estimatedDuration: 'المدة المتوقعة',
        tone: 'النبرة',
        language: 'اللغة',
        primaryKeywords: 'كلمات مفتاحية أساسية',
        secondaryKeywords: 'كلمات مفتاحية ثانوية',
        supportingPoints: 'نقاط داعمة',
        excludedTopics: 'مواضيع مستبعدة',
        referenceMaterial: 'مادة مرجعية',
        userInstructions: 'تعليمات إضافية',
        version: 'الإصدار',
        origin: 'المصدر',
        variants: 'النسخ البديلة',
        activeVariant: 'النشطة',
        noSectionYet: 'لم يتم توليد محتوى لهذا القسم بعد. شغّل التوليد أو المسار الكامل لإنشاء نسخة.',
        noSourcesTitle: 'لا توجد مصادر مرتبطة',
        noSourcesBody: 'بدأ هذا المشروع بشكل مستقل. تظهر الروابط الاختيارية مع المسودات أو الفيديوهات أو النصوص أو الفصول أو مقترحات الشورتس هنا عند ربطها.',
        noJobsTitle: 'لا توجد مهام توليد مسجلة بعد',
        noJobsBody: 'شغّل تحليل الموجز أو توليد الهيكل أو المسار الكامل لتتبع التقدم وإعادة المحاولة وتفاصيل الأخطاء الآمنة.',
        noUsageData: 'لا توجد بيانات استهلاك رموز مسجلة من المزودين لهذا المشروع بعد.',
        totalRuns: 'مرات التشغيل',
        totalTokens: 'الرموز المُبلغ عنها',
        estimatedCost: 'التكلفة التقديرية (USD)',
        commaSeparatedHint: 'مفصولة بفاصلة',
        lineSeparatedHint: 'سطر لكل عنصر',
        userEditedProtectedNote:
          'المحتوى المحرّر بواسطة المستخدم محمي. إعادة التوليد تنشئ نسخة بديلة جديدة دون استبدال نصك النشط.',
        draftSavedSuccess: 'تم الحفظ في مكتبة المسودات.',
        publishingPreparedSuccess: 'تم إنشاء حزمة النشر في سير عمل المرحلة السادسة.',
        readinessChecks: 'فحوصات جاهزية التجميع',
        blockingIssue: 'مانع',
        warningIssue: 'تنبيه',
        readyForHandoff: 'جاهز للحفظ والتسليم لحزمة النشر',
        notReadyYet: 'أكمل العناصر المانعة قبل التسليم النهائي',
      },
      status: {
        IDEA: 'فكرة',
        BRIEF_READY: 'الموجز جاهز',
        GENERATING: 'جارٍ التوليد',
        DRAFT_READY: 'المسودة جاهزة',
        REFINING: 'قيد التحسين',
        CONTENT_REVIEW: 'مراجعة المحتوى',
        SAVED: 'محفوظ',
        READY_FOR_PUBLISHING: 'جاهز للنشر',
        ARCHIVED: 'مؤرشف',
      },
      origin: {
        AI_GENERATED: 'مُولّد بالذكاء الاصطناعي',
        USER_EDITED: 'تحرير المستخدم',
        USER_SELECTED: 'اختيار المستخدم',
        IMPORTED: 'مستورد',
      },
      jobStatus: {
        QUEUED: 'في الانتظار',
        PROCESSING: 'قيد التنفيذ',
        COMPLETED: 'مكتمل',
        PARTIAL: 'جزئي',
        FAILED: 'فشل',
        CANCELLED: 'ملغى',
      },
      modalCreateTitle: 'بدء مشروع محتوى جديد',
      confirmDeleteProject: 'هل تريد حذف هذا المشروع مع جميع النسخ البديلة وسجل المهام؟',
    },
    toolkit: {
      heading: 'جسر الأدوات (Toolkit Bridge)',
      subheading: 'تشغيل أدوات Python الأصلية من حزمة youtube-agent-skill محلياً واستعراض ملفات الأوامر SKILL.md الأحد عشر.',
      tabTools: 'أدوات Python',
      tabSkills: 'أوامر SKILL.md',
      notInstalledTitle: 'الحزمة غير مثبّتة على هذا الخادم',
      notInstalledBody: 'لم يتم العثور على مجلد youtube-agent-skill المدمج (/opt/yt-skill) في بيئة التشغيل الحالية. قم ببناء وتشغيل صورة Docker للإنتاج لتفعيل الأدوات وتحميل الأوامر.',
      loadingTools: 'جارٍ تحميل سجل الأدوات...',
      loadingSkills: 'جارٍ تحميل أوامر المهارات...',
      selectFile: 'اختيار ملف',
      fileSelected: 'الملف المحدد',
      clearFile: 'مسح',
      fileTooLarge: 'حجم الملف المحدد يتجاوز الحد الأقصى (2 ميجابايت).',
      fileReadError: 'تعذّر قراءة الملف المحدد.',
      textInputLabel: 'النص المدخل',
      textInputPlaceholder: 'الصق المحتوى هنا (عنصر واحد في كل سطر)...',
      flagsLabel: 'الخيارات والمعاملات',
      runBtn: 'تشغيل الأداة',
      runningBtn: 'جارٍ التشغيل...',
      outputTitle: 'مخرجات التنفيذ',
      parsedJsonLabel: 'النتيجة بصيغة JSON',
      rawStdoutLabel: 'المخرج الخام (stdout)',
      stderrLabel: 'الأخطاء (stderr)',
      exitCodeLabel: 'رمز الخروج',
      timedOutBanner: 'تجاوز التنفيذ مهلة 60 ثانية وتم إنهاؤه.',
      noOutputYet: 'قم بتشغيل الأداة لعرض مخرجات JSON أو stdout أو رسائل الخطأ هنا.',
      runFailed: 'فشل التشغيل',
      runSucceeded: 'مكتمل',
      exampleLabel: 'مثال',
      acceptedFormatsLabel: 'الامتدادات المقبولة',
      skillsListTitle: 'مكتبة المهارات',
      skillsCountLabel: 'مهارة',
      skillDetailPlaceholder: 'اختر مهارة من القائمة لعرض نص ملف SKILL.md الكامل.',
      copyPrompt: 'نسخ الأمر',
      copiedPrompt: 'تم النسخ',
      hasToolBadge: 'تتضمن أداة Python',
      promptOnlyBadge: 'نص فقط',
      promptDisplayNote: 'يُعرض النص حرفياً من ملف SKILL.md المدمج لنسخه واستخدامه مباشرة.',
      skillsLoadError: 'تعذّر تحميل المهارات من مجلد الحزمة.',
      skillDetailError: 'تعذّر تحميل ملف SKILL.md للمهارة المحددة.',
      runnableBadge: 'قابلة للتشغيل بالذكاء الاصطناعي',
      runWithAiTitle: 'تشغيل المهارة بالذكاء الاصطناعي',
      runWithAiInputLabel: 'المدخلات',
      runWithAiPlaceholder: 'صِف قناتك، أو الصق التعليقات، أو موضوع الفيديو وتفاصيله...',
      runWithAiBtn: 'تشغيل بالذكاء الاصطناعي',
      runningWithAiBtn: 'جارٍ التشغيل...',
      runWithAiResultTitle: 'رد الذكاء الاصطناعي',
      runWithAiProviderLabel: 'المزود',
      runWithAiModelLabel: 'النموذج',
      runWithAiLatencyLabel: 'الزمن',
      runWithAiNoProviderTitle: 'لا يوجد مزود ذكاء اصطناعي مُعدّ',
      runWithAiNoProviderBody: 'يرجى إعداد وتفعيل مزود ذكاء اصطناعي واحد على الأقل في إعدادات مزودي الذكاء الاصطناعي لتشغيل المهارات النصية.',
      openAiSettingsLink: 'فتح إعدادات مزودي الذكاء الاصطناعي',
      runWithAiToolBackedNote: 'هذه المهارة مرتبطة بأداة Python محلية. يمكنك تشغيلها مباشرة من بطاقة الأداة أعلاه.',
      goToToolCardBtn: 'الانتقال إلى بطاقة الأداة',
      runWithAiFailed: 'تعذّر تشغيل المهارة بالذكاء الاصطناعي.',
      charsLabel: 'حرف',
      toolLabels: {
        'yt-chapters': {
          label: 'مولّد الفصول الزمنية',
          description: 'يولّد الطوابع الزمنية لفصول يوتيوب من ملف ترجمة SRT أو VTT أو Whisper JSON.',
          inputLabel: 'ملف النص (.srt, .vtt, .json)',
          inputHint: 'ارفع ملف ترجمة أو ملف Whisper JSON.',
        },
        'yt-edit': {
          label: 'كاشف الصمت والفراغات',
          description: 'يحدد فترات التوقف والصمت في النص التي تتجاوز الحد الأدنى المحدد.',
          inputLabel: 'ملف النص (.srt, .vtt, .json)',
          inputHint: 'ارفع ملف ترجمة أو ملف JSON.',
        },
        'yt-package': {
          label: 'فاحص العنوان والصورة المصغرة',
          description: 'يفحص ثنائي عنوان + نص صورة مصغرة أو قائمة من العناوين المرشحة.',
          inputLabel: 'العناوين المرشحة (عنوان في كل سطر، اختياري عند إدخال العنوان)',
          inputHint: 'الصق عدة عناوين في أسطر منفصلة أو أدخل حقلي العنوان ونص الصورة المصغرة أدناه.',
        },
        'yt-retention': {
          label: 'محلّل منحنى الاحتفاظ بالجمهور',
          description: 'يحلّل ملف CSV لمعدّل الاحتفاظ من YouTube Studio ويستخرج نقاط التراجع.',
          inputLabel: 'ملف الاحتفاظ (.csv)',
          inputHint: 'ارفع ملف CSV المصدّر من YouTube Studio.',
        },
        'yt-script': {
          label: 'مقيّم الخطافات الافتتاحية',
          description: 'يقيّم قوة الخطافات الافتتاحية وقدرتها على إبقاء المشاهد من قائمة أو سطر واحد.',
          inputLabel: 'قائمة الخطافات (خطاف في كل سطر، اختياري عند إدخال خطاف واحد)',
          inputHint: 'الصق خطافاً أو أكثر أو استخدم حقل الخطاف الواحد أدناه.',
        },
        'yt-viral': {
          label: 'مكتشف الفيديوهات الاستثنائية (Swipe)',
          description: 'يصفي بيانات الفيديوهات بصيغة JSON لاستخراج الفيديوهات المتفوقة فوق معامل محدد.',
          inputLabel: 'ملف بيانات الفيديوهات (.json)',
          inputHint: 'ارفع ملف collected.json.',
        },
      },
      flagLabels: {
        target: 'عدد الفصول المستهدف (--target)',
        floor: 'حد الصمت بالثواني (--floor)',
        title: 'العنوان (--title)',
        thumb: 'نص الصورة المصغرة (--thumb)',
        duration: 'مدة الفيديو بالثواني (--duration)',
        hook: 'خطاف واحد (--hook)',
        min: 'أدنى نسبة تفوّق (--min)',
        json: 'إخراج JSON (--json)',
      },
    },
  },
};
