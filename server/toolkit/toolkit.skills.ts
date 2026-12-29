import fs from 'node:fs/promises';
import path from 'node:path';
import { getToolkitRoot } from './toolkit.paths.ts';
import { getToolBySkillId } from './toolkit.registry.ts';

export class ToolkitMissingError extends Error {
  readonly code = 'TOOLKIT_NOT_INSTALLED';
  readonly httpStatus = 503;

  constructor(message = 'The vendored youtube-agent-skill toolkit is not installed on this server.') {
    super(message);
    this.name = 'ToolkitMissingError';
  }
}

const RUNNABLE_SKILL_IDS = new Set<string>([
  'yt-audit',
  'yt-comment',
  'yt-plan',
  'yt-seo',
  'yt-shorts',
]);

export interface ToolkitSkillSummary {
  id: string;
  name: string;
  description: string;
  hasTool: boolean;
  toolId: string | null;
  runnable: boolean;
}

export interface ToolkitSkillDetail extends ToolkitSkillSummary {
  body: string;
}

const skillsCache = new Map<string, ToolkitSkillDetail[]>();

export function clearToolkitSkillsCache(): void {
  skillsCache.clear();
}

function unquoteYamlScalar(raw: string): string {
  const trimmed = raw.trim();
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1).trim();
  }
  return trimmed;
}

/**
 * Parses YAML frontmatter (name, description) from a SKILL.md document without
 * adding external YAML dependencies. Supports plain, quoted, and folded/literal blocks.
 */
export function parseSkillMarkdown(
  skillId: string,
  markdown: string,
): { name: string; description: string; body: string } {
  const normalized = markdown.replace(/\r\n/g, '\n');
  const match = normalized.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) {
    return {
      name: skillId,
      description: '',
      body: normalized.trim(),
    };
  }

  const frontmatter = match[1];
  const body = match[2].trim();
  const lines = frontmatter.split('\n');

  let name = '';
  let description = '';

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i];
    const kv = line.match(/^([a-zA-Z0-9_-]+):\s*(.*)$/);
    if (!kv) continue;
    const key = kv[1];
    const rawVal = kv[2];

    if (key !== 'name' && key !== 'description') continue;

    if (rawVal === '>' || rawVal === '|' || rawVal === '>-' || rawVal === '|-') {
      const blockLines: string[] = [];
      let j = i + 1;
      while (j < lines.length && (lines[j].startsWith(' ') || lines[j].startsWith('\t') || lines[j].trim() === '')) {
        blockLines.push(lines[j].trim());
        j += 1;
      }
      const joined = rawVal.startsWith('>')
        ? blockLines.filter(Boolean).join(' ')
        : blockLines.join('\n').trim();
      if (key === 'name') name = joined;
      else description = joined;
      i = j - 1;
    } else {
      const value = unquoteYamlScalar(rawVal);
      if (key === 'name') name = value;
      else description = value;
    }
  }

  return {
    name: name || skillId,
    description,
    body,
  };
}

async function loadSkillsForRoot(root: string): Promise<ToolkitSkillDetail[]> {
  const resolvedRoot = path.resolve(root);
  const cached = skillsCache.get(resolvedRoot);
  if (cached) return cached;

  const skillsDir = path.join(resolvedRoot, 'skills');
  let entries: Array<{ name: string; isDirectory: () => boolean }>;
  try {
    entries = await fs.readdir(skillsDir, { withFileTypes: true });
  } catch {
    throw new ToolkitMissingError();
  }

  const dirs = entries
    .filter((entry) => entry.isDirectory() && /^yt-[a-z0-9-]+$/i.test(entry.name))
    .map((entry) => entry.name)
    .sort((a, b) => a.localeCompare(b));

  const skills: ToolkitSkillDetail[] = [];
  for (const dirName of dirs) {
    const skillFile = path.join(skillsDir, dirName, 'SKILL.md');
    let content: string;
    try {
      content = await fs.readFile(skillFile, 'utf8');
    } catch {
      continue;
    }
    const parsed = parseSkillMarkdown(dirName, content);
    const tool = getToolBySkillId(dirName);
    skills.push({
      id: dirName,
      name: parsed.name,
      description: parsed.description,
      hasTool: Boolean(tool),
      toolId: tool?.id ?? null,
      runnable: !tool && RUNNABLE_SKILL_IDS.has(dirName),
      body: parsed.body,
    });
  }

  skillsCache.set(resolvedRoot, skills);
  return skills;
}

export async function listToolkitSkills(root: string = getToolkitRoot()): Promise<ToolkitSkillSummary[]> {
  const skills = await loadSkillsForRoot(root);
  return skills.map(({ body: _body, ...summary }) => summary);
}

export async function getToolkitSkill(
  skillId: string,
  root: string = getToolkitRoot(),
): Promise<ToolkitSkillDetail | null> {
  const skills = await loadSkillsForRoot(root);
  return skills.find((s) => s.id === skillId) ?? null;
}
