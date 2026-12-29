import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { getToolkitRoot, resolveToolkitScript } from './toolkit.paths.ts';
import type { ValidatedToolkitRunRequest } from './toolkit.registry.ts';

export const TOOLKIT_TIMEOUT_MS = 60_000;
export const TOOLKIT_MAX_OUTPUT_BYTES = 1024 * 1024; // 1 MB

export interface ToolkitRunResult {
  exitCode: number | null;
  stdout: string;
  stderr: string;
  timedOut: boolean;
  json: unknown;
}

export interface RunToolkitOptions {
  root?: string;
  timeoutMs?: number;
  maxOutputBytes?: number;
  spawnImpl?: typeof spawn;
}

function appendCapped(
  chunks: Buffer[],
  currentBytes: number,
  chunk: Buffer,
  cap: number,
): number {
  if (currentBytes >= cap) return currentBytes;
  const remaining = cap - currentBytes;
  if (chunk.length <= remaining) {
    chunks.push(chunk);
    return currentBytes + chunk.length;
  }
  chunks.push(chunk.subarray(0, remaining));
  return cap;
}

/**
 * Runs a validated, whitelisted Python script from the vendored toolkit using
 * child_process.spawn with shell: false, skill directory as cwd, a 60s timeout,
 * 1 MB output caps, and guaranteed temp file deletion in finally.
 */
export async function runToolkitTool(
  req: ValidatedToolkitRunRequest,
  options: RunToolkitOptions = {},
): Promise<ToolkitRunResult> {
  const root = options.root ?? getToolkitRoot();
  const timeoutMs = options.timeoutMs ?? TOOLKIT_TIMEOUT_MS;
  const maxOutputBytes = options.maxOutputBytes ?? TOOLKIT_MAX_OUTPUT_BYTES;
  const spawnFn = options.spawnImpl ?? spawn;

  const { scriptPath, skillDir } = resolveToolkitScript(req.tool.scriptPath, root);

  let tempFilePath: string | null = null;
  try {
    const argv: string[] = [scriptPath];

    if (req.text !== null) {
      tempFilePath = path.join(os.tmpdir(), `nds-yt-${crypto.randomUUID()}${req.extension}`);
      await fs.writeFile(tempFilePath, req.text, { encoding: 'utf8', mode: 0o600 });
      argv.push(tempFilePath);
    }

    argv.push(...req.cliArgs);

    const outcome = await new Promise<{
      exitCode: number | null;
      stdout: string;
      stderr: string;
      timedOut: boolean;
    }>((resolve, reject) => {
      const child = spawnFn('python3', argv, {
        cwd: skillDir,
        shell: false,
        stdio: ['ignore', 'pipe', 'pipe'],
      });

      const stdoutChunks: Buffer[] = [];
      const stderrChunks: Buffer[] = [];
      let stdoutBytes = 0;
      let stderrBytes = 0;
      let timedOut = false;
      let settled = false;

      const timer = setTimeout(() => {
        timedOut = true;
        try {
          child.kill('SIGKILL');
        } catch {
          // Process may have already exited
        }
      }, timeoutMs);

      child.stdout?.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        stdoutBytes = appendCapped(stdoutChunks, stdoutBytes, buf, maxOutputBytes);
      });

      child.stderr?.on('data', (chunk: Buffer | string) => {
        const buf = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);
        stderrBytes = appendCapped(stderrChunks, stderrBytes, buf, maxOutputBytes);
      });

      child.on('error', (err) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        reject(err);
      });

      child.on('close', (code) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve({
          exitCode: code,
          stdout: Buffer.concat(stdoutChunks).toString('utf8'),
          stderr: Buffer.concat(stderrChunks).toString('utf8'),
          timedOut,
        });
      });
    });

    let parsedJson: unknown = null;
    if (req.usedJsonFlag && !outcome.timedOut && outcome.exitCode === 0 && outcome.stdout.trim().length > 0) {
      try {
        parsedJson = JSON.parse(outcome.stdout);
      } catch {
        parsedJson = null;
      }
    }

    return {
      exitCode: outcome.exitCode,
      stdout: outcome.stdout,
      stderr: outcome.stderr,
      timedOut: outcome.timedOut,
      json: parsedJson,
    };
  } finally {
    if (tempFilePath) {
      await fs.unlink(tempFilePath).catch(() => {
        // Ignore missing file on cleanup
      });
    }
  }
}
