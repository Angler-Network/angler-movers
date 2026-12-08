import { isMissing } from './missing.ts';
import type { CoingeckoSource } from './source.ts';

/** A coin with no page (no fixture in demo mode, 404 live) has no mint to explain: skip it quietly. */
export async function lookupMint(
  source: CoingeckoSource,
  id: string,
  network: string,
): Promise<string | undefined> {
  try {
    return (await source.coin(id)).data.platforms[network] ?? undefined;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}
