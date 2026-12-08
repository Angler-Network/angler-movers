import type { Config } from '../config.ts';
import { FixtureMissingError, fixturesRoot } from '../fixtures.ts';
import { readManifest } from '../manifest.ts';

export class DemoNotRecordedError extends Error {
  override name = 'DemoNotRecordedError';
}

/** The tokens demo mode has recorded data for, read from the manifest. */
export async function recordedSymbols(config: Config): Promise<string[]> {
  return (await readManifest(fixturesRoot(config))).tokens.map((token) => token.symbol);
}

/**
 * In demo mode a token that was not recorded has no fixture, and the missing file is an internal
 * detail: say which tokens were recorded instead.
 */
export async function demoOnly<T>(
  config: Config,
  query: string,
  run: () => Promise<T>,
): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!config.demoMode || !(error instanceof FixtureMissingError)) throw error;
    const { tokens } = await readManifest(fixturesRoot(config));
    // A recorded token with a file missing is a broken recording, not an unrecorded token: say so.
    const wanted = query.toLowerCase();
    if (tokens.some(({ symbol, mint }) => mint === query || symbol.toLowerCase() === wanted)) {
      throw error;
    }
    throw new DemoNotRecordedError(
      `Demo mode has recorded data for ${tokens.map((token) => token.symbol).join(', ')} only. Set DEMO_MODE=false and add your keys to explain other tokens.`,
    );
  }
}
