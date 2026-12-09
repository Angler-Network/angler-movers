import { cp } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { MANIFEST_FILE, readManifest } from '../manifest.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { tempDir } from '../testing.ts';
import { recordGrades } from './grades.ts';
import { NothingRecordedError } from './run.ts';
import { writeJson } from './staging.ts';
import { committed } from './testing.ts';

/** A copy of the committed set with no grading candles recorded yet, as the staging directory of a run. */
async function staging() {
  const dir = await tempDir('grades-staging-');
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
  it('records nothing while no model states a call, and leaves the committed set as it is', async () => {
    const { config } = await staging();
    const { live, requests } = recorderSource();
    await expect(
      recordGrades(config, live, { now: new Date(Date.now() + 86_400_000), warn: () => undefined }),
    ).rejects.toThrow(NothingRecordedError);
    expect(requests).toEqual([]);
  });
});
