import type { Config } from '../config/config.ts';
import type { Move } from '../data-model.ts';
import { DemoFixtureError, loadDemoFixture } from '../note/index.ts';
import { FixtureMissingError, fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';

export class DemoNotRecordedError extends Error {
  override name = 'DemoNotRecordedError';
}

/** The tokens demo mode has recorded data for, read from the manifest. */
export async function recordedSymbols(config: Config): Promise<string[]> {
  return (await readManifest(fixturesRoot(config))).tokens.map((token) => token.symbol);
}

/**
 * The moves of the detector that demo mode can explain: the recorded tokens. The detector reads
 * trending pools too, and a listed move that `explain_token` refuses sends a client into an error.
 */
export async function recordedMoves(
  config: Config,
  moves: readonly Move[],
): Promise<{ moves: Move[]; left: number }> {
  const mints = new Set((await readManifest(fixturesRoot(config))).tokens.map(({ mint }) => mint));
  const kept = moves.filter((move) => mints.has(move.token.mint));
  return { moves: kept, left: moves.length - kept.length };
}

/**
 * In demo mode a token that was not recorded has no fixture, and the missing file is an internal
 * detail: say which tokens were recorded instead. The token of the Who knew event has market
 * fixtures but no recorded move: the same sentence, with the command that does work for it.
 */
export async function demoOnly<T>(
  config: Config,
  query: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    const unrecorded = error instanceof FixtureMissingError || error instanceof DemoFixtureError;
    if (!config.demoMode || !unrecorded) throw error;
    const { tokens, whoknew } = await readManifest(fixturesRoot(config));
    // A recorded token with a file missing is a broken recording, not an unrecorded token: say so.
    const wanted = query.toLowerCase();
    if (tokens.some(({ symbol, mint }) => mint === query || symbol.toLowerCase() === wanted)) {
      throw error;
    }
    const only = `Demo mode has recorded data for ${tokens.map((token) => token.symbol).join(', ')} only.`;
    const event =
      whoknew && (whoknew.mint === query || whoknew.symbol.toLowerCase() === wanted)
        ? ` ${whoknew.symbol} is the Who knew demo event, not a recorded move: movers whoknew ${whoknew.newsId}.`
        : '';
    throw new DemoNotRecordedError(
      `${only}${event} Set DEMO_MODE=false and add your keys to explain other tokens.`,
    );
  }
}

/**
 * A recording holds one window of a token. A note for another window would be the recorded note
 * again under a new id, so demo mode says which window it has and writes nothing.
 */
export async function recordedWindowOnly(config: Config, move: Move): Promise<void> {
  const recorded = (await loadDemoFixture(config, move)).move.window;
  if (recorded === move.window) return;
  throw new DemoNotRecordedError(
    `Demo mode has recorded data for the ${recorded} window of ${move.token.symbol} only. Set DEMO_MODE=false and add your keys to explain other windows.`,
  );
}
