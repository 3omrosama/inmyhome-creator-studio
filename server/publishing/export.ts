import type {
  PublishingExportFormatDto,
  PublishingExportResultDto,
  PublishingPackageDto,
  PublishingPreflightRunDto,
  PublishingScheduleDto,
} from '../types.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE, INTERNAL_SCHEDULE_ONLY_NOTICE } from './guard.ts';

function sanitizeFilenameSlug(title: string): string {
  const slug = title
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return slug || 'publishing-package';
}

/**
 * Generates safe, self-contained local handoff exports (JSON, Markdown, plain text).
 * Never exposes secrets, tokens, cookies, internal credentials, or private server filesystem paths.
 */
export function buildPublishingPackageExport(input: {
  pkg: PublishingPackageDto;
  format: PublishingExportFormatDto;
  latestPreflight: PublishingPreflightRunDto | null;
  activeSchedule: PublishingScheduleDto | null;
  chaptersFormattedText?: string | null;
  now?: Date;
}): PublishingExportResultDto {
  const { pkg, format, latestPreflight, activeSchedule, chaptersFormattedText } = input;
  const exportedAt = (input.now ?? new Date()).toISOString();
  const slug = sanitizeFilenameSlug(pkg.title);
  const approvalState = pkg.hasValidApproval
    ? `APPROVED (v${pkg.approvedVersion})`
    : pkg.isApprovalStale
      ? `STALE_APPROVAL (approved v${pkg.approvedVersion}, current v${pkg.version})`
      : 'NOT_APPROVED';
  const readinessState = latestPreflight
    ? `${latestPreflight.overallStatus}${latestPreflight.isStale ? ' (STALE)' : ''} (evaluated v${latestPreflight.packageVersion})`
    : 'NOT_EVALUATED';

  if (format === 'json') {
    const safePayload = {
      schemaVersion: 'phase6.v1',
      exportedAt,
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
      externalPublishingNotice:
        'External YouTube publishing is intentionally disabled. This export is for local review and manual handoff only.',
      package: {
        id: pkg.id,
        contentType: pkg.contentType,
        status: pkg.status,
        version: pkg.version,
        contentDigest: pkg.contentDigest,
        title: pkg.title,
        description: pkg.description,
        tags: pkg.tags,
        visibility: pkg.visibility,
        categoryId: pkg.categoryId,
        language: pkg.language,
        includeChapters: pkg.includeChapters,
        chaptersText: pkg.includeChapters ? chaptersFormattedText ?? null : null,
        timezone: pkg.timezone,
        intendedPublishAt: pkg.intendedPublishAt,
      },
      references: pkg.references
        ? {
            targetChannel: pkg.references.targetChannel
              ? {
                  youtubeChannelId: pkg.references.targetChannel.youtubeChannelId,
                  title: pkg.references.targetChannel.title,
                  connectionStatus: pkg.references.targetChannel.connectionStatus,
                }
              : null,
            draft: pkg.references.draft
              ? {
                  id: pkg.references.draft.id,
                  title: pkg.references.draft.title,
                  version: pkg.draftVersionRef ?? pkg.references.draft.currentVersionNumber,
                }
              : null,
            scriptDraft: pkg.references.scriptDraft
              ? {
                  id: pkg.references.scriptDraft.id,
                  title: pkg.references.scriptDraft.title,
                  version: pkg.scriptDraftVersionRef ?? pkg.references.scriptDraft.currentVersionNumber,
                }
              : null,
            videoAsset: pkg.references.videoAsset
              ? {
                  id: pkg.references.videoAsset.id,
                  title: pkg.references.videoAsset.title,
                  mimeType: pkg.references.videoAsset.mimeType,
                  status: pkg.references.videoAsset.status,
                  durationSec: pkg.references.videoAsset.durationSec,
                  aspectRatio: pkg.references.videoAsset.aspectRatio,
                }
              : null,
            thumbnailAsset: pkg.references.thumbnailAsset
              ? {
                  id: pkg.references.thumbnailAsset.id,
                  title: pkg.references.thumbnailAsset.title,
                  mimeType: pkg.references.thumbnailAsset.mimeType,
                  status: pkg.references.thumbnailAsset.status,
                }
              : null,
            chapterDraft: pkg.references.chapterDraft
              ? {
                  id: pkg.references.chapterDraft.id,
                  title: pkg.references.chapterDraft.title,
                  status: pkg.references.chapterDraft.status,
                  version: pkg.chapterDraftVersionRef ?? pkg.references.chapterDraft.version,
                  itemCount: pkg.references.chapterDraft.itemCount,
                }
              : null,
            shortsCandidate: pkg.references.shortsCandidate
              ? {
                  id: pkg.references.shortsCandidate.id,
                  title: pkg.references.shortsCandidate.title,
                  durationSec: pkg.references.shortsCandidate.durationSec,
                  aspectRatio: pkg.references.shortsCandidate.aspectRatio,
                  version: pkg.shortsCandidateVersion ?? pkg.references.shortsCandidate.version,
                }
              : null,
          }
        : null,
      approval: {
        hasValidApproval: pkg.hasValidApproval,
        isApprovalStale: pkg.isApprovalStale,
        approvedVersion: pkg.approvedVersion,
        stateLabel: approvalState,
      },
      schedule: activeSchedule
        ? {
            internalOnly: true,
            notice: INTERNAL_SCHEDULE_ONLY_NOTICE,
            scheduledAtUtc: activeSchedule.scheduledAtUtc,
            scheduledAtLocal: activeSchedule.scheduledAtLocal,
            timezone: activeSchedule.timezone,
            status: activeSchedule.status,
          }
        : null,
      preflight: latestPreflight
        ? {
            overallStatus: latestPreflight.overallStatus,
            packageVersion: latestPreflight.packageVersion,
            isStale: latestPreflight.isStale,
            checkedAt: latestPreflight.checkedAt,
            summaryMessage: latestPreflight.summaryMessage,
            checks: latestPreflight.checks.map((c) => ({
              checkId: c.checkId,
              status: c.status,
              blocking: c.blocking,
              label: c.label,
              explanation: c.explanation,
            })),
          }
        : null,
    };

    return {
      packageId: pkg.id,
      packageVersion: pkg.version,
      format: 'json',
      filename: `${slug}-v${pkg.version}.json`,
      mimeType: 'application/json; charset=utf-8',
      exportedAt,
      content: JSON.stringify(safePayload, null, 2),
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
    };
  }

  if (format === 'markdown') {
    const lines = [
      `# ${pkg.title}`,
      '',
      `> **External Publishing Status:** \`${EXTERNAL_PUBLISHING_DISABLED_CODE}\` — Manual handoff export only. No external YouTube upload has occurred.`,
      '',
      `- **Package ID:** \`${pkg.id}\``,
      `- **Version:** v${pkg.version}`,
      `- **Content Type:** ${pkg.contentType}`,
      `- **Workflow Status:** ${pkg.status}`,
      `- **Approval State:** ${approvalState}`,
      `- **Preflight Readiness:** ${readinessState}`,
      `- **Visibility Preference:** ${pkg.visibility}`,
      `- **Language:** ${pkg.language}`,
      `- **Target Channel:** ${pkg.references?.targetChannel?.title ?? 'Unassigned'}`,
      `- **Internal Schedule:** ${
        activeSchedule
          ? `${activeSchedule.scheduledAtLocal} (${activeSchedule.timezone}) — ${INTERNAL_SCHEDULE_ONLY_NOTICE}`
          : 'Not scheduled'
      }`,
      '',
      '## Description',
      '',
      pkg.description || '_(empty)_',
      '',
      '## Tags',
      '',
      pkg.tags.length > 0 ? pkg.tags.join(', ') : '_(none)_',
    ];

    if (pkg.includeChapters && chaptersFormattedText) {
      lines.push('', '## Chapters', '', '```text', chaptersFormattedText, '```');
    }

    if (latestPreflight) {
      lines.push('', '## Preflight Checks', '');
      for (const check of latestPreflight.checks) {
        lines.push(`- **[${check.status}]** ${check.label}: ${check.explanation}`);
      }
    }

    lines.push('', `---`, `Exported at ${exportedAt}`);

    return {
      packageId: pkg.id,
      packageVersion: pkg.version,
      format: 'markdown',
      filename: `${slug}-v${pkg.version}.md`,
      mimeType: 'text/markdown; charset=utf-8',
      exportedAt,
      content: lines.join('\n'),
      externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
    };
  }

  const textLines = [
    `TITLE: ${pkg.title}`,
    `PACKAGE_ID: ${pkg.id}`,
    `VERSION: v${pkg.version}`,
    `TYPE: ${pkg.contentType}`,
    `STATUS: ${pkg.status}`,
    `APPROVAL: ${approvalState}`,
    `READINESS: ${readinessState}`,
    `VISIBILITY: ${pkg.visibility}`,
    `LANGUAGE: ${pkg.language}`,
    `TARGET_CHANNEL: ${pkg.references?.targetChannel?.title ?? 'Unassigned'}`,
    `EXTERNAL_PUBLISHING: ${EXTERNAL_PUBLISHING_DISABLED_CODE}`,
    activeSchedule
      ? `INTERNAL_SCHEDULE: ${activeSchedule.scheduledAtLocal} (${activeSchedule.timezone}) [${INTERNAL_SCHEDULE_ONLY_NOTICE}]`
      : 'INTERNAL_SCHEDULE: Not scheduled',
    '',
    '--- DESCRIPTION ---',
    pkg.description || '(empty)',
    '',
    '--- TAGS ---',
    pkg.tags.length > 0 ? pkg.tags.join(', ') : '(none)',
  ];

  if (pkg.includeChapters && chaptersFormattedText) {
    textLines.push('', '--- CHAPTERS ---', chaptersFormattedText);
  }

  textLines.push('', `EXPORTED_AT: ${exportedAt}`);

  return {
    packageId: pkg.id,
    packageVersion: pkg.version,
    format: 'text',
    filename: `${slug}-v${pkg.version}.txt`,
    mimeType: 'text/plain; charset=utf-8',
    exportedAt,
    content: textLines.join('\n'),
    externalPublishingState: EXTERNAL_PUBLISHING_DISABLED_CODE,
  };
}
