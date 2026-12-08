import { mapLimit } from '../detect/concurrency.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { isMissing } from '../sources/coingecko/missing.ts';
import type { FollowedToken } from './schema.ts';

export interface Resolution {
  followed: FollowedToken[];
  /** Mints that are not a Coingecko coin. They are shown, never followed. */
  uncovered: string[];
}

/**
 * A mint is a coin when Coingecko's onchain token page links it to a coin id; a symbol never decides.
 * A coin in the stablecoin category is left out of both lists: nobody follows a dollar token's move.
 * Any failure other than a missing page throws, so a failed read never looks like an empty wallet.
 */
export async function resolveMints(
  source: CoingeckoSource,
  mints: readonly string[],
  concurrency: number,
): Promise<Resolution> {
  const stable = new Set((await source.stablecoins()).data.map((coin) => coin.id));
  const looked = await mapLimit(mints, concurrency, async (mint) => {
    try {
      return { mint, attributes: (await source.token(mint)).data.data.attributes };
    } catch (error) {
      if (isMissing(error)) return { mint, attributes: undefined };
      throw error;
    }
  });
  const resolution: Resolution = { followed: [], uncovered: [] };
  for (const { mint, attributes } of looked) {
    const coingeckoId = attributes?.coingecko_coin_id;
    if (!attributes || !coingeckoId) resolution.uncovered.push(mint);
    else if (!stable.has(coingeckoId)) {
      resolution.followed.push({
        mint,
        coingeckoId,
        symbol: attributes.symbol,
        name: attributes.name,
      });
    }
  }
  return resolution;
}
