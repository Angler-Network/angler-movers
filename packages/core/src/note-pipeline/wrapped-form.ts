import type { TokenRef } from '../data-model.ts';
import { type CoingeckoSource, lookupMint } from '../sources/coingecko/index.ts';
import { mapLimit } from '../util/concurrency.ts';

/** A wrapped coin is listed under its native coin's symbol with this prefix: SOL, WSOL. */
const WRAPPED_SYMBOL_PREFIX = 'w';
const WRAPPED_NAME = /^wrapped\b/i;

/**
 * The wrapped form of a native coin on the network, for a coin that has no mint of its own (SOL is
 * the native coin of Solana). The form is read from CoinGecko: a coin named "Wrapped ..." with the
 * symbol of the native coin behind a `w`, whose page lists a mint on the network. Undefined unless
 * exactly one coin qualifies, so a bridged copy never stands in for the coin silently.
 */
export async function wrappedForm(
  source: CoingeckoSource,
  symbol: string,
  network: string,
  concurrency: number,
): Promise<TokenRef | undefined> {
  const wanted = `${WRAPPED_SYMBOL_PREFIX}${symbol}`.toLowerCase();
  const { coins } = (await source.search(wanted)).data;
  const wrapped = coins.filter(
    (coin) => coin.symbol.toLowerCase() === wanted && WRAPPED_NAME.test(coin.name),
  );
  const mints = await mapLimit(wrapped, concurrency, (coin) =>
    lookupMint(source, coin.id, network),
  );
  const found = wrapped.flatMap((coin, i) => {
    const mint = mints[i];
    return mint ? [{ coin, mint }] : [];
  });
  const [only] = found;
  return found.length === 1 && only
    ? {
        symbol: only.coin.symbol.toUpperCase(),
        name: only.coin.name,
        mint: only.mint,
        coingeckoId: only.coin.id,
      }
    : undefined;
}
