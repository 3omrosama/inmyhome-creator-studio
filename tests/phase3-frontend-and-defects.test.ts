import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { MODULE_REGISTRY } from '../src/config/modules.ts';
import {
  extractNestedIdFromPath,
  getPathForModule,
  MODULE_PATHS,
  resolveModuleFromPath,
} from '../src/config/routes.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';

const ROOT = path.resolve(process.cwd());

describe('Phase 3 — Frontend Canonical Routing, i18n & Phase 2 UI Defect Fixes', () => {
  it('maps every Phase 3 and existing module to canonical URLs and resolves deep links cleanly', () => {
    expect(getPathForModule('script-writer')).toBe('/ai/script-writer');
    expect(getPathForModule('hook-generator')).toBe('/ai/hook-lab');
    expect(getPathForModule('title-thumbnail')).toBe('/ai/title-thumbnail');
    expect(getPathForModule('seo-assistant')).toBe('/ai/seo-studio');
    expect(getPathForModule('ai-history')).toBe('/ai/history');
    expect(getPathForModule('draft-library')).toBe('/content/drafts');
    expect(getPathForModule('youtube-accounts')).toBe('/youtube');

    expect(resolveModuleFromPath('/ai/script-writer')).toBe('script-writer');
    expect(resolveModuleFromPath('/ai/hook-lab')).toBe('hook-generator');
    expect(resolveModuleFromPath('/ai/title-thumbnail')).toBe('title-thumbnail');
    expect(resolveModuleFromPath('/ai/seo-studio')).toBe('seo-assistant');
    expect(resolveModuleFromPath('/ai/history')).toBe('ai-history');
    expect(resolveModuleFromPath('/content/drafts')).toBe('draft-library');
    expect(resolveModuleFromPath('/content/drafts/draft_abc123')).toBe('draft-library');
    expect(resolveModuleFromPath('/ai/script-writer/draft_xyz789')).toBe('script-writer');
    expect(resolveModuleFromPath('/unknown/route')).toBe('dashboard');

    expect(extractNestedIdFromPath('/content/drafts/draft_abc123', '/content/drafts')).toBe(
      'draft_abc123',
    );
    expect(extractNestedIdFromPath('/content/drafts', '/content/drafts')).toBeNull();

    // Every registered module has both a canonical path and EN/AR translations
    for (const mod of MODULE_REGISTRY) {
      expect(MODULE_PATHS[mod.id]).toBeTruthy();
      expect(TRANSLATIONS.en.modules[mod.id].title).toBeTruthy();
      expect(TRANSLATIONS.ar.modules[mod.id].title).toBeTruthy();
    }
  });

  it('provides full Arabic & English translations for all YouTube enums and Phase 3 views', () => {
    for (const locale of ['en', 'ar'] as const) {
      const yt = TRANSLATIONS[locale].youtube;
      expect(yt.noChannelsForVideos).toBeTruthy();
      expect(yt.quotaConsumedPctLabel).toBeTruthy();
      expect(yt.quotaCapOfPoolLabel).toBeTruthy();
      expect(yt.quotaUnitsLeftBeforeStop).toBeTruthy();

      for (const k of ['CHANNEL_SYNC', 'VIDEO_SYNC', 'ANALYTICS_SYNC', 'COMMENTS_SYNC']) {
        expect(yt.syncTypes[k]).toBeTruthy();
        expect(yt.syncTypes[k]).not.toBe(k);
      }
      for (const k of ['INITIAL', 'INCREMENTAL', 'MANUAL']) {
        expect(yt.syncModes[k]).toBeTruthy();
        expect(yt.syncModes[k]).not.toBe(k);
      }
      for (const k of ['QUEUED', 'PROCESSING', 'COMPLETED', 'FAILED', 'DEFERRED_QUOTA', 'CANCELLED']) {
        expect(yt.syncStatuses[k]).toBeTruthy();
        expect(yt.syncStatuses[k]).not.toBe(k);
      }
      for (const k of ['AVAILABLE', 'UNAVAILABLE', 'DELETED']) {
        expect(yt.availabilityStatuses[k]).toBeTruthy();
        expect(yt.availabilityStatuses[k]).not.toBe(k);
      }
      for (const k of ['CONNECTED', 'DISCONNECTED', 'TOKEN_EXPIRED', 'REVOKED']) {
        expect(yt.connectionStatuses[k]).toBeTruthy();
        expect(yt.connectionStatuses[k]).not.toBe(k);
      }
    }
  });

  it('verifies Defect 1 fix: BidiCounter isolates ratio counters in <bdi dir="ltr"> for Arabic RTL', () => {
    const bidiSrc = fs.readFileSync(path.join(ROOT, 'src/components/BidiCounter.tsx'), 'utf8');
    expect(bidiSrc).toContain('<bdi dir="ltr"');
    expect(bidiSrc).toContain('[unicode-bidi:isolate]');

    const dashboardSrc = fs.readFileSync(path.join(ROOT, 'src/views/DashboardView.tsx'), 'utf8');
    expect(dashboardSrc).toContain('BidiCounter');
    expect(dashboardSrc).toContain('current={data.phase.currentPhase}');
    expect(dashboardSrc).toContain('current={data.phase.implementedModulesCount}');
    expect(dashboardSrc).toContain('current={data.ai.activeConfiguredProviders}');

    const ytSrc = fs.readFileSync(path.join(ROOT, 'src/views/YouTubeWorkspaceView.tsx'), 'utf8');
    expect(ytSrc).toContain('BidiCounter');
    expect(ytSrc).toContain('current={fmtNum(quota.usedUnits)}');
  });

  it('verifies Defect 2 fix: YouTube env variable rows have generous separation without cramped 3-col touching', () => {
    const dashboardSrc = fs.readFileSync(path.join(ROOT, 'src/views/DashboardView.tsx'), 'utf8');
    expect(dashboardSrc).not.toContain('grid-cols-1 sm:grid-cols-3 gap-3 text-xs');
    expect(dashboardSrc).toContain('gap-x-4 gap-y-1');
    expect(dashboardSrc).toContain('dir="ltr"');

    const ytSrc = fs.readFileSync(path.join(ROOT, 'src/views/YouTubeWorkspaceView.tsx'), 'utf8');
    expect(ytSrc).not.toContain('font-mono pt-1 flex flex-wrap gap-4');
    expect(ytSrc).toContain('gap-x-3 gap-y-1');
  });

  it('verifies Defect 3 fix: Quota Monitor separates Consumed Today % from Safety Hard-Stop Cap % and Remaining units', () => {
    const ytSrc = fs.readFileSync(path.join(ROOT, 'src/views/YouTubeWorkspaceView.tsx'), 'utf8');
    expect(ytSrc).toContain('yt.quotaConsumedPctLabel');
    expect(ytSrc).toContain('yt.quotaCapOfPoolLabel');
    expect(ytSrc).toContain('yt.quotaUnitsLeftBeforeStop');
    expect(ytSrc).not.toContain('{quota.hardStopPct}% · {yt.quotaRemaining}');
  });

  it('verifies Defect 4 fix: Sync Center & Video enums translated, empty-channel Videos prompt used, and real URL routing wired', () => {
    const ytSrc = fs.readFileSync(path.join(ROOT, 'src/views/YouTubeWorkspaceView.tsx'), 'utf8');
    expect(ytSrc).toContain('channels.length === 0 ? yt.noChannelsForVideos : yt.noVideosYet');
    expect(ytSrc).toContain('yt.syncTypes[job.syncType]');
    expect(ytSrc).toContain('yt.syncModes[job.mode]');
    expect(ytSrc).toContain('yt.syncStatuses[job.status]');
    expect(ytSrc).toContain('yt.availabilityStatuses[v.availabilityStatus]');
    expect(ytSrc).toContain('yt.connectionStatuses[ch.connectionStatus]');
    expect(ytSrc).not.toContain('<option value="CHANNEL_SYNC">CHANNEL_SYNC</option>');
    expect(ytSrc).not.toContain('<option value="INCREMENTAL">INCREMENTAL</option>');
    expect(ytSrc).not.toContain('<option value="AVAILABLE">AVAILABLE</option>');

    const sidebarSrc = fs.readFileSync(path.join(ROOT, 'src/components/Sidebar.tsx'), 'utf8');
    expect(sidebarSrc).toContain('getPathForModule(mod.id)');
    expect(sidebarSrc).toContain('<a');
    expect(sidebarSrc).toContain('href={href}');

    const appSrc = fs.readFileSync(path.join(ROOT, 'src/App.tsx'), 'utf8');
    expect(appSrc).toContain('window.history.pushState');
    expect(appSrc).toContain("window.addEventListener('popstate'");
    expect(appSrc).toContain('resolveModuleFromPath');
  });
});
