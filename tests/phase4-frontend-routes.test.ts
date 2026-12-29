import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODULE_REGISTRY } from '../src/config/modules.ts';
import {
  extractNestedIdFromPath,
  getPathForModule,
  resolveAnalyticsSubViewFromPath,
  resolveModuleFromPath,
} from '../src/config/routes.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';

const ROOT = path.resolve(process.cwd());

describe('Phase 4 — Frontend Routes, Bilingual i18n & Module Registry Integrity', () => {
  it('resolves all Phase 4 canonical routes, nested IDs, and legacy Phase 2 aliases cleanly', () => {
    expect(getPathForModule('channel-analytics')).toBe('/analytics/overview');
    expect(getPathForModule('audience-retention')).toBe('/analytics/retention');
    expect(getPathForModule('comments-intelligence')).toBe('/intelligence/comments');
    expect(getPathForModule('competitor-intelligence')).toBe('/intelligence/competitors');

    expect(resolveModuleFromPath('/analytics/overview')).toBe('channel-analytics');
    expect(resolveModuleFromPath('/analytics')).toBe('channel-analytics');
    expect(resolveModuleFromPath('/analytics/videos')).toBe('channel-analytics');
    expect(resolveModuleFromPath('/analytics/videos/vid_123')).toBe('channel-analytics');
    expect(resolveModuleFromPath('/analytics/retention')).toBe('audience-retention');
    expect(resolveModuleFromPath('/analytics/retention/vid_123')).toBe('audience-retention');
    expect(resolveModuleFromPath('/intelligence/comments')).toBe('comments-intelligence');
    expect(resolveModuleFromPath('/comments')).toBe('comments-intelligence');
    expect(resolveModuleFromPath('/intelligence/competitors')).toBe('competitor-intelligence');
    expect(resolveModuleFromPath('/intelligence/competitors/comp_456')).toBe(
      'competitor-intelligence',
    );

    expect(resolveAnalyticsSubViewFromPath('/analytics/overview')).toEqual({
      subView: 'overview',
      videoId: null,
    });
    expect(resolveAnalyticsSubViewFromPath('/analytics/videos')).toEqual({
      subView: 'videos',
      videoId: null,
    });
    expect(resolveAnalyticsSubViewFromPath('/analytics/videos/vid_abc')).toEqual({
      subView: 'video-detail',
      videoId: 'vid_abc',
    });
    expect(extractNestedIdFromPath('/intelligence/competitors/comp_456', '/intelligence/competitors')).toBe(
      'comp_456',
    );
  });

  it('marks Audience Retention and Competitor Intelligence as implemented (21 total implemented modules through Phase 7)', () => {
    const retention = MODULE_REGISTRY.find((m) => m.id === 'audience-retention');
    const competitors = MODULE_REGISTRY.find((m) => m.id === 'competitor-intelligence');
    expect(retention?.status).toBe('implemented');
    expect(competitors?.status).toBe('implemented');

    const implementedCount = MODULE_REGISTRY.filter(
      (m) => m.id !== 'toolkit' && m.status === 'implemented',
    ).length;
    expect(implementedCount).toBe(21);
  });

  it('provides complete English and Arabic Phase 4 translations and preserves strict read-only Comments UI', () => {
    for (const locale of ['en', 'ar'] as const) {
      const p4 = TRANSLATIONS[locale].phase4;
      expect(p4.analytics.tabOverview).toBeTruthy();
      expect(p4.retention.ownerOnlyNotice).toBeTruthy();
      expect(p4.commentsIntel.readOnlyBannerBody).toBeTruthy();
      expect(p4.competitors.publicOnlyBannerBody).toBeTruthy();
      expect(p4.competitors.hiddenSubscribers).toBeTruthy();
    }

    const commentsViewSrc = fs.readFileSync(path.join(ROOT, 'src/views/CommentsView.tsx'), 'utf8');
    expect(commentsViewSrc).toContain('readOnlyBannerTitle');
    expect(commentsViewSrc).not.toContain('/reply');
    expect(commentsViewSrc).not.toContain('/moderate');
    expect(commentsViewSrc).not.toContain("method: 'DELETE'");
  });
});
