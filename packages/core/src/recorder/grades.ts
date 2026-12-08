import type { Config } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { readyAt } from '../grade/grade.ts';
import { candleRequest, expectReaction } from '../grade/index.ts';
import { MANIFEST_FILE, type Manifest, readManifest } from '../manifest.ts';
import { llmFixturesDir, loadNoteFixtures } from '../note/fixtures.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { NothingRecordedError } from './run.ts';
import { writeJson } from './staging.ts';

/**
 * Adds the candles that grade the recorded notes to the staging set: for each token with an
 * expectation, whose hour has ended, the minute candles of its pool around that hour. A token
 * recorded earlier is kept as it is; a token whose hour is not over is left for a later run.
 * Throws when no token is recorded, so the committed set stays as it is.
 */
export async function recordGrades(
  config: Config,
  live: { coingecko: Pick<CoingeckoSource, 'ohlcv'> },
  { now, warn }: { now: Date; warn: (message: string) => void },
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const manifest = await readManifest(fixturesRoot(config));
  const notes = await loadNoteFixtures(llmFixturesDir(config));

  const tokens: Manifest['tokens'] = [];
  let added = 0;
  for (const token of manifest.tokens) {
    const note = notes.find(({ move }) => move.token.mint === token.mint);
    const expectation = note && expectReaction(note.evidence, note.move.window, config.grade);
    if (token.gradesRecordedAt || !expectation) {
      if (!expectation) warn(`skipped ${token.symbol}: its evidence supports no expectation`);
      tokens.push(token);
      continue;
    }
    const ready = readyAt(expectation, config.grade);
    if (now < ready) {
      warn(`skipped ${token.symbol}: its hour is not over, run again after ${ready.toISOString()}`);
      tokens.push(token);
      continue;
    }
    const response = await live.coingecko.ohlcv(
      expectation.pool,
      candleRequest(config.grade, expectation.at),
    );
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
