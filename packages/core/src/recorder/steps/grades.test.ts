import { access, cp, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { committed } from '../../testing/recorder.ts';
import { tempDir } from '../../testing/temp-dir.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { MANIFEST_FILE, readManifest } from '../../util/files/manifest.ts';
import { writeJson } from '../io/staging.ts';
import { recordGrades } from './grades.ts';
import { NothingRecordedError } from './run.ts';

/** A copy of the committed set with no grading candles recorded yet, as the staging directory of a run. */
async function staging() {
  const dir = await tempDir('grades-staging-');
  await cp(fixturesRoot(committed), dir, { recursive: true });
  const manifest = await readManifest(dir);
  const tokens = manifest.tokens.map(({ gradesRecordedAt: _, ...token }) => token);
  await writeJson(dir, MANIFEST_FILE, { ...manifest, tokens });
  return { dir, config: loadConfig({ MOVERS_FIXTURES_DIR: dir }) };
}

/** The routes the recorder reads: candles that are made up from the time asked for, no trades, no pool list. */
function recorderSource() {
  const requests: { pool: string; beforeTimestamp?: number | undefined; limit?: number }[] = [];
  const live: {
    coingecko: Pick<CoingeckoSource, 'ohlcv' | 'trades' | 'tokenPools' | 'poolPageUrl'>;
  } = {
    coingecko: {
      poolPageUrl: (pool) => `https://www.geckoterminal.com/solana/pools/${pool}`,
      async ohlcv(pool, options) {
        requests.push({ pool, beforeTimestamp: options.beforeTimestamp, limit: options.limit });
        const before = Math.floor((options.beforeTimestamp ?? 0) / 300) * 300;
        const list = Array.from({ length: options.limit ?? 0 }, (_, i) => {
          const price = 1 + 0.2 * Math.sin(i / 7);
          return [before - (i + 1) * 300, price, price * 1.01, price * 0.99, price, 100];
        });
        return {
          data: { data: { attributes: { ohlcv_list: list } } },
          endpoint: '',
          pageUrl: '',
          fixture: `ohlcv/${pool}.minute.5.json`,
        } as Awaited<ReturnType<CoingeckoSource['ohlcv']>>;
      },
      trades: async () => {
        throw new Error('no trades');
      },
      tokenPools: async () =>
        ({ data: { data: [] } }) as unknown as Awaited<ReturnType<CoingeckoSource['tokenPools']>>,
    },
  };
  return { live, requests };
}

describe('recordGrades', () => {
  it('records the candles of every note whose hour is over, from two days before the note, and stamps the manifest', async () => {
    const { dir, config } = await staging();
    const { live, requests } = recorderSource();
    const now = new Date(Date.now() + 86_400_000);
    const manifest = await recordGrades(config, live, { now, warn: () => undefined });

    expect(requests.length).toBeGreaterThan(0);
    for (const { pool, beforeTimestamp, limit } of requests) {
      await access(join(dir, `coingecko/ohlcv/${pool}.minute.5.json`));
      expect(beforeTimestamp).toBeGreaterThan(0);
      // The one file holds the two days the features look back over and the hour that is graded.
      expect(limit).toBeGreaterThan(config.grade.delaySec / config.grade.candleSec + 570);
    }
    expect(manifest.tokens.filter((t) => t.gradesRecordedAt)).toHaveLength(requests.length);
    const stored = JSON.parse(await readFile(join(dir, MANIFEST_FILE), 'utf8'));
    expect(stored.tokens.some((t: { gradesRecordedAt?: string }) => t.gradesRecordedAt)).toBe(true);
  });

  it('does not read again the candles of a token that has them', async () => {
    const { config } = await staging();
    const { live, requests } = recorderSource();
    const later = () => ({ now: new Date(Date.now() + 86_400_000), warn: () => undefined });
    const first = await recordGrades(config, live, later());
    expect(first.tokens.some((t) => t.gradesRecordedAt)).toBe(true);
    const before = requests.length;
    await expect(recordGrades(config, live, later())).rejects.toThrow(NothingRecordedError);
    expect(requests).toHaveLength(before);
  });
});
