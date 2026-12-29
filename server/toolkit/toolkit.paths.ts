import fs from 'node:fs';
import path from 'node:path';

export const DEFAULT_TOOLKIT_ROOT = '/opt/yt-skill';

export const EXPECTED_TOOLKIT_SCRIPTS = [
  'skills/yt-chapters/chapters.py',
  'skills/yt-edit/deadair.py',
  'skills/yt-package/title.py',
  'skills/yt-retention/retention.py',
  'skills/yt-script/hookscore.py',
  'skills/yt-viral/swipe.py',
] as const;

export function getToolkitRoot(): string {
  const configured = process.env.TOOLKIT_ROOT?.trim();
  return configured && configured.length > 0 ? path.resolve(configured) : DEFAULT_TOOLKIT_ROOT;
}

/**
 * Checks whether the vendored toolkit directory and all six whitelisted Python scripts
 * exist on disk. Never throws.
 */
export function toolkitAvailable(root: string = getToolkitRoot()): boolean {
  try {
    const stat = fs.statSync(root);
    if (!stat.isDirectory()) return false;
    for (const rel of EXPECTED_TOOLKIT_SCRIPTS) {
      const full = path.join(root, rel);
      const scriptStat = fs.statSync(full);
      if (!scriptStat.isFile()) return false;
    }
    return true;
  } catch {
    return false;
  }
}

/**
 * Resolves a registry-whitelisted script path strictly inside the toolkit root
 * and returns both the absolute script path and its skill working directory.
 */
export function resolveToolkitScript(
  relativeScriptPath: string,
  root: string = getToolkitRoot(),
): { scriptPath: string; skillDir: string } {
  const resolvedRoot = path.resolve(root);
  const scriptPath = path.resolve(resolvedRoot, relativeScriptPath);
  const rel = path.relative(resolvedRoot, scriptPath);
  if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error('Refusing to resolve toolkit script outside TOOLKIT_ROOT.');
  }
  return {
    scriptPath,
    skillDir: path.dirname(scriptPath),
  };
}
