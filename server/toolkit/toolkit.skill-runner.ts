import {
  aiOrchestrator,
  type AiOrchestrator,
  type StructuredGatewayExecutionResult,
} from '../ai/orchestrator.ts';
import type { AiProviderId, AiTaskType, Locale } from '../types.ts';
import { getToolkitRoot } from './toolkit.paths.ts';
import { getToolBySkillId } from './toolkit.registry.ts';
import { getToolkitSkill } from './toolkit.skills.ts';

export const PROMPT_ONLY_SKILLS = [
  'yt-audit',
  'yt-comment',
  'yt-plan',
  'yt-seo',
  'yt-shorts',
] as const;

export type PromptOnlySkillId = (typeof PROMPT_ONLY_SKILLS)[number];

export const MAX_SKILL_INPUT_CHARS = 20_000;

export const VALID_AI_PROVIDER_IDS: readonly AiProviderId[] = [
  'gemini',
  'openai',
  'anthropic',
  'custom_openai_compat',
];

const PROMPT_ONLY_SKILL_SET = new Set<string>(PROMPT_ONLY_SKILLS);

/**
 * Maps each prompt-only skill to its closest existing AiTaskType so workspace
 * task routing and usage accounting reuse the platform's existing AI Gateway.
 */
const SKILL_TASK_TYPE_MAP: Record<PromptOnlySkillId, AiTaskType> = {
  'yt-audit': 'content_ideation',
  'yt-comment': 'comment_intelligence',
  'yt-plan': 'content_ideation',
  'yt-seo': 'seo_optimization',
  'yt-shorts': 'shorts_discovery',
};

export function isPromptOnlySkill(skillId: string): skillId is PromptOnlySkillId {
  return PROMPT_ONLY_SKILL_SET.has(skillId);
}

export class ToolkitSkillRunnerError extends Error {
  readonly code: string;
  readonly httpStatus: number;

  constructor(httpStatus: number, code: string, message: string) {
    super(message);
    this.name = 'ToolkitSkillRunnerError';
    this.httpStatus = httpStatus;
    this.code = code;
  }
}

export interface ToolkitSkillOrchestratorLike {
  executeStructuredTask: (
    params: Parameters<AiOrchestrator['executeStructuredTask']>[0],
  ) => Promise<Pick<StructuredGatewayExecutionResult, 'response'>>;
}

export interface RunSkillParams {
  skillId: string;
  input: string;
  workspaceId: string;
  locale?: Locale;
  providerId?: AiProviderId;
  model?: string;
}

export interface RunSkillDeps {
  root?: string;
  orchestrator?: ToolkitSkillOrchestratorLike;
}

export interface RunSkillResult {
  skillId: PromptOnlySkillId;
  text: string;
  providerId: AiProviderId;
  model: string;
  latencyMs: number;
}

/**
 * Loads a skill's SKILL.md body with YAML frontmatter stripped via the existing
 * toolkit skills loader. Rejects malformed or unknown skill IDs.
 */
export async function loadSkillPrompt(
  skillId: string,
  root: string = getToolkitRoot(),
): Promise<string> {
  const cleanId = typeof skillId === 'string' ? skillId.trim() : '';
  if (!/^yt-[a-z0-9-]+$/i.test(cleanId)) {
    throw new ToolkitSkillRunnerError(400, 'INVALID_SKILL_ID', 'Invalid skill identifier.');
  }

  const skill = await getToolkitSkill(cleanId, root);
  if (!skill) {
    throw new ToolkitSkillRunnerError(
      404,
      'SKILL_NOT_FOUND',
      `Skill "${cleanId}" was not found in the toolkit.`,
    );
  }

  return skill.body;
}

/**
 * Runs one of the five prompt-only toolkit skills through the existing AI
 * orchestrator with system = SKILL.md body (frontmatter stripped) and
 * user = caller input. Reuses workspace routing, fallback, usage accounting,
 * and AiConfigurationError handling without modifying executeRoutedPrompt.
 */
export async function runSkill(
  params: RunSkillParams,
  deps: RunSkillDeps = {},
): Promise<RunSkillResult> {
  const cleanId = typeof params.skillId === 'string' ? params.skillId.trim() : '';
  if (!/^yt-[a-z0-9-]+$/i.test(cleanId)) {
    throw new ToolkitSkillRunnerError(400, 'INVALID_SKILL_ID', 'Invalid skill identifier.');
  }

  if (!isPromptOnlySkill(cleanId)) {
    if (getToolBySkillId(cleanId)) {
      throw new ToolkitSkillRunnerError(
        400,
        'SKILL_NOT_RUNNABLE',
        `Skill "${cleanId}" is backed by a Python tool and cannot be run via AI prompt execution.`,
      );
    }
    throw new ToolkitSkillRunnerError(
      404,
      'SKILL_NOT_FOUND',
      `Skill "${cleanId}" is not a registered prompt-only skill.`,
    );
  }

  if (typeof params.input !== 'string' || params.input.trim().length === 0) {
    throw new ToolkitSkillRunnerError(
      400,
      'INVALID_INPUT',
      'Input text must be a non-empty string.',
    );
  }

  const trimmedInput = params.input.trim();
  if (trimmedInput.length > MAX_SKILL_INPUT_CHARS) {
    throw new ToolkitSkillRunnerError(
      400,
      'INPUT_TOO_LARGE',
      `Input text exceeds the ${MAX_SKILL_INPUT_CHARS.toLocaleString()} character limit.`,
    );
  }

  const systemInstruction = await loadSkillPrompt(cleanId, deps.root);
  const orchestrator = deps.orchestrator ?? aiOrchestrator;
  const taskType = SKILL_TASK_TYPE_MAP[cleanId];
  const locale: Locale = params.locale === 'ar' ? 'ar' : 'en';

  const { response } = await orchestrator.executeStructuredTask({
    workspaceId: params.workspaceId,
    taskType,
    systemInstruction,
    prompt: trimmedInput,
    locale,
    responseFormat: 'text',
    overrideProviderId: params.providerId,
    overrideModel: params.model,
  });

  return {
    skillId: cleanId,
    text: response.text,
    providerId: response.providerId,
    model: response.model,
    latencyMs: response.latencyMs,
  };
}
