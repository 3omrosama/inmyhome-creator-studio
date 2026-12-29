import { describe, expect, it } from 'vitest';
import { MODULE_REGISTRY } from '../src/config/modules.ts';
import {
  resolveModuleFromPath,
  resolvePhase5TargetFromPath,
} from '../src/config/routes.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';

describe('Phase 5 — Frontend Routes, Module Registry & Bilingual i18n', () => {
  it('marks Phase 5 modules (13, 14, 15) as implemented with 21 total implemented modules through Phase 7', () => {
    const implemented = MODULE_REGISTRY.filter(
      (m) => m.id !== 'toolkit' && m.status === 'implemented',
    );
    expect(implemented).toHaveLength(21);

    const p5Ids = ['video-processing', 'shorts-discovery', 'chapters-generator'];
    for (const id of p5Ids) {
      const mod = MODULE_REGISTRY.find((m) => m.id === id);
      expect(mod).toBeDefined();
      expect(mod?.status).toBe('implemented');
      expect(mod?.phase).toBe(5);
    }
  });

  it('resolves both legacy /production/* routes and Phase 5 /media/* & /studio/* deep-link routes', () => {
    expect(resolveModuleFromPath('/production/video-processing')).toBe('video-processing');
    expect(resolveModuleFromPath('/production/shorts')).toBe('shorts-discovery');
    expect(resolveModuleFromPath('/production/chapters')).toBe('chapters-generator');

    expect(resolveModuleFromPath('/media')).toBe('video-processing');
    expect(resolveModuleFromPath('/media/processing')).toBe('video-processing');
    expect(resolveModuleFromPath('/media/assets/asset_123')).toBe('video-processing');

    expect(resolveModuleFromPath('/studio/chapters')).toBe('chapters-generator');
    expect(resolveModuleFromPath('/studio/chapters/vid_456')).toBe('chapters-generator');
    expect(resolveModuleFromPath('/studio/shorts')).toBe('shorts-discovery');
    expect(resolveModuleFromPath('/studio/shorts/vid_789')).toBe('shorts-discovery');

    expect(resolvePhase5TargetFromPath('/media/assets/asset_123')).toEqual({
      mediaAssetId: 'asset_123',
      mediaTab: 'library',
      chaptersVideoId: null,
      shortsVideoId: null,
    });
    expect(resolvePhase5TargetFromPath('/media/processing')).toEqual({
      mediaAssetId: null,
      mediaTab: 'jobs',
      chaptersVideoId: null,
      shortsVideoId: null,
    });
    expect(resolvePhase5TargetFromPath('/studio/chapters/vid_456')).toEqual({
      mediaAssetId: null,
      mediaTab: 'library',
      chaptersVideoId: 'vid_456',
      shortsVideoId: null,
    });
    expect(resolvePhase5TargetFromPath('/studio/shorts/vid_789')).toEqual({
      mediaAssetId: null,
      mediaTab: 'library',
      chaptersVideoId: null,
      shortsVideoId: 'vid_789',
    });
  });

  it('provides complete English and Arabic translation dictionaries for Phase 5', () => {
    const sections = ['media', 'chapters', 'shorts'] as const;
    for (const sec of sections) {
      const enObj = TRANSLATIONS.en.phase5[sec] as Record<string, string>;
      const arObj = TRANSLATIONS.ar.phase5[sec] as Record<string, string>;
      const enKeys = Object.keys(enObj);
      const arKeys = Object.keys(arObj);
      expect(enKeys.length).toBeGreaterThan(10);
      expect(arKeys).toEqual(enKeys);
      for (const key of enKeys) {
        expect(enObj[key].trim().length).toBeGreaterThan(0);
        expect(arObj[key].trim().length).toBeGreaterThan(0);
      }
    }
  });
});
