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

/** What a first-time reader has: the PATH and nothing else. No key, no `.env`, demo mode by default. */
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

export type RecordedEvent = { newsId: number; symbol: string; mint: string };

/** The Who knew event the recorded set holds, read from its manifest. */
export async function recordedWhoKnew(): Promise<RecordedEvent> {
  const manifest = JSON.parse(await readFile(join(FIXTURES, 'manifest.json'), 'utf8')) as {
    whoknew?: RecordedEvent;
  };
  if (!manifest.whoknew) throw new Error('The recorded set has no Who knew event.');
  return manifest.whoknew;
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

/**
 * What a reader sees of a note once its links are removed (a Markdown, Discord or HTML link, with its
 * text). A figure is only ever a link, so no numeral may be left.
 */
export function withoutLinks(text: string): string {
  return text
    .replace(/<a\b[^>]*>.*?<\/a>/gs, '')
    .replace(/\[[^\]]*\]\(<[^>]*>\)/g, '')
    .replace(/\[[^\]]*\]\([^)]*\)/g, '')
    .replace(/<[^>]*>/g, '');
}

const ENTITIES: Record<string, string> = { amp: '&', lt: '<', gt: '>', quot: '"', '#x27': "'" };

/** The text a visitor reads: scripts, styles, comments and tags removed, entities decoded. */
export function visibleText(html: string): string {
  return html
    .replace(/<(script|style)\b.*?<\/\1>/gs, '')
    .replace(/<!--.*?-->/gs, '')
    .replace(/<[^>]*>/g, '')
    .replace(/&(amp|lt|gt|quot|#x27);/g, (_, name: string) => ENTITIES[name] ?? '')
    .replace(/\s+/g, ' ')
    .trim();
}
