import { describe, expect, it } from 'vitest';
import {
  assertValidPackageTransition,
  computePackageContentDigest,
  detectPackageChanges,
  PublishingLifecycleError,
} from '../server/publishing/lifecycle.ts';
import {
  assertPublishingPermission,
  hasPublishingPermission,
  PublishingPermissionError,
} from '../server/publishing/permissions.ts';
import {
  computeYouTubeTagsTotalLength,
  validateIanaTimezone,
  validatePublishingPackage,
} from '../server/publishing/validation.ts';
import { EXTERNAL_PUBLISHING_DISABLED_CODE } from '../server/publishing/guard.ts';

describe('Phase 6 — Lifecycle State Machine, RBAC & Validation', () => {
  it('enforces explicit state transitions and forbids invalid jumps', () => {
    expect(() => assertValidPackageTransition('DRAFT', 'IN_REVIEW')).not.toThrow();
    expect(() => assertValidPackageTransition('IN_REVIEW', 'APPROVED')).not.toThrow();
    expect(() => assertValidPackageTransition('APPROVED', 'SCHEDULED')).not.toThrow();
    expect(() => assertValidPackageTransition('DRAFT', 'APPROVED')).toThrow(PublishingLifecycleError);
    expect(() => assertValidPackageTransition('CANCELLED', 'READY_TO_PUBLISH')).toThrow(
      PublishingLifecycleError,
    );
  });

  it('distinguishes substantive edits from non-substantive edits and computes canonical SHA-256 digests', () => {
    const base = {
      contentType: 'VIDEO',
      title: 'Episode 1',
      description: 'Original description',
      tags: ['alpha', 'beta'],
      visibility: 'PRIVATE',
      categoryId: '28',
      language: 'en',
      targetChannelId: 'ch_1',
      sourceYouTubeVideoId: null,
      draftId: null,
      draftVersionRef: null,
      scriptDraftId: null,
      scriptDraftVersionRef: null,
      videoAssetId: 'vid_1',
      thumbnailAssetId: null,
      chapterDraftId: null,
      chapterDraftVersionRef: null,
      shortsCandidateId: null,
      shortsCandidateVersion: null,
      includeChapters: false,
      internalNotes: 'initial note',
    };

    const noteOnly = detectPackageChanges(base, { ...base, internalNotes: 'updated note' });
    expect(noteOnly.isSubstantiveChange).toBe(false);
    expect(computePackageContentDigest(base)).toBe(
      computePackageContentDigest({ ...base, internalNotes: 'updated note' }),
    );

    const titleChanged = detectPackageChanges(base, { ...base, title: 'Episode 1 Updated' });
    expect(titleChanged.isSubstantiveChange).toBe(true);
    expect(titleChanged.substantiveFields).toContain('title');
    expect(computePackageContentDigest(base)).not.toBe(
      computePackageContentDigest({ ...base, title: 'Episode 1 Updated' }),
    );
  });

  it('enforces fail-closed RBAC with zero fallbacks for missing or unknown roles', () => {
    expect(hasPublishingPermission('OWNER', 'approval:approve')).toBe(true);
    expect(hasPublishingPermission('ADMIN', 'package:delete')).toBe(true);
    expect(hasPublishingPermission('EDITOR', 'package:edit')).toBe(true);
    expect(hasPublishingPermission('EDITOR', 'approval:approve')).toBe(false);
    expect(hasPublishingPermission('APPROVER', 'approval:approve')).toBe(true);
    expect(hasPublishingPermission('APPROVER', 'package:edit')).toBe(false);
    expect(hasPublishingPermission('VIEWER', 'package:read')).toBe(true);
    expect(hasPublishingPermission('VIEWER', 'package:create')).toBe(false);
    expect(hasPublishingPermission(undefined, 'package:read')).toBe(false);
    expect(() => assertPublishingPermission('UNKNOWN_ROLE', 'package:read')).toThrow(
      PublishingPermissionError,
    );
  });

  it('validates YouTube title, description bytes, tags, thumbnail mime, chapters, Shorts, and approval', () => {
    expect(validateIanaTimezone('Africa/Cairo')).toBe(true);
    expect(validateIanaTimezone('Invalid/Zone')).toBe(false);
    expect(computeYouTubeTagsTotalLength(['two words', 'tag'])).toBe(15);

    const validResult = validatePublishingPackage(
      {
        id: 'pkg_1',
        contentType: 'VIDEO',
        version: 2,
        title: 'Clean Valid Title',
        description: 'Helpful grounded description.',
        tags: ['tutorial', 'studio'],
        visibility: 'PRIVATE',
        targetChannelId: 'ch_1',
        sourceYouTubeVideoId: null,
        videoAssetId: 'vid_1',
        thumbnailAssetId: 'th_1',
        chapterDraftId: 'chp_1',
        shortsCandidateId: null,
        includeChapters: true,
        contentDigest: 'digest_v2',
        approvedVersion: 2,
        approvedDigest: 'digest_v2',
        approvalInvalidatedAt: null,
      },
      {
        targetChannel: { id: 'ch_1', youtubeChannelId: 'UC123', title: 'My Channel', connectionStatus: 'CONNECTED' },
        videoAsset: {
          id: 'vid_1',
          title: 'Master',
          status: 'COMPLETED',
          mimeType: 'video/mp4',
          durationSec: 120,
          width: 1920,
          height: 1080,
          aspectRatio: '16:9',
        },
        thumbnailAsset: { id: 'th_1', title: 'Thumb', status: 'COMPLETED', mimeType: 'image/png' },
        chapterDraft: {
          id: 'chp_1',
          title: 'Chapters',
          status: 'APPROVED',
          version: 1,
          youtubeVideoId: null,
          videoDurationSec: 120,
          items: [
            { startSec: 0, title: 'Intro' },
            { startSec: 30, title: 'Core' },
            { startSec: 70, title: 'Outro' },
          ],
        },
        shortsCandidate: null,
      },
    );
    expect(validResult.overallStatus).toBe('READY');
    expect(validResult.checks.find((c) => c.checkId === 'external_publishing_guard')?.explanation).toContain(
      EXTERNAL_PUBLISHING_DISABLED_CODE,
    );

    // Invalid Short: landscape + >180s
    const badShort = validatePublishingPackage(
      {
        id: 'pkg_2',
        contentType: 'SHORT',
        version: 1,
        title: 'Oversized Short',
        description: 'desc',
        tags: [],
        visibility: 'PRIVATE',
        targetChannelId: null,
        sourceYouTubeVideoId: null,
        videoAssetId: 'vid_bad',
        thumbnailAssetId: null,
        chapterDraftId: null,
        shortsCandidateId: null,
        includeChapters: false,
        contentDigest: 'd1',
        approvedVersion: 1,
        approvedDigest: 'd1',
        approvalInvalidatedAt: null,
      },
      {
        targetChannel: null,
        videoAsset: {
          id: 'vid_bad',
          title: 'Long Horizontal',
          status: 'COMPLETED',
          mimeType: 'video/mp4',
          durationSec: 250,
          width: 1920,
          height: 1080,
          aspectRatio: '16:9',
        },
        thumbnailAsset: null,
        chapterDraft: null,
        shortsCandidate: null,
      },
    );
    expect(badShort.overallStatus).toBe('BLOCKED');
    expect(badShort.checks.find((c) => c.checkId === 'shorts_constraints')?.status).toBe('INVALID');

    // Never READY when video asset is missing
    const missingMedia = validatePublishingPackage(
      {
        id: 'pkg_3',
        contentType: 'VIDEO',
        version: 1,
        title: 'Draft Without Media',
        description: 'desc',
        tags: [],
        visibility: 'PRIVATE',
        targetChannelId: null,
        sourceYouTubeVideoId: null,
        videoAssetId: null,
        thumbnailAssetId: null,
        chapterDraftId: null,
        shortsCandidateId: null,
        includeChapters: false,
        contentDigest: 'd1',
        approvedVersion: 1,
        approvedDigest: 'd1',
        approvalInvalidatedAt: null,
      },
      {
        targetChannel: null,
        videoAsset: null,
        thumbnailAsset: null,
        chapterDraft: null,
        shortsCandidate: null,
      },
    );
    expect(missingMedia.overallStatus).not.toBe('READY');
    expect(missingMedia.overallStatus).toBe('UNAVAILABLE');
  });
});
