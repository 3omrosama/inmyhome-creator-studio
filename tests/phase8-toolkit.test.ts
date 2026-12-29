import { EventEmitter } from 'node:events';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { ChildProcess, spawn } from 'node:child_process';
import request from 'supertest';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApiApp } from '../server/app.ts';
import { AiContentEngineService } from '../server/ai/content-engine.service.ts';
import { AiConfigurationError } from '../server/ai/errors.ts';
import { AiOrchestrator } from '../server/ai/orchestrator.ts';
import { resetLocalRateLimitBuckets } from '../server/redis/client.ts';
import { parseHookScoreOutput } from '../server/toolkit/toolkit.hookscore.ts';
import {
  EXPECTED_TOOLKIT_SCRIPTS,
  resolveToolkitScript,
  toolkitAvailable,
} from '../server/toolkit/toolkit.paths.ts';
import {
  MAX_TOOLKIT_INPUT_BYTES,
  TOOLKIT_TOOLS,
  validateToolkitRunRequest,
} from '../server/toolkit/toolkit.registry.ts';
import { runToolkitTool } from '../server/toolkit/toolkit.runner.ts';
import {
  loadSkillPrompt,
  MAX_SKILL_INPUT_CHARS,
  PROMPT_ONLY_SKILLS,
  runSkill,
  ToolkitSkillRunnerError,
} from '../server/toolkit/toolkit.skill-runner.ts';
import {
  clearToolkitSkillsCache,
  getToolkitSkill,
  listToolkitSkills,
  parseSkillMarkdown,
  ToolkitMissingError,
} from '../server/toolkit/toolkit.skills.ts';
import { MODULE_REGISTRY } from '../src/config/modules.ts';
import { getPathForModule, resolveModuleFromPath } from '../src/config/routes.ts';
import { TRANSLATIONS } from '../src/i18n/translations.ts';
import {
  createInMemoryAiRepository,
  createInMemoryContentDraftRepository,
  createInMemoryCoreAuthHarness,
  createMockAiAdapter,
  SAMPLE_HOOK_EVAL_JSON,
  SAMPLE_HOOK_IMPROVE_JSON,
} from './helpers/in-memory-phase3-repo.ts';
import { createInMemoryYouTubeHarness } from './helpers/in-memory-youtube-repo.ts';

interface FakeSpawnCall {
  cmd: string;
  args: string[];
  options: Record<string, unknown>;
}

function createFakeSpawn(behavior: {
  stdout?: string | Buffer;
  stderr?: string | Buffer;
  exitCode?: number | null;
  hangMs?: number;
  captureFileExists?: (filePath: string) => void;
}) {
  const calls: FakeSpawnCall[] = [];
  const impl = ((cmd: string, args: string[], options: Record<string, unknown>) => {
    calls.push({ cmd, args: [...args], options: { ...options } });
    let timer: ReturnType<typeof setTimeout> | null = null;
    const child = Object.assign(new EventEmitter(), {
      stdout: new EventEmitter(),
      stderr: new EventEmitter(),
      kill: () => {
        if (timer) clearTimeout(timer);
        setImmediate(() => child.emit('close', null));
        return true;
      },
    });
    const stdout = child.stdout;
    const stderr = child.stderr;

    const tempArg = args.find((a) => a.includes('nds-yt-'));
    if (tempArg && behavior.captureFileExists) {
      behavior.captureFileExists(tempArg);
    }

    if (behavior.hangMs && behavior.hangMs > 0) {
      timer = setTimeout(() => {
        child.emit('close', behavior.exitCode ?? 0);
      }, behavior.hangMs);
    } else {
      setImmediate(() => {
        if (behavior.stdout !== undefined) {
          stdout.emit(
            'data',
            Buffer.isBuffer(behavior.stdout) ? behavior.stdout : Buffer.from(behavior.stdout),
          );
        }
        if (behavior.stderr !== undefined) {
          stderr.emit(
            'data',
            Buffer.isBuffer(behavior.stderr) ? behavior.stderr : Buffer.from(behavior.stderr),
          );
        }
        child.emit('close', behavior.exitCode ?? 0);
      });
    }

    return child as unknown as ChildProcess;
  }) as unknown as typeof spawn;

  return { impl, calls };
}

async function createTempToolkitFixture(): Promise<string> {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'nds-toolkit-fixture-'));
  for (const rel of EXPECTED_TOOLKIT_SCRIPTS) {
    const full = path.join(root, rel);
    await fs.mkdir(path.dirname(full), { recursive: true });
    await fs.writeFile(full, '# fixture script\n', 'utf8');
  }
  const skillSpecs = [
    {
      id: 'yt-audit',
      name: 'yt-audit',
      description: 'Audits channel positioning and recent uploads.',
      body: '# YouTube Audit\n\nAudit instructions.',
    },
    {
      id: 'yt-chapters',
      name: 'yt-chapters',
      description: '>\n  Generates clean YouTube\n  chapter timestamps.',
      body: '# YouTube Chapters\n\nChapter instructions.',
    },
    {
      id: 'yt-script',
      name: 'yt-script',
      description: '"Scores and improves opening hooks."',
      body: '# YouTube Script\n\nScript instructions.',
    },
  ];
  for (const s of skillSpecs) {
    const dir = path.join(root, 'skills', s.id);
    await fs.mkdir(dir, { recursive: true });
    await fs.writeFile(
      path.join(dir, 'SKILL.md'),
      `---\nname: ${s.name}\ndescription: ${s.description}\n---\n\n${s.body}\n`,
      'utf8',
    );
  }
  return root;
}

async function bootstrapOwner(app: ReturnType<typeof createApiApp>) {
  const boot = await request(app).post('/api/v1/auth/bootstrap').send({
    email: 'owner@nds.local',
    displayName: 'Studio Owner',
    password: 'StrongPassword#2026!',
  });
  expect(boot.status).toBe(201);
  return boot.body.data.token as string;
}

describe('Phase 8 — Toolkit Bridge', () => {
  const tempDirs: string[] = [];

  beforeEach(() => {
    clearToolkitSkillsCache();
    resetLocalRateLimitBuckets();
  });

  afterEach(async () => {
    while (tempDirs.length > 0) {
      const dir = tempDirs.pop()!;
      await fs.rm(dir, { recursive: true, force: true }).catch(() => {});
    }
  });

  describe('Registry & Validation', () => {
    it('defines exactly the 6 whitelisted Python tools with expected scripts', () => {
      expect(TOOLKIT_TOOLS).toHaveLength(6);
      expect(TOOLKIT_TOOLS.map((t) => t.id)).toEqual([
        'yt-chapters',
        'yt-edit',
        'yt-package',
        'yt-retention',
        'yt-script',
        'yt-viral',
      ]);
      // --transcript is deliberately excluded from yt-retention
      const retention = TOOLKIT_TOOLS.find((t) => t.id === 'yt-retention')!;
      expect(retention.flags.find((f) => f.key === 'transcript')).toBeUndefined();
    });

    it('rejects unknown tools, unknown flags, out-of-range numbers, invalid extensions, missing inputs, and oversized payloads', () => {
      expect(validateToolkitRunRequest({ toolId: 'rm-rf' })).toMatchObject({
        ok: false,
        code: 'UNKNOWN_TOOL',
      });

      expect(
        validateToolkitRunRequest({
          toolId: 'yt-chapters',
          text: '1\n00:00:00,000 --> 00:00:02,000\nHello',
          flags: { shell: true },
        }),
      ).toMatchObject({ ok: false, code: 'UNKNOWN_FLAG' });

      expect(
        validateToolkitRunRequest({
          toolId: 'yt-retention',
          text: 'time,retention\n0,100',
          flags: { transcript: '/etc/passwd' },
        }),
      ).toMatchObject({ ok: false, code: 'UNKNOWN_FLAG' });

      expect(
        validateToolkitRunRequest({
          toolId: 'yt-chapters',
          text: '1\n00:00:00,000 --> 00:00:02,000\nHello',
          flags: { target: 0 },
        }),
      ).toMatchObject({ ok: false, code: 'FLAG_OUT_OF_RANGE' });

      expect(
        validateToolkitRunRequest({
          toolId: 'yt-edit',
          text: '1\n00:00:00,000 --> 00:00:02,000\nHello',
          flags: { floor: 99 },
        }),
      ).toMatchObject({ ok: false, code: 'FLAG_OUT_OF_RANGE' });

      expect(
        validateToolkitRunRequest({
          toolId: 'yt-chapters',
          text: 'data',
          filename: 'malware.py',
        }),
      ).toMatchObject({ ok: false, code: 'UNSUPPORTED_INPUT_EXTENSION' });

      expect(validateToolkitRunRequest({ toolId: 'yt-chapters', text: '   ' })).toMatchObject({
        ok: false,
        code: 'INPUT_REQUIRED',
      });

      expect(validateToolkitRunRequest({ toolId: 'yt-package', flags: {} })).toMatchObject({
        ok: false,
        code: 'INPUT_REQUIRED',
      });

      expect(
        validateToolkitRunRequest({
          toolId: 'yt-script',
          text: 'x'.repeat(MAX_TOOLKIT_INPUT_BYTES + 1),
        }),
      ).toMatchObject({ ok: false, code: 'INPUT_TOO_LARGE' });
    });

    it('accepts valid file-mode and flags-only invocations', () => {
      const chapters = validateToolkitRunRequest({
        toolId: 'yt-chapters',
        text: '1\n00:00:00,000 --> 00:00:05,000\nIntro',
        filename: 'caption.vtt',
        flags: { target: 6, json: true },
      });
      expect(chapters.ok).toBe(true);
      if (chapters.ok) {
        expect(chapters.value.extension).toBe('.vtt');
        expect(chapters.value.cliArgs).toEqual(['--target', '6', '--json']);
        expect(chapters.value.usedJsonFlag).toBe(true);
      }

      const pkg = validateToolkitRunRequest({
        toolId: 'yt-package',
        flags: { title: 'My Great Video', thumb: 'NO WAY' },
      });
      expect(pkg.ok).toBe(true);
      if (pkg.ok) {
        expect(pkg.value.text).toBeNull();
        expect(pkg.value.cliArgs).toEqual(['--title', 'My Great Video', '--thumb', 'NO WAY']);
      }
    });

    it('refuses path traversal in resolveToolkitScript', () => {
      expect(() => resolveToolkitScript('../../etc/passwd', '/opt/yt-skill')).toThrow();
    });
  });

  describe('Runner (mocked spawn)', () => {
    it('builds exact argv, sets skillDir cwd and shell: false, parses JSON, and deletes temp file in finally', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      let seenTempPath: string | null = null;
      const fake = createFakeSpawn({
        stdout: JSON.stringify({ chapters: [{ start: 0, title: 'Intro' }] }),
        exitCode: 0,
        captureFileExists: (fp) => {
          seenTempPath = fp;
        },
      });

      const validated = validateToolkitRunRequest({
        toolId: 'yt-chapters',
        text: '1\n00:00:00,000 --> 00:00:05,000\nIntro',
        filename: 'demo.srt',
        flags: { target: 5, json: true },
      });
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;

      const result = await runToolkitTool(validated.value, {
        root,
        spawnImpl: fake.impl,
      });

      expect(fake.calls).toHaveLength(1);
      const call = fake.calls[0];
      expect(call.cmd).toBe('python3');
      expect(call.options.shell).toBe(false);
      expect(call.options.cwd).toBe(path.join(root, 'skills', 'yt-chapters'));
      expect(call.args[0]).toBe(path.join(root, 'skills', 'yt-chapters', 'chapters.py'));
      expect(seenTempPath).toBeTruthy();
      expect(call.args[1]).toBe(seenTempPath);
      expect(call.args.slice(2)).toEqual(['--target', '5', '--json']);

      expect(result.exitCode).toBe(0);
      expect(result.timedOut).toBe(false);
      expect(result.json).toEqual({ chapters: [{ start: 0, title: 'Intro' }] });

      // Temp file must be deleted after completion
      await expect(fs.access(seenTempPath!)).rejects.toThrow();
    });

    it('supports flags-only execution without creating a temp file', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      const fake = createFakeSpawn({ stdout: 'Score: 88', exitCode: 0 });
      const validated = validateToolkitRunRequest({
        toolId: 'yt-script',
        flags: { hook: 'Stop losing viewers in 5 seconds.' },
      });
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;

      const result = await runToolkitTool(validated.value, { root, spawnImpl: fake.impl });
      expect(fake.calls[0].args).toEqual([
        path.join(root, 'skills', 'yt-script', 'hookscore.py'),
        '--hook',
        'Stop losing viewers in 5 seconds.',
      ]);
      expect(result.stdout).toBe('Score: 88');
      expect(result.json).toBeNull();
    });

    it('enforces timeout and output byte caps and still cleans up temp file', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      let timedOutTemp: string | null = null;
      const hangFake = createFakeSpawn({
        hangMs: 5000,
        captureFileExists: (fp) => {
          timedOutTemp = fp;
        },
      });

      const validated = validateToolkitRunRequest({
        toolId: 'yt-edit',
        text: '1\n00:00:00,000 --> 00:00:05,000\nHello',
        flags: { floor: 0.4, json: true },
      });
      expect(validated.ok).toBe(true);
      if (!validated.ok) return;

      const timedOutResult = await runToolkitTool(validated.value, {
        root,
        timeoutMs: 30,
        spawnImpl: hangFake.impl,
      });
      expect(timedOutResult.timedOut).toBe(true);
      expect(timedOutResult.json).toBeNull();
      await expect(fs.access(timedOutTemp!)).rejects.toThrow();

      // Output cap
      const capFake = createFakeSpawn({
        stdout: 'A'.repeat(2048),
        stderr: 'B'.repeat(2048),
        exitCode: 1,
      });
      const capResult = await runToolkitTool(validated.value, {
        root,
        maxOutputBytes: 128,
        spawnImpl: capFake.impl,
      });
      expect(Buffer.byteLength(capResult.stdout, 'utf8')).toBe(128);
      expect(Buffer.byteLength(capResult.stderr, 'utf8')).toBe(128);
      expect(capResult.exitCode).toBe(1);
    });
  });

  describe('Skills Loader', () => {
    it('parses plain, quoted, and folded YAML frontmatter without external dependencies', () => {
      const folded = parseSkillMarkdown(
        'yt-chapters',
        `---\nname: yt-chapters\ndescription: >\n  Line one\n  line two.\n---\n\n# Body`,
      );
      expect(folded).toEqual({
        name: 'yt-chapters',
        description: 'Line one line two.',
        body: '# Body',
      });

      const quoted = parseSkillMarkdown(
        'yt-script',
        `---\nname: "yt-script"\ndescription: 'Hook prompt.'\n---\nPrompt body`,
      );
      expect(quoted).toEqual({
        name: 'yt-script',
        description: 'Hook prompt.',
        body: 'Prompt body',
      });
    });

    it('loads, caches, and returns skill summaries & details, and throws ToolkitMissingError when missing', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      expect(toolkitAvailable(root)).toBe(true);
      const list = await listToolkitSkills(root);
      expect(list).toHaveLength(3);
      expect(list.find((s) => s.id === 'yt-audit')).toMatchObject({
        hasTool: false,
        toolId: null,
        runnable: true,
      });
      expect(list.find((s) => s.id === 'yt-chapters')).toMatchObject({
        hasTool: true,
        toolId: 'yt-chapters',
        runnable: false,
        description: 'Generates clean YouTube chapter timestamps.',
      });

      const detail = await getToolkitSkill('yt-script', root);
      expect(detail?.body).toContain('Script instructions.');

      // Cached read still succeeds even if file is deleted before cache clear
      await fs.rm(path.join(root, 'skills', 'yt-script', 'SKILL.md'));
      const cached = await getToolkitSkill('yt-script', root);
      expect(cached?.id).toBe('yt-script');

      await expect(listToolkitSkills(path.join(root, 'nonexistent'))).rejects.toBeInstanceOf(
        ToolkitMissingError,
      );
    });
  });

  describe('API Routes & Audit Hygiene', () => {
    it('returns 401 when unauthenticated', async () => {
      const core = createInMemoryCoreAuthHarness('ws_toolkit');
      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
      });

      expect((await request(app).get('/api/v1/toolkit/tools')).status).toBe(401);
      expect((await request(app).get('/api/v1/toolkit/skills')).status).toBe(401);
      expect((await request(app).get('/api/v1/toolkit/skills/yt-audit')).status).toBe(401);
      expect((await request(app).post('/api/v1/toolkit/run').send({})).status).toBe(401);
    });

    it('returns 503 when toolkit is missing on disk', async () => {
      const core = createInMemoryCoreAuthHarness('ws_toolkit');
      const missingRoot = path.join(os.tmpdir(), `nds-missing-${Date.now()}`);
      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        toolkitDeps: { root: missingRoot },
      });
      const token = await bootstrapOwner(app);

      const toolsRes = await request(app)
        .get('/api/v1/toolkit/tools')
        .set('Authorization', `Bearer ${token}`);
      expect(toolsRes.status).toBe(200);
      expect(toolsRes.body.data.available).toBe(false);
      expect(toolsRes.body.data.tools).toHaveLength(6);

      const skillsRes = await request(app)
        .get('/api/v1/toolkit/skills')
        .set('Authorization', `Bearer ${token}`);
      expect(skillsRes.status).toBe(503);
      expect(skillsRes.body.error.code).toBe('TOOLKIT_NOT_INSTALLED');

      const runRes = await request(app)
        .post('/api/v1/toolkit/run')
        .set('Authorization', `Bearer ${token}`)
        .send({ toolId: 'yt-package', flags: { title: 'Test' } });
      expect(runRes.status).toBe(503);
      expect(runRes.body.error.code).toBe('TOOLKIT_NOT_INSTALLED');
    });

    it('runs a validated tool, returns 200, and writes an audit entry without logging user input text', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      const core = createInMemoryCoreAuthHarness('ws_toolkit');
      const secretUserPhrase = 'TOP_SECRET_TRANSCRIPT_PAYLOAD_XYZ_987';
      const runnerMock = vi.fn(async () => ({
        exitCode: 0,
        stdout: '{"ok":true}',
        stderr: '',
        timedOut: false,
        json: { ok: true },
      }));

      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        toolkitDeps: {
          root,
          runner: runnerMock,
        },
      });
      const token = await bootstrapOwner(app);

      // Invalid flag returns 400 before invoking runner
      const badRes = await request(app)
        .post('/api/v1/toolkit/run')
        .set('Authorization', `Bearer ${token}`)
        .send({ toolId: 'yt-chapters', text: 'abc', flags: { bogus: 1 } });
      expect(badRes.status).toBe(400);
      expect(runnerMock).not.toHaveBeenCalled();

      // Valid skills endpoints
      const skillsRes = await request(app)
        .get('/api/v1/toolkit/skills')
        .set('Authorization', `Bearer ${token}`);
      expect(skillsRes.status).toBe(200);
      expect(skillsRes.body.data.skills).toHaveLength(3);

      const skillDetailRes = await request(app)
        .get('/api/v1/toolkit/skills/yt-audit')
        .set('Authorization', `Bearer ${token}`);
      expect(skillDetailRes.status).toBe(200);
      expect(skillDetailRes.body.data.skill.body).toContain('Audit instructions.');

      const badSkillRes = await request(app)
        .get('/api/v1/toolkit/skills/invalid')
        .set('Authorization', `Bearer ${token}`);
      expect(badSkillRes.status).toBe(400);

      // Valid run
      const runRes = await request(app)
        .post('/api/v1/toolkit/run')
        .set('Authorization', `Bearer ${token}`)
        .send({
          toolId: 'yt-chapters',
          text: secretUserPhrase,
          filename: 'video.srt',
          flags: { target: 4, json: true },
        });
      expect(runRes.status).toBe(200);
      expect(runRes.body.data).toEqual({
        exitCode: 0,
        stdout: '{"ok":true}',
        stderr: '',
        timedOut: false,
        json: { ok: true },
      });

      const auditEntry = core.auditLogs.find((e) => e.action === 'toolkit.tool_executed');
      expect(auditEntry).toBeDefined();
      expect(auditEntry?.details).toMatchObject({
        toolId: 'yt-chapters',
        exitCode: 0,
        timedOut: false,
      });
      // CRITICAL: audit record must never contain user input text or file contents
      expect(JSON.stringify(auditEntry)).not.toContain(secretUserPhrase);
    });
  });

  describe('Skill Runner (Part 3 — Prompt-Only Skills)', () => {
    it('defines exactly the 5 prompt-only runnable skills', () => {
      expect([...PROMPT_ONLY_SKILLS]).toEqual([
        'yt-audit',
        'yt-comment',
        'yt-plan',
        'yt-seo',
        'yt-shorts',
      ]);
    });

    it('loads real SKILL.md body with YAML frontmatter stripped and rejects unknown IDs', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      const prompt = await loadSkillPrompt('yt-audit', root);
      expect(prompt).toBe('# YouTube Audit\n\nAudit instructions.');
      expect(prompt).not.toContain('---');
      expect(prompt).not.toContain('description:');

      await expect(loadSkillPrompt('yt-does-not-exist', root)).rejects.toMatchObject({
        code: 'SKILL_NOT_FOUND',
      });
      await expect(loadSkillPrompt('../etc/passwd', root)).rejects.toMatchObject({
        code: 'INVALID_SKILL_ID',
      });
    });

    it('builds system & user messages from stripped SKILL.md and returns mocked orchestrator result unchanged', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      const executeStructuredTask = vi.fn(async () => ({
        response: {
          providerId: 'gemini' as const,
          model: 'gemini-2.5-flash',
          text: 'Exact AI audit response',
          usage: { inputTokens: 42, outputTokens: 18, totalTokens: 60 },
          latencyMs: 321,
          finishReason: 'stop' as const,
        },
      }));

      const result = await runSkill(
        {
          skillId: 'yt-audit',
          input: '  Review my tech tutorial channel  ',
          workspaceId: 'ws_1',
          locale: 'en',
          providerId: 'gemini',
          model: 'gemini-2.5-flash',
        },
        {
          root,
          orchestrator: { executeStructuredTask },
        },
      );

      expect(executeStructuredTask).toHaveBeenCalledTimes(1);
      expect(executeStructuredTask).toHaveBeenCalledWith({
        workspaceId: 'ws_1',
        taskType: 'content_ideation',
        systemInstruction: '# YouTube Audit\n\nAudit instructions.',
        prompt: 'Review my tech tutorial channel',
        locale: 'en',
        responseFormat: 'text',
        overrideProviderId: 'gemini',
        overrideModel: 'gemini-2.5-flash',
      });

      expect(result).toEqual({
        skillId: 'yt-audit',
        text: 'Exact AI audit response',
        providerId: 'gemini',
        model: 'gemini-2.5-flash',
        latencyMs: 321,
      });
    });

    it('rejects unknown skills, tool-backed skills, empty input, and oversized input', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);
      const executeStructuredTask = vi.fn();

      await expect(
        runSkill(
          { skillId: 'yt-unknown', input: 'hello', workspaceId: 'ws_1' },
          { root, orchestrator: { executeStructuredTask } },
        ),
      ).rejects.toMatchObject({ code: 'SKILL_NOT_FOUND' });

      await expect(
        runSkill(
          { skillId: 'yt-chapters', input: 'hello', workspaceId: 'ws_1' },
          { root, orchestrator: { executeStructuredTask } },
        ),
      ).rejects.toBeInstanceOf(ToolkitSkillRunnerError);

      await expect(
        runSkill(
          { skillId: 'yt-audit', input: '   ', workspaceId: 'ws_1' },
          { root, orchestrator: { executeStructuredTask } },
        ),
      ).rejects.toMatchObject({ code: 'INVALID_INPUT' });

      await expect(
        runSkill(
          { skillId: 'yt-audit', input: 'a'.repeat(MAX_SKILL_INPUT_CHARS + 1), workspaceId: 'ws_1' },
          { root, orchestrator: { executeStructuredTask } },
        ),
      ).rejects.toMatchObject({ code: 'INPUT_TOO_LARGE' });

      expect(executeStructuredTask).not.toHaveBeenCalled();
    });

    it('POST /api/v1/toolkit/skills/:id/run validates auth, inputs, maps AiConfigurationError to 422, and logs metadata-only audit entries', async () => {
      const root = await createTempToolkitFixture();
      tempDirs.push(root);

      const core = createInMemoryCoreAuthHarness('ws_toolkit_ai');
      const secretPrompt = 'SECRET_USER_INPUT_NEVER_AUDIT_123';
      const secretReply = 'SECRET_AI_COMPLETION_NEVER_AUDIT_456';

      const orchestratorMock = {
        executeStructuredTask: vi.fn(async () => ({
          response: {
            providerId: 'openai' as const,
            model: 'gpt-4o-mini',
            text: secretReply,
            usage: { inputTokens: 10, outputTokens: 20, totalTokens: 30 },
            latencyMs: 185,
            finishReason: 'stop' as const,
          },
        })),
      };

      const app = createApiApp({
        authRepo: core.authRepo,
        workspaceRepo: core.workspaceRepo,
        auditRepo: core.auditRepo,
        toolkitDeps: {
          root,
          orchestrator: orchestratorMock,
        },
      });

      // Unauthenticated -> 401
      expect(
        (await request(app).post('/api/v1/toolkit/skills/yt-audit/run').send({ input: 'hi' }))
          .status,
      ).toBe(401);

      const token = await bootstrapOwner(app);

      // Validation errors -> 400
      expect(
        (
          await request(app)
            .post('/api/v1/toolkit/skills/yt-audit/run')
            .set('Authorization', `Bearer ${token}`)
            .send({ input: '   ' })
        ).status,
      ).toBe(400);

      expect(
        (
          await request(app)
            .post('/api/v1/toolkit/skills/yt-audit/run')
            .set('Authorization', `Bearer ${token}`)
            .send({ input: 'ok', providerId: 123 })
        ).status,
      ).toBe(400);

      expect(
        (
          await request(app)
            .post('/api/v1/toolkit/skills/yt-audit/run')
            .set('Authorization', `Bearer ${token}`)
            .send({ input: 'ok', model: ['bad'] })
        ).status,
      ).toBe(400);

      expect(
        (
          await request(app)
            .post('/api/v1/toolkit/skills/yt-chapters/run')
            .set('Authorization', `Bearer ${token}`)
            .send({ input: 'ok' })
        ).status,
      ).toBe(400);

      // Successful run -> 200 + metadata-only audit entry
      const okRes = await request(app)
        .post('/api/v1/toolkit/skills/yt-audit/run')
        .set('Authorization', `Bearer ${token}`)
        .send({ input: secretPrompt, providerId: 'openai', model: 'gpt-4o-mini' });

      expect(okRes.status).toBe(200);
      expect(okRes.body.data).toEqual({
        skillId: 'yt-audit',
        text: secretReply,
        providerId: 'openai',
        model: 'gpt-4o-mini',
        latencyMs: 185,
      });

      const auditEntry = core.auditLogs.find((e) => e.action === 'toolkit.skill_executed');
      expect(auditEntry).toBeDefined();
      expect(auditEntry?.details).toMatchObject({
        skillId: 'yt-audit',
        providerId: 'openai',
        model: 'gpt-4o-mini',
        inputChars: secretPrompt.length,
        outputChars: secretReply.length,
        latencyMs: 185,
      });
      const serialized = JSON.stringify(auditEntry);
      expect(serialized).not.toContain(secretPrompt);
      expect(serialized).not.toContain(secretReply);

      // Missing provider configuration -> clear 4xx (422) pointing to AI Provider Settings
      orchestratorMock.executeStructuredTask.mockRejectedValueOnce(
        new AiConfigurationError('No enabled AI provider found for workspace.'),
      );
      const uncfgRes = await request(app)
        .post('/api/v1/toolkit/skills/yt-audit/run')
        .set('Authorization', `Bearer ${token}`)
        .send({ input: 'Check positioning' });
      expect(uncfgRes.status).toBe(422);
      expect(uncfgRes.body.error.code).toBe('AI_PROVIDER_NOT_CONFIGURED');
      expect(uncfgRes.body.error.message.toLowerCase()).toContain('ai provider settings');
    });
  });

  describe('Hook Scoring Integration (Part 5 — yt-script)', () => {
    it('parses JSON and plain-text ranked stdout from hookscore.py into scores, ranking, and top pick', () => {
      const hooks = [
        'Stop buying microphones until you test this.',
        'I spent 30 days rebuilding my studio audio.',
        'Why most YouTube audio sounds muddy.',
      ];

      const fromJson = parseHookScoreOutput(
        hooks,
        {
          results: [
            { hook: hooks[0], score: 71, formula: 'Warning' },
            { hook: hooks[1], score: 92, formula: 'Experiment' },
            { hook: hooks[2], score: 64, formula: 'Curiosity Gap' },
          ],
        },
        '',
      );
      expect(fromJson).not.toBeNull();
      expect(fromJson?.scored).toBe(true);
      expect(fromJson?.topPickHook).toBe(hooks[1]);
      expect(fromJson?.ranking).toEqual([1, 0, 2]);
      expect(fromJson?.scores[0]).toMatchObject({
        hook: hooks[1],
        score: 92,
        rank: 1,
        formula: 'Experiment',
        isTopPick: true,
      });

      const fromStdout = parseHookScoreOutput(
        hooks,
        null,
        [
          '#1  88/100  [Experiment]  I spent 30 days rebuilding my studio audio.',
          '#2  74/100  [Warning]  Stop buying microphones until you test this.',
          '#3  58/100  [Question]  Why most YouTube audio sounds muddy.',
        ].join('\n'),
      );
      expect(fromStdout).not.toBeNull();
      expect(fromStdout?.scored).toBe(true);
      expect(fromStdout?.topPickHook).toBe(hooks[1]);
      expect(fromStdout?.ranking).toEqual([1, 0, 2]);
      expect(fromStdout?.scores.find((s) => s.hook === hooks[1])?.isTopPick).toBe(true);
      expect(fromStdout?.scores.find((s) => s.hook === hooks[0])?.score).toBe(74);
    });

    it('scores hooks in evaluateHook and improveHook while keeping existing fields and logging metadata only', async () => {
      const aiStore = createInMemoryAiRepository();
      const draftStore = createInMemoryContentDraftRepository();
      const core = createInMemoryCoreAuthHarness('ws_hook_score');
      const ytHarness = createInMemoryYouTubeHarness();

      const secretHook = 'CONFIDENTIAL_HOOK_TEXT_ABC_123';
      const evalPayload = {
        ...SAMPLE_HOOK_EVAL_JSON,
        alternativeHooks: [
          'Alt hook alpha that reveals the fix.',
          'Alt hook beta with a bold result.',
        ],
      };
      const improvePayload = {
        ...SAMPLE_HOOK_IMPROVE_JSON,
        improvedHook: 'Improved hook line that wins attention.',
        alternativeHooks: [
          'Alt improved one with strong stakes.',
          'Alt improved two with concrete numbers.',
        ],
      };

      let aiCallCount = 0;
      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [
          createMockAiAdapter({
            providerId: 'gemini',
            onGenerate: async (_req, model) => {
              const payload = aiCallCount === 0 ? evalPayload : improvePayload;
              aiCallCount += 1;
              return {
                providerId: 'gemini',
                model,
                text: JSON.stringify(payload),
                usage: { inputTokens: 120, outputTokens: 180, totalTokens: 300 },
                latencyMs: 25,
                finishReason: 'stop' as const,
              };
            },
          }),
        ],
      });

      const runnerMock = vi.fn<typeof runToolkitTool>(async (validated) => {
        const lines = (validated.text ?? '').split('\n');
        const stdout = lines
          .map((line, i) => `#${i + 1}  ${90 - i * 10}/100  [Formula ${i + 1}]  ${line}`)
          .join('\n');
        return {
          exitCode: 0,
          stdout,
          stderr: '',
          timedOut: false,
          json: null,
        };
      });

      const engine = new AiContentEngineService({
        orchestrator,
        draftRepo: draftStore.repo,
        youtubeRepo: ytHarness.youtubeRepo,
        auditRepo: core.auditRepo,
        toolkitRunner: runnerMock,
        isToolkitAvailable: () => true,
      });

      const actor = {
        workspaceId: 'ws_hook_score',
        userId: 'usr_owner_1',
        userEmail: 'owner@nds.local',
        ipAddress: '127.0.0.1',
      };

      const evalRes = await engine.evaluateHook(actor, {
        hookText: secretHook,
        videoTopic: 'Audio gear',
        targetAudience: 'Creators',
        language: 'en',
        videoStyle: 'curiosity_gap',
      });

      expect(runnerMock).toHaveBeenCalledTimes(1);
      const firstCallArg = runnerMock.mock.calls[0][0];
      expect(firstCallArg.tool.id).toBe('yt-script');
      expect(firstCallArg.extension).toBe('.txt');
      expect(firstCallArg.text).toBe(
        [secretHook, ...evalPayload.alternativeHooks].join('\n'),
      );
      expect(evalRes.result.overallScore).toBe(evalPayload.overallScore);
      expect(evalRes.result.alternativeHooks).toEqual(evalPayload.alternativeHooks);
      expect(evalRes.result.toolkitScoring?.scored).toBe(true);
      expect(evalRes.result.toolkitScoring?.topPickHook).toBe(secretHook);

      const improveRes = await engine.improveHook(actor, {
        hookText: secretHook,
        videoTopic: 'Audio gear',
        targetAudience: 'Creators',
        language: 'en',
        style: 'curiosity_gap',
        goal: 'retention',
      });

      expect(runnerMock).toHaveBeenCalledTimes(2);
      const secondCallArg = runnerMock.mock.calls[1][0];
      expect(secondCallArg.tool.id).toBe('yt-script');
      expect(secondCallArg.text).toBe(
        [improvePayload.improvedHook, ...improvePayload.alternativeHooks].join('\n'),
      );
      expect(improveRes.result.improvedHook).toBe(improvePayload.improvedHook);
      expect(improveRes.result.toolkitScoring?.scored).toBe(true);
      expect(improveRes.result.toolkitScoring?.topPickHook).toBe(improvePayload.improvedHook);

      const scoringAudits = core.auditLogs.filter((e) => e.action === 'ai.hook_toolkit_scored');
      expect(scoringAudits).toHaveLength(2);
      expect(scoringAudits[0].details).toMatchObject({
        toolId: 'yt-script',
        scored: true,
        exitCode: 0,
      });
      // Hook text must NEVER appear in toolkit scoring audit records
      expect(JSON.stringify(scoringAudits)).not.toContain(secretHook);
      expect(JSON.stringify(scoringAudits)).not.toContain(improvePayload.improvedHook);
    });

    it('degrades gracefully with scored: false when toolkit is unavailable or hookscore fails', async () => {
      const aiStore = createInMemoryAiRepository();
      const draftStore = createInMemoryContentDraftRepository();
      const core = createInMemoryCoreAuthHarness('ws_hook_fallback');
      const ytHarness = createInMemoryYouTubeHarness();

      const orchestrator = new AiOrchestrator({
        aiRepo: aiStore.repo,
        workspaceRepo: core.workspaceRepo,
        adapters: [
          createMockAiAdapter({
            providerId: 'gemini',
            onGenerate: async (_req, model) => ({
              providerId: 'gemini',
              model,
              text: JSON.stringify(SAMPLE_HOOK_EVAL_JSON),
              usage: { inputTokens: 100, outputTokens: 120, totalTokens: 220 },
              latencyMs: 20,
              finishReason: 'stop' as const,
            }),
          }),
        ],
      });

      const missingEngine = new AiContentEngineService({
        orchestrator,
        draftRepo: draftStore.repo,
        youtubeRepo: ytHarness.youtubeRepo,
        auditRepo: core.auditRepo,
        isToolkitAvailable: () => false,
      });

      const actor = {
        workspaceId: 'ws_hook_fallback',
        userId: 'usr_owner_1',
        userEmail: 'owner@nds.local',
        ipAddress: '127.0.0.1',
      };

      const missingRes = await missingEngine.evaluateHook(actor, {
        hookText: 'Test hook for missing toolkit',
        videoTopic: 'Testing',
        targetAudience: 'Creators',
        language: 'en',
        videoStyle: 'direct_value',
      });
      expect(missingRes.result.overallScore).toBe(SAMPLE_HOOK_EVAL_JSON.overallScore);
      expect(missingRes.result.alternativeHooks).toEqual(SAMPLE_HOOK_EVAL_JSON.alternativeHooks);
      expect(missingRes.result.toolkitScoring?.scored).toBe(false);
      expect(missingRes.result.toolkitScoring?.reason).toBeTruthy();

      const failingEngine = new AiContentEngineService({
        orchestrator,
        draftRepo: draftStore.repo,
        youtubeRepo: ytHarness.youtubeRepo,
        auditRepo: core.auditRepo,
        isToolkitAvailable: () => true,
        toolkitRunner: vi.fn(async () => ({
          exitCode: 2,
          stdout: '',
          stderr: 'python error',
          timedOut: false,
          json: null,
        })),
      });

      const failingRes = await failingEngine.evaluateHook(actor, {
        hookText: 'Test hook for failing script',
        videoTopic: 'Testing',
        targetAudience: 'Creators',
        language: 'en',
        videoStyle: 'direct_value',
      });
      expect(failingRes.result.overallScore).toBe(SAMPLE_HOOK_EVAL_JSON.overallScore);
      expect(failingRes.result.toolkitScoring?.scored).toBe(false);
      expect(failingRes.result.toolkitScoring?.exitCode).toBe(2);
      expect(failingRes.result.toolkitScoring?.reason).toBeTruthy();
    });
  });

  describe('Frontend Module, Routing & Bilingual Translations', () => {
    it('registers toolkit module at /toolkit with EN and AR labels', () => {
      const mod = MODULE_REGISTRY.find((m) => m.id === 'toolkit');
      expect(mod).toBeDefined();
      expect(mod?.status).toBe('implemented');
      expect(mod?.phase).toBe(8);

      expect(getPathForModule('toolkit')).toBe('/toolkit');
      expect(resolveModuleFromPath('/toolkit')).toBe('toolkit');

      for (const locale of ['en', 'ar'] as const) {
        expect(TRANSLATIONS[locale].modules.toolkit.title).toBeTruthy();
        expect(TRANSLATIONS[locale].toolkit.heading).toBeTruthy();
        expect(TRANSLATIONS[locale].toolkit.notInstalledTitle).toBeTruthy();
        expect(TRANSLATIONS[locale].toolkit.copyPrompt).toBeTruthy();
        expect(TRANSLATIONS[locale].toolkit.runWithAiBtn).toBeTruthy();
        expect(TRANSLATIONS[locale].toolkit.runWithAiNoProviderTitle).toBeTruthy();
        expect(TRANSLATIONS[locale].toolkit.goToToolCardBtn).toBeTruthy();
        expect(TRANSLATIONS[locale].aiContent.hookLab.toolkitTopPick).toBeTruthy();
        expect(TRANSLATIONS[locale].aiContent.hookLab.toolkitScoreLabel).toBeTruthy();
      }
    });
  });
});
