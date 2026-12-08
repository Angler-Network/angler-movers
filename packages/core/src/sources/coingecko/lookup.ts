import { FixtureError } from '../../fixtures.ts';
import { HttpError } from '../../http.ts';
import type { CoingeckoSource } from './source.ts';

const NOT_FOUND = 404;

/** A coin with no page (no fixture in demo mode, 404 live) has no mint to explain: skip it quietly. */
export async function lookupMint(
  source: CoingeckoSource,
  id: string,
  network: string,
): Promise<string | undefined> {
  try {
    return (await source.coin(id)).data.platforms[network] ?? undefined;
  } catch (error) {
    if (
      error instanceof FixtureError ||
      (error instanceof HttpError && error.status === NOT_FOUND)
    ) {
      return undefined;
    }
    throw error;
  }
}
