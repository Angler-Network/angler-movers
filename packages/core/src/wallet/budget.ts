export interface LookupPlan {
  /** Mints to look up, the first of the order below. */
  count: number;
  /** Price every holding first to order by value. False: the order is the token amount, which costs no call. */
  price: boolean;
}

interface Limits {
  /** Most mints looked up. */
  maxMints: number;
  /** Mints in one CoinGecko price call. */
  priceBatch: number;
  /** Most CoinGecko calls for the whole wallet. Absent: no limit but `maxMints`. */
  maxLookups?: number | undefined;
}

const CALLS_PER_MINT = 2;

/**
 * How many CoinGecko calls a wallet may cost. A mint costs two calls (token page, coin page) and
 * pricing a wallet costs one call per `priceBatch` holdings. When the pricing leaves room for no
 * mint, the wallet is not priced and its largest holdings by token amount are looked up instead.
 */
export function planLookups(
  held: number,
  { maxMints, priceBatch, maxLookups }: Limits,
): LookupPlan {
  if (maxLookups === undefined) return { count: Math.min(held, maxMints), price: held > maxMints };
  if (held <= maxMints && held * CALLS_PER_MINT <= maxLookups) return { count: held, price: false };
  const priceCalls = Math.ceil(held / priceBatch);
  const affordable = Math.floor((maxLookups - priceCalls) / CALLS_PER_MINT);
  if (affordable >= 1) return { count: Math.min(maxMints, affordable), price: true };
  return { count: Math.min(maxMints, Math.floor(maxLookups / CALLS_PER_MINT)), price: false };
}
