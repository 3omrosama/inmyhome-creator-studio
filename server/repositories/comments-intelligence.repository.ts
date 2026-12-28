import {
  CommentAnalysisJobStatus,
  CommentSentiment,
  Prisma,
  SpamRiskLevel,
  type PrismaClient,
} from '@prisma/client';
import { prisma as defaultPrisma } from '../db/prisma.ts';
import type {
  CommentAnalysisJobDto,
  CommentAnalysisRecordDto,
  CommentSentimentDto,
  CommentTopicClusterDto,
  SpamRiskLevelDto,
} from '../types.ts';

export interface CommentForAnalysisRow {
  id: string;
  workspaceId: string;
  channelId: string;
  videoId: string;
  youtubeCommentId: string;
  textDisplay: string;
  likeCount: number;
  publishedAt: Date | null;
  videoTitle: string;
  existingAnalysisVersion: number | null;
}

export interface UpsertCommentAnalysisInput {
  workspaceId: string;
  channelId: string;
  videoId: string;
  commentId: string;
  analysisVersion: number;
  sentiment: CommentSentiment;
  sentimentConfidence: number | null;
  detectedLanguage: string | null;
  isQuestion: boolean;
  questionText: string | null;
  contentOpportunity: string | null;
  spamRisk: SpamRiskLevel;
  spamReason: string | null;
  keyTopics: string[];
  summary: string | null;
  generationRunId: string | null;
  publishedAt: Date | null;
}

export function normalizeTopicKey(raw: string): string {
  const cleaned = raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}\s-]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 64);
  return cleaned.replace(/\s+/g, '-');
}

export class CommentsIntelligenceRepository {
  private readonly db: PrismaClient;

  constructor(db: PrismaClient = defaultPrisma) {
    this.db = db;
  }

  async countSyncedComments(workspaceId: string, channelId: string, videoId?: string): Promise<number> {
    return this.db.youTubeComment.count({
      where: {
        workspaceId,
        channelId,
        ...(videoId ? { videoId } : {}),
      },
    });
  }

  async listCommentsForAnalysis(params: {
    workspaceId: string;
    channelId: string;
    videoId?: string;
    targetVersion: number;
    forceReanalyze: boolean;
    limit?: number;
  }): Promise<CommentForAnalysisRow[]> {
    const limit = Math.min(Math.max(params.limit ?? 100, 1), 300);

    const where: Prisma.YouTubeCommentWhereInput = {
      workspaceId: params.workspaceId,
      channelId: params.channelId,
      ...(params.videoId ? { videoId: params.videoId } : {}),
      ...(params.forceReanalyze
        ? {}
        : {
            OR: [
              { analysis: { is: null } },
              { analysis: { is: { analysisVersion: { lt: params.targetVersion } } } },
            ],
          }),
    };

    const rows = await this.db.youTubeComment.findMany({
      where,
      include: {
        video: { select: { title: true } },
        analysis: { select: { analysisVersion: true } },
      },
      orderBy: { publishedAt: 'desc' },
      take: limit,
    });

    return rows.map((r) => ({
      id: r.id,
      workspaceId: r.workspaceId,
      channelId: r.channelId,
      videoId: r.videoId,
      youtubeCommentId: r.youtubeCommentId,
      textDisplay: r.textDisplay,
      likeCount: r.likeCount,
      publishedAt: r.publishedAt,
      videoTitle: r.video.title,
      existingAnalysisVersion: r.analysis?.analysisVersion ?? null,
    }));
  }

  async upsertCommentAnalysisWithTopics(input: UpsertCommentAnalysisInput): Promise<void> {
    const now = new Date();
    const dedupedTopics = Array.from(
      new Map(
        input.keyTopics
          .map((label) => ({ key: normalizeTopicKey(label), label: label.trim().slice(0, 80) }))
          .filter((t) => t.key.length >= 2 && t.label.length >= 2)
          .map((t) => [t.key, t]),
      ).values(),
    ).slice(0, 4);

    await this.db.$transaction(async (tx) => {
      const analysis = await tx.youTubeCommentAnalysis.upsert({
        where: { commentId: input.commentId },
        update: {
          analysisVersion: input.analysisVersion,
          sentiment: input.sentiment,
          sentimentConfidence: input.sentimentConfidence,
          detectedLanguage: input.detectedLanguage,
          isQuestion: input.isQuestion,
          questionText: input.questionText,
          contentOpportunity: input.contentOpportunity,
          spamRisk: input.spamRisk,
          spamReason: input.spamReason,
          keyTopics: dedupedTopics.map((t) => t.label),
          summary: input.summary,
          generationRunId: input.generationRunId,
          analyzedAt: now,
        },
        create: {
          workspaceId: input.workspaceId,
          channelId: input.channelId,
          videoId: input.videoId,
          commentId: input.commentId,
          analysisVersion: input.analysisVersion,
          sentiment: input.sentiment,
          sentimentConfidence: input.sentimentConfidence,
          detectedLanguage: input.detectedLanguage,
          isQuestion: input.isQuestion,
          questionText: input.questionText,
          contentOpportunity: input.contentOpportunity,
          spamRisk: input.spamRisk,
          spamReason: input.spamReason,
          keyTopics: dedupedTopics.map((t) => t.label),
          summary: input.summary,
          generationRunId: input.generationRunId,
          analyzedAt: now,
        },
      });

      await tx.commentTopicAssignment.deleteMany({ where: { analysisId: analysis.id } });

      for (const topic of dedupedTopics) {
        const cluster = await tx.commentTopicCluster.upsert({
          where: {
            workspaceId_channelId_normalizedKey: {
              workspaceId: input.workspaceId,
              channelId: input.channelId,
              normalizedKey: topic.key,
            },
          },
          update: {
            label: topic.label,
            ...(input.questionText ? { sampleQuestion: input.questionText } : {}),
            ...(input.summary ? { summary: input.summary } : {}),
          },
          create: {
            workspaceId: input.workspaceId,
            channelId: input.channelId,
            normalizedKey: topic.key,
            label: topic.label,
            summary: input.summary,
            sampleQuestion: input.questionText,
            firstObservedAt: input.publishedAt ?? now,
            lastObservedAt: input.publishedAt ?? now,
          },
        });

        await tx.commentTopicAssignment.create({
          data: {
            clusterId: cluster.id,
            analysisId: analysis.id,
          },
        });
      }
    });
  }

  /**
   * Recomputes exact topic cluster counts, sentiment totals, and first/last observed dates
   * from real CommentTopicAssignment rows so cluster counts never drift across reanalyses.
   */
  async recalculateTopicClusterStats(workspaceId: string, channelId: string): Promise<void> {
    const clusters = await this.db.commentTopicCluster.findMany({
      where: { workspaceId, channelId },
      include: {
        assignments: {
          include: {
            analysis: {
              select: {
                sentiment: true,
                questionText: true,
                comment: { select: { publishedAt: true } },
              },
            },
          },
        },
      },
    });

    for (const c of clusters) {
      if (c.assignments.length === 0) {
        await this.db.commentTopicCluster.delete({ where: { id: c.id } });
        continue;
      }

      let positiveCount = 0;
      let neutralCount = 0;
      let negativeCount = 0;
      let mixedCount = 0;
      let firstObservedAt: Date | null = null;
      let lastObservedAt: Date | null = null;
      let sampleQuestion: string | null = c.sampleQuestion;

      for (const a of c.assignments) {
        if (a.analysis.sentiment === CommentSentiment.POSITIVE) positiveCount += 1;
        else if (a.analysis.sentiment === CommentSentiment.NEUTRAL) neutralCount += 1;
        else if (a.analysis.sentiment === CommentSentiment.NEGATIVE) negativeCount += 1;
        else if (a.analysis.sentiment === CommentSentiment.MIXED) mixedCount += 1;

        if (!sampleQuestion && a.analysis.questionText) {
          sampleQuestion = a.analysis.questionText;
        }
        const pub = a.analysis.comment.publishedAt;
        if (pub) {
          if (!firstObservedAt || pub < firstObservedAt) firstObservedAt = pub;
          if (!lastObservedAt || pub > lastObservedAt) lastObservedAt = pub;
        }
      }

      await this.db.commentTopicCluster.update({
        where: { id: c.id },
        data: {
          commentCount: c.assignments.length,
          positiveCount,
          neutralCount,
          negativeCount,
          mixedCount,
          sampleQuestion,
          firstObservedAt,
          lastObservedAt,
        },
      });
    }
  }

  async getSummaryAggregates(workspaceId: string, channelId: string, videoId?: string) {
    const where: Prisma.YouTubeCommentAnalysisWhereInput = {
      workspaceId,
      channelId,
      ...(videoId ? { videoId } : {}),
    };

    const [analyses, topicClusterCount] = await Promise.all([
      this.db.youTubeCommentAnalysis.findMany({
        where,
        select: {
          sentiment: true,
          isQuestion: true,
          spamRisk: true,
          detectedLanguage: true,
          analyzedAt: true,
        },
      }),
      this.db.commentTopicCluster.count({
        where: { workspaceId, channelId, commentCount: { gt: 0 } },
      }),
    ]);

    const sentimentBreakdown = {
      positive: 0,
      neutral: 0,
      negative: 0,
      mixed: 0,
      unknown: 0,
    };
    const spamRiskBreakdown = {
      low: 0,
      medium: 0,
      high: 0,
      unknown: 0,
    };
    const langCounts = new Map<string, number>();
    let questionCount = 0;
    let lastAnalyzedAt: Date | null = null;

    for (const a of analyses) {
      if (a.sentiment === CommentSentiment.POSITIVE) sentimentBreakdown.positive += 1;
      else if (a.sentiment === CommentSentiment.NEUTRAL) sentimentBreakdown.neutral += 1;
      else if (a.sentiment === CommentSentiment.NEGATIVE) sentimentBreakdown.negative += 1;
      else if (a.sentiment === CommentSentiment.MIXED) sentimentBreakdown.mixed += 1;
      else sentimentBreakdown.unknown += 1;

      if (a.isQuestion) questionCount += 1;

      if (a.spamRisk === SpamRiskLevel.LOW) spamRiskBreakdown.low += 1;
      else if (a.spamRisk === SpamRiskLevel.MEDIUM) spamRiskBreakdown.medium += 1;
      else if (a.spamRisk === SpamRiskLevel.HIGH) spamRiskBreakdown.high += 1;
      else spamRiskBreakdown.unknown += 1;

      const lang = (a.detectedLanguage || 'unknown').toLowerCase();
      langCounts.set(lang, (langCounts.get(lang) ?? 0) + 1);

      if (!lastAnalyzedAt || a.analyzedAt > lastAnalyzedAt) {
        lastAnalyzedAt = a.analyzedAt;
      }
    }

    return {
      analyzedComments: analyses.length,
      sentimentBreakdown,
      questionCount,
      topicClusterCount,
      spamRiskBreakdown,
      languageBreakdown: Array.from(langCounts.entries())
        .map(([language, count]) => ({ language, count }))
        .sort((a, b) => b.count - a.count),
      lastAnalyzedAt: lastAnalyzedAt ? lastAnalyzedAt.toISOString() : null,
    };
  }

  async listAnalyzedComments(params: {
    workspaceId: string;
    channelId: string;
    videoId?: string;
    sentiment?: CommentSentimentDto;
    spamRisk?: SpamRiskLevelDto;
    questionsOnly?: boolean;
    limit?: number;
    offset?: number;
  }): Promise<{ items: CommentAnalysisRecordDto[]; total: number }> {
    const limit = Math.min(Math.max(params.limit ?? 25, 1), 100);
    const offset = Math.max(params.offset ?? 0, 0);

    const where: Prisma.YouTubeCommentAnalysisWhereInput = {
      workspaceId: params.workspaceId,
      channelId: params.channelId,
      ...(params.videoId ? { videoId: params.videoId } : {}),
      ...(params.sentiment ? { sentiment: params.sentiment as CommentSentiment } : {}),
      ...(params.spamRisk ? { spamRisk: params.spamRisk as SpamRiskLevel } : {}),
      ...(params.questionsOnly ? { isQuestion: true } : {}),
    };

    const [rows, total] = await Promise.all([
      this.db.youTubeCommentAnalysis.findMany({
        where,
        include: {
          comment: true,
          video: { select: { youtubeVideoId: true, title: true } },
        },
        orderBy: [{ analyzedAt: 'desc' }],
        take: limit,
        skip: offset,
      }),
      this.db.youTubeCommentAnalysis.count({ where }),
    ]);

    return {
      items: rows.map((r) => ({
        id: r.id,
        commentId: r.commentId,
        youtubeCommentId: r.comment.youtubeCommentId,
        videoId: r.videoId,
        youtubeVideoId: r.video.youtubeVideoId,
        videoTitle: r.video.title,
        authorDisplayName: r.comment.authorDisplayName,
        textDisplay: r.comment.textDisplay,
        likeCount: r.comment.likeCount,
        publishedAt: r.comment.publishedAt ? r.comment.publishedAt.toISOString() : null,
        analysisVersion: r.analysisVersion,
        sentiment: r.sentiment as CommentSentimentDto,
        sentimentConfidence: r.sentimentConfidence,
        detectedLanguage: r.detectedLanguage,
        isQuestion: r.isQuestion,
        questionText: r.questionText,
        contentOpportunity: r.contentOpportunity,
        spamRisk: r.spamRisk as SpamRiskLevelDto,
        spamReason: r.spamReason,
        keyTopics: r.keyTopics,
        summary: r.summary,
        analyzedAt: r.analyzedAt.toISOString(),
      })),
      total,
    };
  }

  async listTopicClusters(params: {
    workspaceId: string;
    channelId: string;
    videoId?: string;
    limit?: number;
  }): Promise<CommentTopicClusterDto[]> {
    const limit = Math.min(Math.max(params.limit ?? 30, 1), 100);
    const clusters = await this.db.commentTopicCluster.findMany({
      where: {
        workspaceId: params.workspaceId,
        channelId: params.channelId,
        commentCount: { gt: 0 },
        ...(params.videoId
          ? { assignments: { some: { analysis: { videoId: params.videoId } } } }
          : {}),
      },
      include: {
        assignments: {
          where: params.videoId ? { analysis: { videoId: params.videoId } } : undefined,
          take: 3,
          include: {
            analysis: {
              include: {
                comment: { select: { id: true, textDisplay: true, publishedAt: true } },
                video: { select: { title: true } },
              },
            },
          },
        },
      },
      orderBy: [{ commentCount: 'desc' }, { lastObservedAt: 'desc' }],
      take: limit,
    });

    return clusters.map((c) => ({
      id: c.id,
      normalizedKey: c.normalizedKey,
      label: c.label,
      summary: c.summary,
      sampleQuestion: c.sampleQuestion,
      commentCount: c.commentCount,
      positiveCount: c.positiveCount,
      neutralCount: c.neutralCount,
      negativeCount: c.negativeCount,
      mixedCount: c.mixedCount,
      firstObservedAt: c.firstObservedAt ? c.firstObservedAt.toISOString() : null,
      lastObservedAt: c.lastObservedAt ? c.lastObservedAt.toISOString() : null,
      sampleComments: c.assignments.map((a) => ({
        commentId: a.analysis.comment.id,
        videoTitle: a.analysis.video.title,
        textSnippet: a.analysis.comment.textDisplay.slice(0, 180),
        sentiment: a.analysis.sentiment as CommentSentimentDto,
        publishedAt: a.analysis.comment.publishedAt
          ? a.analysis.comment.publishedAt.toISOString()
          : null,
      })),
    }));
  }

  async getSourceCommentDetail(workspaceId: string, commentId: string) {
    const comment = await this.db.youTubeComment.findFirst({
      where: { id: commentId, workspaceId },
      include: {
        video: { select: { id: true, youtubeVideoId: true, title: true } },
        analysis: true,
      },
    });
    if (!comment) return null;

    return {
      id: comment.id,
      channelId: comment.channelId,
      videoId: comment.video.id,
      youtubeVideoId: comment.video.youtubeVideoId,
      videoTitle: comment.video.title,
      youtubeCommentId: comment.youtubeCommentId,
      isReply: comment.isReply,
      authorDisplayName: comment.authorDisplayName,
      authorProfileImageUrl: comment.authorProfileImageUrl,
      textDisplay: comment.textDisplay,
      likeCount: comment.likeCount,
      totalReplyCount: comment.totalReplyCount,
      publishedAt: comment.publishedAt ? comment.publishedAt.toISOString() : null,
      readOnly: true as const,
      analysis: comment.analysis
        ? {
            analysisVersion: comment.analysis.analysisVersion,
            sentiment: comment.analysis.sentiment as CommentSentimentDto,
            sentimentConfidence: comment.analysis.sentimentConfidence,
            detectedLanguage: comment.analysis.detectedLanguage,
            isQuestion: comment.analysis.isQuestion,
            questionText: comment.analysis.questionText,
            contentOpportunity: comment.analysis.contentOpportunity,
            spamRisk: comment.analysis.spamRisk as SpamRiskLevelDto,
            spamReason: comment.analysis.spamReason,
            keyTopics: comment.analysis.keyTopics,
            summary: comment.analysis.summary,
            analyzedAt: comment.analysis.analyzedAt.toISOString(),
          }
        : null,
    };
  }

  // ============================================================================
  // Analysis Jobs
  // ============================================================================

  async findActiveJobByDedupeKey(
    workspaceId: string,
    dedupeKey: string,
  ): Promise<CommentAnalysisJobDto | null> {
    const row = await this.db.commentAnalysisJob.findFirst({
      where: {
        workspaceId,
        dedupeKey,
        status: { in: [CommentAnalysisJobStatus.QUEUED, CommentAnalysisJobStatus.PROCESSING] },
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? this.mapJobDto(row) : null;
  }

  async createAnalysisJob(input: {
    workspaceId: string;
    channelId: string;
    videoId: string | null;
    dedupeKey: string;
    analysisVersion: number;
    forceReanalyze: boolean;
    totalComments: number;
  }): Promise<CommentAnalysisJobDto> {
    const row = await this.db.commentAnalysisJob.create({
      data: {
        workspaceId: input.workspaceId,
        channelId: input.channelId,
        videoId: input.videoId,
        dedupeKey: input.dedupeKey,
        status: CommentAnalysisJobStatus.QUEUED,
        analysisVersion: input.analysisVersion,
        forceReanalyze: input.forceReanalyze,
        totalComments: input.totalComments,
      },
    });
    return this.mapJobDto(row);
  }

  async updateAnalysisJob(
    jobId: string,
    data: Partial<{
      status: CommentAnalysisJobStatus;
      totalComments: number;
      processedComments: number;
      failedComments: number;
      queueJobId: string | null;
      errorCode: string | null;
      errorMessageSafe: string | null;
      startedAt: Date | null;
      completedAt: Date | null;
    }>,
  ): Promise<CommentAnalysisJobDto> {
    const row = await this.db.commentAnalysisJob.update({
      where: { id: jobId },
      data,
    });
    return this.mapJobDto(row);
  }

  async getAnalysisJobById(
    workspaceId: string,
    jobId: string,
  ): Promise<CommentAnalysisJobDto | null> {
    const row = await this.db.commentAnalysisJob.findFirst({
      where: { id: jobId, workspaceId },
    });
    return row ? this.mapJobDto(row) : null;
  }

  async getLatestAnalysisJob(
    workspaceId: string,
    channelId: string,
    videoId?: string,
  ): Promise<CommentAnalysisJobDto | null> {
    const row = await this.db.commentAnalysisJob.findFirst({
      where: {
        workspaceId,
        channelId,
        ...(videoId ? { videoId } : {}),
      },
      orderBy: { createdAt: 'desc' },
    });
    return row ? this.mapJobDto(row) : null;
  }

  private mapJobDto(row: {
    id: string;
    workspaceId: string;
    channelId: string;
    videoId: string | null;
    status: CommentAnalysisJobStatus;
    analysisVersion: number;
    forceReanalyze: boolean;
    totalComments: number;
    processedComments: number;
    failedComments: number;
    queueJobId: string | null;
    errorCode: string | null;
    errorMessageSafe: string | null;
    startedAt: Date | null;
    completedAt: Date | null;
    createdAt: Date;
    updatedAt: Date;
  }): CommentAnalysisJobDto {
    return {
      id: row.id,
      workspaceId: row.workspaceId,
      channelId: row.channelId,
      videoId: row.videoId,
      status: row.status,
      analysisVersion: row.analysisVersion,
      forceReanalyze: row.forceReanalyze,
      totalComments: row.totalComments,
      processedComments: row.processedComments,
      failedComments: row.failedComments,
      queueJobId: row.queueJobId,
      errorCode: row.errorCode,
      errorMessageSafe: row.errorMessageSafe,
      startedAt: row.startedAt ? row.startedAt.toISOString() : null,
      completedAt: row.completedAt ? row.completedAt.toISOString() : null,
      createdAt: row.createdAt.toISOString(),
      updatedAt: row.updatedAt.toISOString(),
    };
  }
}

export const commentsIntelligenceRepository = new CommentsIntelligenceRepository();
