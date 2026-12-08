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
export async function demoOnly<T>(config: Config, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (!config.demoMode || !(error instanceof FixtureMissingError)) throw error;
    throw new DemoNotRecordedError(
      `Demo mode has recorded data for ${(await recordedSymbols(config)).join(', ')} only. Set DEMO_MODE=false and add your keys to explain other tokens.`,
    );
  }
}
