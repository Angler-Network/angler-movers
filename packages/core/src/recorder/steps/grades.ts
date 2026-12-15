import { featureCandleLimit } from '../../backtest/table/live.ts';
import type { Config } from '../../config/config.ts';
import { readyAt } from '../../grade/grading/grade.ts';
import { poolOf } from '../../grade/grading/pool.ts';
import { candleRequest, expectCalls } from '../../grade/index.ts';
import { llmFixturesDir, loadNoteFixtures } from '../../note/fixtures.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { MANIFEST_FILE, type Manifest, readManifest } from '../../util/files/manifest.ts';
import { writeJson } from '../io/staging.ts';
import { NothingRecordedError } from './run.ts';

const MARGIN_SEC = 1;

/**
 * Adds the candles that grade the recorded notes to the staging set: for each token with a note,
 * whose hour has ended, the 5-minute candles of its pool from two days before the note to the end of
 * its hour. The one file serves both uses in demo mode: the features of the calls read the candles up
 * to the note, and the grade reads the hour after it. A token whose calls cannot be made from them is
 * not recorded. A token recorded earlier is kept as it is; a token whose hour is not over is left for
 * a later run. Throws when no token is recorded, so the committed set stays as it is.
 */
export async function recordGrades(
  config: Config,
  live: { coingecko: Pick<CoingeckoSource, 'ohlcv' | 'trades' | 'tokenPools' | 'poolPageUrl'> },
  { now, warn }: { now: Date; warn: (message: string) => void },
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const manifest = await readManifest(fixturesRoot(config));
  const notes = await loadNoteFixtures(llmFixturesDir(config));
  const { grade } = config;

  const tokens: Manifest['tokens'] = [];
  let added = 0;
  for (const token of manifest.tokens) {
    const note = notes.find(({ move }) => move.token.mint === token.mint);
    const pool = note && poolOf(note.evidence);
    const at = note?.evidence.find((e) => e.kind === 'price_change')?.source.fetchedAt;
    if (token.gradesRecordedAt || !note || !pool || !at) {
      if (!token.gradesRecordedAt) warn(`skipped ${token.symbol}: no pool or time to grade from`);
      tokens.push(token);
      continue;
    }
    const ready = readyAt({ at }, grade);
    if (now < ready) {
      warn(`skipped ${token.symbol}: its hour is not over, run again after ${ready.toISOString()}`);
      tokens.push(token);
      continue;
    }
    const response = await live.coingecko.ohlcv(pool, {
      ...candleRequest(grade, at),
      limit: featureCandleLimit(config) + candleRequest(grade, at).limit,
      beforeTimestamp: candleRequest(grade, at).beforeTimestamp + MARGIN_SEC,
    });
    // The calls are made from the file that will be committed, so the demo agrees with the recording.
    const calls = await expectCalls(
      note.evidence,
      note.move,
      config,
      { ...live.coingecko, ohlcv: async () => response },
      warn,
    );
    if (!calls) {
      warn(`skipped ${token.symbol}: the calls cannot be made from its candles`);
      tokens.push(token);
      continue;
    }
    await writeJson(staging, `coingecko/${response.fixture}`, response.data);
    tokens.push({ ...token, gradesRecordedAt: now.toISOString() });
    added++;
    warn(`recorded the candles of ${token.symbol}`);
  }
  if (added === 0) throw new NothingRecordedError('No grading candles could be recorded');

  const updated: Manifest = { ...manifest, tokens };
  await writeJson(staging, MANIFEST_FILE, updated);
  return updated;
}
