import { AiProviderType, AiTaskTypeEnum } from '@prisma/client';
import type { AiProviderId, AiTaskType } from '../types.ts';

export const PROVIDER_ID_TO_PRISMA: Record<AiProviderId, AiProviderType> = {
  gemini: AiProviderType.GEMINI,
  openai: AiProviderType.OPENAI,
  anthropic: AiProviderType.ANTHROPIC,
  custom_openai_compat: AiProviderType.CUSTOM_OPENAI_COMPAT,
};

export const PRISMA_TO_PROVIDER_ID: Record<AiProviderType, AiProviderId> = {
  [AiProviderType.GEMINI]: 'gemini',
  [AiProviderType.OPENAI]: 'openai',
  [AiProviderType.ANTHROPIC]: 'anthropic',
  [AiProviderType.CUSTOM_OPENAI_COMPAT]: 'custom_openai_compat',
};

export const ALL_AI_TASKS: AiTaskType[] = [
  'content_ideation',
  'script_writing',
  'hook_generation_scoring',
  'title_thumbnail_analysis',
  'seo_optimization',
  'comment_intelligence',
  'chapters_generation',
  'shorts_discovery',
];

export function toPrismaTaskType(task: AiTaskType): AiTaskTypeEnum {
  return task as AiTaskTypeEnum;
}

export function fromPrismaTaskType(task: AiTaskTypeEnum): AiTaskType {
  return task as AiTaskType;
}
