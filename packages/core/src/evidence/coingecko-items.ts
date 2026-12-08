import type { Source } from '../model.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { type EvidenceDraft, entry } from './draft.ts';
import { type MoveWindow, WINDOWS } from './window.ts';

type Response<K extends keyof CoingeckoSource> = Awaited<ReturnType<CoingeckoSource[K]>>;
export type TokenResponse = Response<'token'>;
export type PoolsResponse = Response<'tokenPools'>;
export type OhlcvResponse = Response<'ohlcv'>;
export type TradesResponse = Response<'trades'>;
export type Pool = PoolsResponse['data']['data'][number];

const sourceOf = ({ endpoint, pageUrl }: Response<keyof CoingeckoSource>, at: string): Source => ({
  provider: 'coingecko',
  url: pageUrl,
  endpoint,
  fetchedAt: at,
});

export function tokenItems(response: TokenResponse, at: string): EvidenceDraft[] {
  const attributes = response.data.data.attributes;
  const source = sourceOf(response, at);
  const cap =
    attributes.market_cap_usd !== null
      ? { label: 'Market cap', value: attributes.market_cap_usd }
      : { label: 'Fully diluted valuation', value: attributes.fdv_usd };
  return [
    ...entry('price', 'Price', attributes.price_usd, 'usd', source),
    ...entry(
      'volume',
      'Trading volume over the last day',
      attributes.volume_usd.h24,
      'usd',
      source,
    ),
    ...entry('market_cap', cap.label, cap.value, 'usd', source),
  ];
}

/** The pool with the most liquidity. Coingecko orders pools by its own score, which can differ. */
export function topPool(pools: readonly Pool[]): Pool | undefined {
  return pools.reduce<Pool | undefined>(
    (best, pool) =>
      !best || pool.attributes.reserve_in_usd > best.attributes.reserve_in_usd ? pool : best,
    undefined,
  );
}

export function poolItems(
  pool: Pool,
  response: PoolsResponse,
  window: MoveWindow,
  at: string,
): EvidenceDraft[] {
  const { price_change_percentage, reserve_in_usd } = pool.attributes;
  const source = sourceOf(response, at);
  return [
    ...entry(
      'price_change',
      'Price change over the window',
      price_change_percentage[WINDOWS[window].poolKey],
      'pct',
      source,
    ),
    ...entry('liquidity', 'Liquidity of the top pool', reserve_in_usd, 'usd', source),
  ];
}

/** High and low over the window: the newest candles, as many as the window has hours. */
export function ohlcvItems(
  response: OhlcvResponse,
  window: MoveWindow,
  at: string,
): EvidenceDraft[] {
  const candles = [...response.data.data.attributes.ohlcv_list]
    .sort((a, b) => b[0] - a[0])
    .slice(0, WINDOWS[window].hours);
  if (candles.length === 0) return [];
  const source = sourceOf(response, at);
  const high = Math.max(...candles.map(([, , candleHigh]) => candleHigh));
  const low = Math.min(...candles.map(([, , , candleLow]) => candleLow));
  return [
    ...entry('ohlcv', 'Highest price over the window', high, 'usd', source),
    ...entry('ohlcv', 'Lowest price over the window', low, 'usd', source),
  ];
}

export function tradeItems(response: TradesResponse, at: string): EvidenceDraft[] {
  const trades = response.data.data;
  if (trades.length === 0) return [];
  const source = sourceOf(response, at);
  const buys = trades.filter((trade) => trade.attributes.kind === 'buy').length;
  return [
    ...entry('trades', 'Buy trades among the latest trades', buys, 'count', source),
    ...entry(
      'trades',
      'Sell trades among the latest trades',
      trades.length - buys,
      'count',
      source,
    ),
  ];
}
