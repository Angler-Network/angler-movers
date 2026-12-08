import { access, cp, mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { MANIFEST_FILE, readManifest } from '../manifest.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { recordGrades } from './grades.ts';
import { NothingRecordedError } from './run.ts';
import { writeJson } from './staging.ts';
import { committed } from './testing.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A copy of the committed set with no grading candles recorded yet, as the staging directory of a run. */
async function staging() {
  const dir = await mkdtemp(join(tmpdir(), 'grades-staging-'));
  dirs.push(dir);
  await cp(fixturesRoot(committed), dir, { recursive: true });
  const manifest = await readManifest(dir);
  const tokens = manifest.tokens.map(({ gradesRecordedAt: _, ...token }) => token);
  await writeJson(dir, MANIFEST_FILE, { ...manifest, tokens });
  return { dir, config: loadConfig({ MOVERS_FIXTURES_DIR: dir }) };
}

function recorderSource() {
  const requests: { pool: string; beforeTimestamp?: number | undefined }[] = [];
  const live: { coingecko: Pick<CoingeckoSource, 'ohlcv'> } = {
    coingecko: {
      async ohlcv(pool, options) {
        requests.push({ pool, beforeTimestamp: options.beforeTimestamp });
        return {
          data: { data: { attributes: { ohlcv_list: [] } } },
          endpoint: '',
          pageUrl: '',
          fixture: `ohlcv/${pool}.minute.5.json`,
        };
      },
    },
  };
  return { live, requests };
}

describe('recordGrades', () => {
  it('records the candles of every note whose hour is over and stamps the manifest', async () => {
    const { dir, config } = await staging();
    const { live, requests } = recorderSource();
    const now = new Date(Date.now() + 86_400_000);
    const manifest = await recordGrades(config, live, { now, warn: () => undefined });

    expect(requests.length).toBeGreaterThan(0);
    for (const { pool, beforeTimestamp } of requests) {
      await access(join(dir, `coingecko/ohlcv/${pool}.minute.5.json`));
      expect(beforeTimestamp).toBeGreaterThan(0);
    }
    expect(manifest.tokens.filter((t) => t.gradesRecordedAt)).toHaveLength(requests.length);
    const stored = JSON.parse(await readFile(join(dir, MANIFEST_FILE), 'utf8'));
    expect(stored.tokens.some((t: { gradesRecordedAt?: string }) => t.gradesRecordedAt)).toBe(true);
  });

  it('does not read again the candles of a token that has them', async () => {
    const { config } = await staging();
    const { live, requests } = recorderSource();
    const first = await recordGrades(config, live, {
      now: new Date(Date.now() + 86_400_000),
      warn: () => undefined,
    });
    expect(first.tokens.some((t) => t.gradesRecordedAt)).toBe(true);
    const before = requests.length;
    await expect(
      recordGrades(config, live, { now: new Date(Date.now() + 86_400_000), warn: () => undefined }),
    ).rejects.toThrow(NothingRecordedError);
    expect(requests.length).toBe(before);
  });

  it('records nothing and throws when no hour is over yet', async () => {
    const { config } = await staging();
    const { live, requests } = recorderSource();
    const early = new Date(Date.parse((await readManifest(fixturesRoot(config))).recordedAt));
    await expect(recordGrades(config, live, { now: early, warn: () => undefined })).rejects.toThrow(
      NothingRecordedError,
    );
    expect(requests).toHaveLength(0);
  });
});
