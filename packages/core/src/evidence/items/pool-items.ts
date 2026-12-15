import type { Config } from '../../config/config.ts';
import { MS_PER_SEC, SEC_PER_HOUR } from '../../util/time.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';
import { CHANGE_SINCE_OPEN_LABEL } from './candle-items.ts';
import type { Pool, PoolsResponse } from './coingecko-types.ts';
import { sourceOf } from './source.ts';
import { type MoveWindow, WINDOWS } from './window.ts';

/** Labels that later steps (the silent section, the expectation rule) look the items up by. */
export const LIQUIDITY_LABEL = 'Liquidity of the top pool';
export const PRICE_CHANGE_LABEL = 'Price change of the top pool over the window';
export const PRICE_WINDOW_LABEL = 'Window of the price change';
export const POOL_CHOICE_LABEL = 'Top pool';
export const POOL_CREATED_LABEL = 'Creation time of the top pool, which is younger than the window';
export const POOL_VOLUME_LABEL = 'Trading volume of the top pool over the window';

/**
 * The pools where the moved token is the base token, the most liquid first. A pool where it is the
 * quote token reports the price, trades and candles of the other token. The id of a base token is
 * `<network>_<mint>`.
 */
export function poolsByLiquidity(pools: readonly Pool[], mint: string): Pool[] {
  return pools
    .filter((pool) => pool.relationships.base_token.data.id.endsWith(`_${mint}`))
    .sort((a, b) => (b.attributes.reserve_in_usd ?? 0) - (a.attributes.reserve_in_usd ?? 0));
}

/** A pool CoinGecko gives no reserve figure for holds no reserve: it is below every floor, zero included. */
export const holdsReserve = (pool: Pool, minReserveUsd: number): boolean => {
  const reserve = pool.attributes.reserve_in_usd;
  return reserve !== null && reserve >= minReserveUsd;
};

/** A pool with reserve and no trade has a price that does not move: its change says nothing about the token. */
export const tradedIn = (pool: Pool, window: MoveWindow): boolean => windowVolume(pool, window) > 0;

const windowVolume = (pool: Pool, window: MoveWindow): number =>
  pool.attributes.volume_usd[WINDOWS[window].poolKey];

/** The limits that make a pool the one a move is about. */
export type PoolFloors = Pick<Config['evidence'], 'poolMinReserveUsd' | 'poolMinVolumeShare'>;

/**
 * The most liquid pools that traded in the window. When no pool traded, the most liquid pools, as
 * there is nothing better to read. A pool with less than `minReserveUsd` in reserve is not a
 * candidate: its price moves on a few dollars.
 */
export function topPools(
  pools: readonly Pool[],
  mint: string,
  limit: number,
  window: MoveWindow = '24h',
  minReserveUsd = 0,
): Pool[] {
  const own = poolsByLiquidity(pools, mint).filter((pool) => holdsReserve(pool, minReserveUsd));
  const traded = own.filter((pool) => tradedIn(pool, window));
  return (traded.length > 0 ? traded : own).slice(0, limit);
}

/**
 * The pool a move is about: the most liquid pool above the reserve floor that traded in the window
 * and holds at least `poolMinVolumeShare` of the volume of the busiest one. The most liquid pool can
 * hold a few dollars of trades while another pool carries the market; its change, high and low then
 * come from a handful of trades. When no pool traded, the most liquid one.
 */
export function topPool(
  pools: readonly Pool[],
  mint: string,
  window: MoveWindow,
  floors: PoolFloors,
): Pool | undefined {
  const candidates = topPools(pools, mint, Infinity, window, floors.poolMinReserveUsd);
  const busiest = Math.max(...candidates.map((pool) => windowVolume(pool, window)));
  return candidates.find(
    (pool) => windowVolume(pool, window) >= busiest * floors.poolMinVolumeShare,
  );
}

/** The creation time of a pool that is younger than the window: its data starts there, not at the window start. */
export function youngPoolCreatedAt(pool: Pool, window: MoveWindow, at: string): string | undefined {
  const { pool_created_at: created } = pool.attributes;
  if (created === null) return undefined;
  const windowStart = Date.parse(at) - WINDOWS[window].hours * SEC_PER_HOUR * MS_PER_SEC;
  return Date.parse(created) > windowStart ? created : undefined;
}

/**
 * The pool items and the candle items of one pool. The change computed from the candles of a young
 * pool stands for the one CoinGecko reports for the window, so the evidence holds one change.
 */
export function poolWithCandles(
  poolDrafts: readonly EvidenceDraft[],
  candleDrafts: readonly EvidenceDraft[],
): EvidenceDraft[] {
  const computed = candleDrafts.some((draft) => draft.label === CHANGE_SINCE_OPEN_LABEL);
  return [
    ...poolDrafts.filter((draft) => !(computed && draft.label === PRICE_CHANGE_LABEL)),
    ...candleDrafts,
  ];
}

/** A more liquid pool of the same token traded in the window, and was left out for its small share of the volume. */
const passedOver = (pool: Pool, response: PoolsResponse, window: MoveWindow): boolean =>
  response.data.data.some(
    (other) =>
      other.relationships.base_token.data.id === pool.relationships.base_token.data.id &&
      (other.attributes.reserve_in_usd ?? 0) > (pool.attributes.reserve_in_usd ?? 0) &&
      tradedIn(other, window),
  );

/** `poolPage` is the page of this pool: the figures are the pool's, not the token's. */
export function poolItems(
  pool: Pool,
  response: PoolsResponse,
  poolPage: string,
  window: MoveWindow,
  at: string,
): EvidenceDraft[] {
  const { price_change_percentage, reserve_in_usd, volume_usd, name } = pool.attributes;
  const source = sourceOf(response, at, poolPage);
  const createdAt = youngPoolCreatedAt(pool, window, at);
  const choice = tradedIn(pool, window)
    ? `${name}, the most liquid pool that traded${passedOver(pool, response, window) ? ' (more liquid pools with far less volume were skipped)' : ''}`
    : `${name}, the most liquid pool (no pool of the token traded in the window)`;
  const change = entry(
    'price_change',
    PRICE_CHANGE_LABEL,
    price_change_percentage[WINDOWS[window].poolKey],
    'pct',
    source,
  );
  return [
    ...change,
    ...(change.length > 0
      ? entry('window', PRICE_WINDOW_LABEL, WINDOWS[window].text, 'text', source)
      : []),
    ...entry('liquidity', LIQUIDITY_LABEL, reserve_in_usd, 'usd', source),
    ...entry('volume', POOL_VOLUME_LABEL, volume_usd[WINDOWS[window].poolKey], 'usd', source),
    ...entry('pool', POOL_CHOICE_LABEL, choice, 'text', source),
    ...(createdAt ? entry('pool', POOL_CREATED_LABEL, createdAt, 'time', source) : []),
  ];
}
