import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { loadConfig } from '../config/config.ts';
import { fetchJson } from '../util/net/http.ts';
import { observeServices } from './observe.ts';
import { recordStatus } from './recorder.ts';
import { pausedParts, readStatus } from './report.ts';

const NOW = Date.parse('2026-12-11T12:00:00.000Z');
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

let dir: string | undefined;
afterEach(async () => {
  observeServices(undefined);
  vi.unstubAllGlobals();
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

async function liveConfig() {
  dir = await mkdtemp(join(tmpdir(), 'movers-status-'));
  return loadConfig({
    DEMO_MODE: 'false',
    MOVERS_DATA_DIR: dir,
    LLM_API_KEY: 'x',
    LLM_MODEL: 'x',
    COINGECKO_API_KEY: 'x',
  });
}

describe('what the agent shows of its own state', () => {
  it('says "failing" for a service whose last call failed after its last answer, and names the paused part', async () => {
    const config = await liveConfig();
    await mkdir(join(config.dataDir, config.status.subdir), { recursive: true });
    const file = {
      passAt: at(2),
      tokens: 412,
      services: {
        llm: { okAt: at(90), failedAt: at(5) },
        coingecko: { okAt: at(1) },
        angler: { okAt: at(1), failedAt: at(60) },
      },
    };
    await writeFile(join(config.dataDir, config.status.subdir, 'watch.json'), JSON.stringify(file));
    const report = await readStatus(config, NOW);
    expect(report.running).toBe(true);
    expect(report.tokensWatched).toBe(412);
    expect(
      Object.fromEntries(Object.entries(report.services).map(([name, { state }]) => [name, state])),
    ).toEqual({ llm: 'failing', coingecko: 'ok', angler: 'ok', solana: 'unknown' });
    expect(pausedParts(report).map(({ service }) => service)).toEqual(['llm']);
    expect(pausedParts(report)[0]?.text).toContain('language model is not answering');
  });

  it('names how the newest failure failed, from the recorder, without a URL', async () => {
    const config = await liveConfig();
    const recorder = recordStatus(config, 'watch', () => NOW - 60_000);
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 429 }));
    await fetchJson(
      'https://example.test/v1/news?key=x',
      z.object({}),
      '/v1/news',
      'angler',
      1000,
    ).catch(() => undefined);
    await recorder.pass();
    recorder.stop();
    const { angler } = (await readStatus(config, NOW)).services;
    expect(angler).toEqual({
      state: 'failing',
      lastFailure: { at: at(1), reason: 'HTTP 429' },
    });
  });

  it('says the agent is not running when no watcher finished a pass within the limit', async () => {
    const config = await liveConfig();
    expect((await readStatus(config, NOW)).running).toBe(false);
    const recorder = recordStatus(config, 'watch', () => NOW - 3 * config.status.staleSec * 1000);
    await recorder.pass();
    const report = await readStatus(config, NOW);
    expect(report.running).toBe(false);
    expect(report.lastCheckAt).toBeDefined();
  });
});

describe('what a call tells the status', () => {
  const schema = z.object({});
  const call = (status: number) => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status }));
    return fetchJson('https://example.test/x', schema, 'x', 'coingecko', 1000).catch(
      () => undefined,
    );
  };

  it.each([
    [200, [true]],
    [404, [true]],
    [503, [false]],
    [401, [false]],
    [429, [false]],
  ])('HTTP %i from a service counts as answered: %j', async (status, expected) => {
    const seen: boolean[] = [];
    observeServices((_, answered) => seen.push(answered));
    await call(status);
    expect(seen).toEqual(expected);
  });

  it('says a call that ran out of time "timed out"', async () => {
    const failures: (string | undefined)[] = [];
    observeServices((_, __, failure) => failures.push(failure));
    vi.stubGlobal(
      'fetch',
      (_: string, init: RequestInit) =>
        new Promise((_resolve, reject) =>
          init.signal?.addEventListener('abort', () => reject(new Error('aborted'))),
        ),
    );
    await fetchJson('https://example.test/x', schema, 'x', 'angler', 5).catch(() => undefined);
    expect(failures).toEqual(['timed out']);
  });
});
