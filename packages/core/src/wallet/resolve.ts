import { type CoingeckoSource, InvalidIdError } from '../sources/coingecko/index.ts';
import { isMissing } from '../sources/coingecko/missing.ts';
import { mapLimit } from '../util/concurrency.ts';
import { HttpError, SchemaError } from '../util/net/http.ts';
import { isStablecoin, stablecoinCategory } from '../util/stablecoin.ts';
import type { FollowedToken } from './schema.ts';

export interface Resolution {
  followed: FollowedToken[];
  /** Mints that are not a CoinGecko coin. They are shown, never followed. */
  uncovered: string[];
  /** Mints skipped because CoinGecko limited the calls. The rest of the wallet is still resolved. */
  rateLimited: number;
  /** Mints whose answer did not match the schema: skipped and counted, the rest of the wallet is still resolved. */
  unreadable: number;
  /** The mints behind `rateLimited` and `unreadable`: nothing is known about them from this run. */
  unchecked: string[];
}

const TOO_MANY_REQUESTS = 429;

type Lookup =
  | { kind: 'coin'; token: FollowedToken }
  | { kind: 'uncovered' | 'stablecoin' | 'rateLimited' | 'unreadable' };

/**
 * A mint is a coin when CoinGecko's onchain token page links it to a coin id; a symbol never decides.
 * The coin page then says whether it is a stablecoin, which is decided per coin by its categories: a
 * list of one category would stop at its first page and miss the small ones, and a bridged stablecoin
 * (the Wormhole USDT) is in "Bridged Stablecoin" and not in "Stablecoins". A coin whose page is
 * missing cannot be checked, so it is not followed. A 429 or an answer that does not match the schema
 * skips that mint and is counted; any other
 * failure throws, so a failed read never looks like an empty wallet.
 */
async function lookup(source: CoingeckoSource, matcher: RegExp, mint: string): Promise<Lookup> {
  try {
    const { attributes } = (await source.token(mint)).data.data;
    const coingeckoId = attributes.coingecko_coin_id;
    if (!coingeckoId) return { kind: 'uncovered' };
    const coin = (await source.coin(coingeckoId)).data;
    if (isStablecoin(coin.categories, matcher)) return { kind: 'stablecoin' };
    return {
      kind: 'coin',
      token: { mint, coingeckoId, symbol: attributes.symbol, name: attributes.name },
    };
  } catch (error) {
    if (isMissing(error) || error instanceof InvalidIdError) return { kind: 'uncovered' };
    if (error instanceof HttpError && error.status === TOO_MANY_REQUESTS) {
      return { kind: 'rateLimited' };
    }
    if (error instanceof SchemaError) return { kind: 'unreadable' };
    throw error;
  }
}

/** A stablecoin is left out of every list: nobody follows a dollar token's move. */
export async function resolveMints(
  source: CoingeckoSource,
  stablecoinCategorySuffix: string,
  mints: readonly string[],
  concurrency: number,
): Promise<Resolution> {
  const matcher = stablecoinCategory(stablecoinCategorySuffix);
  const looked = await mapLimit(mints, concurrency, (mint) => lookup(source, matcher, mint));
  const resolution: Resolution = {
    followed: [],
    uncovered: [],
    rateLimited: 0,
    unreadable: 0,
    unchecked: [],
  };
  looked.forEach((result, i) => {
    if (result.kind === 'coin') resolution.followed.push(result.token);
    else if (result.kind === 'uncovered') resolution.uncovered.push(mints[i] as string);
    else if (result.kind === 'rateLimited') resolution.rateLimited += 1;
    else if (result.kind === 'unreadable') resolution.unreadable += 1;
    if (result.kind === 'rateLimited' || result.kind === 'unreadable') {
      resolution.unchecked.push(mints[i] as string);
    }
  });
  return resolution;
}
