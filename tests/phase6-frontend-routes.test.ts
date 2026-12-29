import { describe, expect, it } from 'vitest';
import { MODULE_REGISTRY } from '../src/config/modules.ts';
import { resolveModuleFromPath, resolvePhase6TargetFromPath } from '../src/config/routes.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';

describe('Phase 6 — Frontend Routes, Module Registry & Bilingual Safety Notices', () => {
  it('marks Phase 6 modules (11, 16, 17) as implemented with 21 total implemented modules through Phase 7', () => {
    const implemented = MODULE_REGISTRY.filter(
      (m) => m.id !== 'toolkit' && m.status === 'implemented',
    );
    expect(implemented).toHaveLength(21);

    for (const id of ['content-calendar', 'publishing-workflow', 'approval-management']) {
      const mod = MODULE_REGISTRY.find((m) => m.id === id);
      expect(mod).toBeDefined();
      expect(mod?.status).toBe('implemented');
      expect(mod?.phase).toBe(6);
    }
  });

  it('resolves legacy /governance/* & /production/calendar routes plus all /publishing/* deep links', () => {
    expect(resolveModuleFromPath('/production/calendar')).toBe('content-calendar');
    expect(resolveModuleFromPath('/governance/publishing')).toBe('publishing-workflow');
    expect(resolveModuleFromPath('/governance/approvals')).toBe('approval-management');

    expect(resolveModuleFromPath('/publishing')).toBe('publishing-workflow');
    expect(resolveModuleFromPath('/publishing/packages')).toBe('publishing-workflow');
    expect(resolveModuleFromPath('/publishing/packages/pkg_1')).toBe('publishing-workflow');
    expect(resolveModuleFromPath('/publishing/approvals')).toBe('approval-management');
    expect(resolveModuleFromPath('/publishing/approvals/pkg_2')).toBe('approval-management');
    expect(resolveModuleFromPath('/publishing/calendar')).toBe('content-calendar');
    expect(resolveModuleFromPath('/publishing/preflight/pkg_3')).toBe('publishing-workflow');

    expect(resolvePhase6TargetFromPath('/publishing/packages/pkg_1')).toEqual({
      packageId: 'pkg_1',
      openPreflight: false,
    });
    expect(resolvePhase6TargetFromPath('/publishing/preflight/pkg_3')).toEqual({
      packageId: 'pkg_3',
      openPreflight: true,
    });
  });

  it('provides matching EN and AR Phase 6 dictionaries with explicit disabled-publishing notices', () => {
    expect(TRANSLATIONS.en.phase6.disabledBannerTitle).toContain('disabled');
    expect(TRANSLATIONS.en.phase6.internalScheduleNotice).toContain('Internal schedule only');
    expect(TRANSLATIONS.ar.phase6.disabledBannerTitle).toContain('معطّل');
    expect(TRANSLATIONS.ar.phase6.internalScheduleNotice).toContain('جدولة داخلية');

    for (const section of ['workspace', 'approvals', 'calendar'] as const) {
      const enKeys = Object.keys(TRANSLATIONS.en.phase6[section]);
      const arKeys = Object.keys(TRANSLATIONS.ar.phase6[section]);
      expect(arKeys).toEqual(enKeys);
    }
  });
});
