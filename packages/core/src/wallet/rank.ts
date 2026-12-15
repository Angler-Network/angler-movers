import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { isMissing } from '../sources/coingecko/missing.ts';
import { mapLimit } from '../util/concurrency.ts';
import { HttpError, SchemaError } from '../util/net/http.ts';
import type { Holding } from './accounts.ts';

/** A holding in whole tokens. Float precision is enough: it only orders mints. */
function uiAmount({ amount, decimals }: Holding): number {
  return Number(amount) / 10 ** decimals;
}

function chunks<T>(items: readonly T[], size: number): T[][] {
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) out.push(items.slice(i, i + size));
  return out;
}

/**
 * USD price of each mint CoinGecko prices. A batch CoinGecko refuses, cannot answer or sends in a
 * shape the schema rejects is left unpriced, so the ranking falls back to the token amount for it;
 * any other failure throws.
 */
async function priceMints(
  source: CoingeckoSource,
  mints: readonly string[],
  batchSize: number,
  concurrency: number,
): Promise<Map<string, number>> {
  const prices = new Map<string, number>();
  const answers = await mapLimit(chunks(mints, batchSize), concurrency, async (batch) => {
    try {
      return (await source.tokenPrices(batch)).data.data.attributes.token_prices;
    } catch (error) {
      if (isMissing(error) || error instanceof HttpError || error instanceof SchemaError) return {};
      throw error;
    }
  });
  for (const answer of answers) {
    for (const [mint, price] of Object.entries(answer))
      if (price !== null && price > 0) prices.set(mint, price);
  }
  return prices;
}

/**
 * The mints of a wallet, the most valuable first: token amount (base units over decimals) times the
 * CoinGecko USD price. A mint without a price comes after every priced one, by token amount. Raw
 * base units are never compared: a mint of 9 decimals would outrank a mint of 6 decimals worth more.
 */
export async function rankByValue(
  source: CoingeckoSource,
  holdings: ReadonlyMap<string, Holding>,
  batchSize: number,
  concurrency: number,
): Promise<string[]> {
  const prices = await priceMints(source, [...holdings.keys()], batchSize, concurrency);
  return orderByValue(holdings, prices);
}

/** The order of `rankByValue` for known prices. With no prices it is the order of the token amount. */
export function orderByValue(
  holdings: ReadonlyMap<string, Holding>,
  prices: ReadonlyMap<string, number>,
): string[] {
  const key = (mint: string): [number, number] => {
    const ui = uiAmount(holdings.get(mint) as Holding);
    const price = prices.get(mint);
    return price === undefined ? [0, ui] : [1, ui * price];
  };
  return [...holdings.keys()].sort((a, b) => {
    const [tierA, valueA] = key(a);
    const [tierB, valueB] = key(b);
    return tierB - tierA || valueB - valueA;
  });
}
