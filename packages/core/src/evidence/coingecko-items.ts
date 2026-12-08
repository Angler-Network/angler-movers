import type { Source } from '../model.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { type EvidenceDraft, entry } from './draft.ts';
import { type MoveWindow, SECONDS_PER_HOUR, WINDOWS } from './window.ts';

type Response<K extends keyof CoingeckoSource> = Awaited<ReturnType<CoingeckoSource[K]>>;
export type TokenResponse = Response<'token'>;
export type PoolsResponse = Response<'tokenPools'>;
export type OhlcvResponse = Response<'ohlcv'>;
export type TradesResponse = Response<'trades'>;
export type TopHoldersResponse = Response<'topHolders'>;
export type Pool = PoolsResponse['data']['data'][number];

/** Coingecko sends the shares with four decimals; a sum of floats keeps no more than that. */
const PCT_DECIMALS = 4;

/** Labels that later steps (the silent section, the expectation rule) look the items up by. */
export const LIQUIDITY_LABEL = 'Liquidity of the top pool';
export const PRICE_CHANGE_LABEL = 'Price change over the window';
export const BUY_TRADES_LABEL = 'Buy trades among the latest trades';
export const SELL_TRADES_LABEL = 'Sell trades among the latest trades';
const HOLDERS_COUNT_LABEL = 'Number of holders the share covers';
const HOLDERS_SHARE_LABEL = 'Share of the supply held by the largest holders';

export const sourceOf = (
  { endpoint, pageUrl }: { endpoint: string; pageUrl: string },
  at: string,
  url = pageUrl,
): Source => ({ provider: 'coingecko', url, endpoint, fetchedAt: at });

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

/**
 * The pools where the moved token is the base token, the most liquid first. A pool where it is the
 * quote token reports the price, trades and candles of the other token. The id of a base token is
 * `<network>_<mint>`.
 */
export function topPools(pools: readonly Pool[], mint: string, limit: number): Pool[] {
  return pools
    .filter((pool) => pool.relationships.base_token.data.id.endsWith(`_${mint}`))
    .sort((a, b) => b.attributes.reserve_in_usd - a.attributes.reserve_in_usd)
    .slice(0, limit);
}

export function topPool(pools: readonly Pool[], mint: string): Pool | undefined {
  return topPools(pools, mint, 1)[0];
}

/** `poolPage` is the page of this pool: the figures are the pool's, not the token's. */
export function poolItems(
  pool: Pool,
  response: PoolsResponse,
  poolPage: string,
  window: MoveWindow,
  at: string,
): EvidenceDraft[] {
  const { price_change_percentage, reserve_in_usd } = pool.attributes;
  const source = sourceOf(response, at, poolPage);
  return [
    ...entry(
      'price_change',
      PRICE_CHANGE_LABEL,
      price_change_percentage[WINDOWS[window].poolKey],
      'pct',
      source,
    ),
    ...entry('liquidity', LIQUIDITY_LABEL, reserve_in_usd, 'usd', source),
  ];
}

/**
 * High and low of the candles in the window, counted back from the newest candle. A pool that traded
 * for less than the window gives the candles it has; empty intervals have no candle, so counting
 * candles would reach back past the window.
 */
export function ohlcvItems(
  response: OhlcvResponse,
  window: MoveWindow,
  at: string,
): EvidenceDraft[] {
  const all = response.data.data.attributes.ohlcv_list;
  if (all.length === 0) return [];
  const newest = Math.max(...all.map(([time]) => time));
  const from = newest - WINDOWS[window].hours * SECONDS_PER_HOUR;
  const candles = all.filter(([time]) => time > from);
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
    ...entry('trades', BUY_TRADES_LABEL, buys, 'count', source),
    ...entry('trades', SELL_TRADES_LABEL, trades.length - buys, 'count', source),
  ];
}

/**
 * The share Coingecko lists for each holder, added up, and how many holders it covers: the route can
 * return fewer than asked. A token with no listed holder gives no item.
 */
export function topHolderItems(response: TopHoldersResponse, at: string): EvidenceDraft[] {
  const held = holderShare(response);
  if (!held) return [];
  const source = sourceOf(response, at);
  return [
    ...entry('holders', HOLDERS_COUNT_LABEL, held.count, 'count', source),
    ...entry('holders', HOLDERS_SHARE_LABEL, held.sharePct, 'pct', source),
  ];
}

/** The holders the list has and the share of the supply they own together; none for an empty list. */
export function holderShare(
  response: TopHoldersResponse,
): { count: number; sharePct: number } | undefined {
  const { holders } = response.data.data.attributes;
  if (holders.length === 0) return undefined;
  const share = holders.reduce((sum, holder) => sum + holder.percentage, 0);
  return { count: holders.length, sharePct: Number(share.toFixed(PCT_DECIMALS)) };
}
