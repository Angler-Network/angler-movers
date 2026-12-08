import { execFile } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { promisify } from 'node:util';
import { afterEach } from 'vitest';

export const repo = fileURLToPath(new URL('../', import.meta.url));
export const MAIN = join(repo, 'packages/cli/src/main.ts');
export const FIXTURES = join(repo, 'packages/core/fixtures');

/** What a judge has: the PATH and nothing else. No key, no `.env`, demo mode by default. */
export function cleanEnv(extra: Record<string, string> = {}): Record<string, string> {
  return { PATH: process.env.PATH ?? '', ...extra };
}

export type Recorded = { symbol: string; mint: string; silent?: true };

/** The tokens the recorded set holds, read from its manifest: no coin is named here. */
export async function recordedTokens(): Promise<Recorded[]> {
  const manifest = JSON.parse(await readFile(join(FIXTURES, 'manifest.json'), 'utf8')) as {
    tokens: Recorded[];
    wallet?: string;
  };
  return manifest.tokens;
}

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A fresh data directory, removed after the test. */
export async function dataDir(): Promise<string> {
  const dir = await mkdtemp(join(tmpdir(), 'movers-system-'));
  dirs.push(dir);
  return dir;
}

export type Finished = { code: number; stdout: string; stderr: string };

/** `movers <args>` as a user runs it: a new process of the real entry file. */
export async function movers(args: string[], env: Record<string, string>): Promise<Finished> {
  try {
    const { stdout, stderr } = await promisify(execFile)(process.execPath, [MAIN, ...args], {
      env,
      cwd: repo,
      timeout: 60_000,
    });
    return { code: 0, stdout, stderr };
  } catch (error) {
    const failed = error as { code?: number; stdout?: string; stderr?: string };
    return { code: failed.code ?? -1, stdout: failed.stdout ?? '', stderr: failed.stderr ?? '' };
  }
}
