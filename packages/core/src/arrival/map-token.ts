import { AmbiguousTokenError, tokenFromSymbol } from '../explain/index.ts';
import type { TokenRef } from '../model.ts';
import { type CoingeckoSource, InvalidIdError, isMissing } from '../sources/coingecko/index.ts';

export type TokenMapping = { token: TokenRef } | { skip: string };

/**
 * The Solana token that a news tag names, by Coingecko search and coin page. `name` is the coin
 * name Angler gives for the tag. A tag that names no ranked Solana token, or more than one, is
 * skipped with the reason: the arrival never guesses.
 * Any other failure (a timeout, a 5xx) throws, so the item is tried again.
 */
export async function mapSymbol(
  source: CoingeckoSource,
  symbol: string,
  network: string,
  concurrency: number,
  name?: string,
): Promise<TokenMapping> {
  try {
    const token = await tokenFromSymbol(source, symbol, network, concurrency, name);
    if (token) return { token };
    return { skip: `no ranked Coingecko coin${name ? ` named ${name}` : ''} with a Solana mint` };
  } catch (error) {
    if (error instanceof AmbiguousTokenError) return { skip: error.message };
    if (error instanceof InvalidIdError || isMissing(error)) {
      return { skip: 'Coingecko has no data for it' };
    }
    throw error;
  }
}
