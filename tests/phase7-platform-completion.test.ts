import request from 'supertest';
import { describe, expect, it } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { checkDatabaseHealth } from '../server/db/prisma.ts';
import { listRegisteredQueueNames } from '../server/redis/client.ts';
import { MODULE_REGISTRY } from '../src/config/modules.ts';
import {
  getPathForModule,
  resolveModuleFromPath,
  resolveStudioProjectIdFromPath,
} from '../src/config/routes.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';

describe('Phase 7 — Final Platform Completion (21/21 Modules) & Hardening Verification', () => {
  it('registers exactly 21 unique platform modules with 21/21 implemented and 0 planned', () => {
    const coreModules = MODULE_REGISTRY.filter((m) => m.id !== 'toolkit');
    expect(coreModules).toHaveLength(21);
    const uniqueIds = new Set(coreModules.map((m) => m.id));
    expect(uniqueIds.size).toBe(21);

    const planned = coreModules.filter((m) => m.status !== 'implemented');
    expect(planned).toHaveLength(0);

    const studio = MODULE_REGISTRY.find((m) => m.id === 'ai-content-studio');
    expect(studio?.status).toBe('implemented');
    expect(studio?.phase).toBe(7);
  });

  it('resolves canonical /studio/content routes, legacy /ai/studio alias, and deep-linked project IDs', () => {
    expect(getPathForModule('ai-content-studio')).toBe('/studio/content');
    expect(resolveModuleFromPath('/studio/content')).toBe('ai-content-studio');
    expect(resolveModuleFromPath('/studio/content/stp_abc')).toBe('ai-content-studio');
    expect(resolveModuleFromPath('/ai/studio')).toBe('ai-content-studio');
    expect(resolveModuleFromPath('/ai/studio/stp_xyz')).toBe('ai-content-studio');
    expect(resolveStudioProjectIdFromPath('/studio/content/stp_abc')).toBe('stp_abc');
    expect(resolveStudioProjectIdFromPath('/ai/studio/stp_xyz')).toBe('stp_xyz');
    expect(resolveStudioProjectIdFromPath('/studio/content')).toBeNull();
  });

  it('provides complete bilingual EN/AR translations for Phase 7 AI Content Studio', () => {
    for (const locale of ['en', 'ar'] as const) {
      const p7 = TRANSLATIONS[locale].phase7;
      expect(p7.pageTitle).toBeTruthy();
      expect(p7.externalPublishingDisabledBanner).toContain('EXTERNAL_PUBLISHING_DISABLED');
      expect(p7.tabs.brief).toBeTruthy();
      expect(p7.tabs.outline).toBeTruthy();
      expect(p7.tabs.script).toBeTruthy();
      expect(p7.tabs.hooks).toBeTruthy();
      expect(p7.tabs.titles).toBeTruthy();
      expect(p7.tabs.thumbnails).toBeTruthy();
      expect(p7.tabs.seo).toBeTruthy();
      expect(p7.tabs.assembly).toBeTruthy();
      expect(p7.tabs.sources).toBeTruthy();
      expect(p7.tabs.jobs).toBeTruthy();
      expect(p7.tabs.usage).toBeTruthy();
      expect(p7.status.IDEA).toBeTruthy();
      expect(p7.status.READY_FOR_PUBLISHING).toBeTruthy();
      expect(p7.status.ARCHIVED).toBeTruthy();
    }
  });

  it('removes internal filesystem storagePath from public /api/v1/health/ready and returns JSON 404 on unknown /api/* routes', async () => {
    const app = createApiApp({
      checkDb: async () => ({ ok: true, latencyMs: 1 }),
      checkRedis: async () => ({ ok: true, configured: true, latencyMs: 1 }),
    });

    const ready = await request(app).get('/api/v1/health/ready');
    expect(ready.status).toBe(200);
    expect(ready.body.data.media).toBeDefined();
    expect(ready.body.data.media).not.toHaveProperty('storagePath');
    expect(typeof ready.body.data.media.storageWritable).toBe('boolean');

    const missing = await request(app).get('/api/v1/non-existent-endpoint');
    expect(missing.status).toBe(404);
    expect(missing.headers['content-type']).toContain('application/json');
    expect(missing.body.error.code).toBe('API_ROUTE_NOT_FOUND');
  });

  it('sanitizes database health check error messages so raw Prisma details are never leaked', async () => {
    const prevUrl = process.env.DATABASE_URL;
    process.env.DATABASE_URL = 'postgresql://secret_user:secret_pass@db:5432/prod';
    try {
      const fakeClient = {
        $queryRaw: async () => {
          throw new Error('Can not reach postgresql://secret_user:secret_pass@db:5432/prod');
        },
      };
      const result = await checkDatabaseHealth(fakeClient as never);
      expect(result.ok).toBe(false);
      expect(result.error).toBe('Database connectivity check failed.');
      expect(result.error).not.toContain('secret_pass');
    } finally {
      if (prevUrl === undefined) delete process.env.DATABASE_URL;
      else process.env.DATABASE_URL = prevUrl;
    }
  });

  it('registers zero youtube-publish queue workers or producers anywhere in server runtime', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const serverDir = path.join(process.cwd(), 'server');
    const matches: string[] = [];
    const walk = (dir: string) => {
      for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
        const full = path.join(dir, entry.name);
        if (entry.isDirectory()) walk(full);
        else if (entry.name.endsWith('.ts')) {
          const text = fs.readFileSync(full, 'utf8');
          if (text.includes('YOUTUBE_PUBLISH') || text.includes('youtube-publish')) {
            matches.push(path.relative(process.cwd(), full));
          }
        }
      }
    };
    walk(serverDir);
    // Only the reserved constant declaration in server/redis/client.ts may mention it.
    expect(matches).toEqual(['server/redis/client.ts']);
    // Reserved queue names remain declared explicitly.
    expect(listRegisteredQueueNames()).toContain('youtube-publish');
  });
});
