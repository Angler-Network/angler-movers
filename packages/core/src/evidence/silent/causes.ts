import type { Series } from '../../trades-before-news/analysis/series.ts';
import type { Pool } from '../items/coingecko-types.ts';
import { holdsReserve, poolsByLiquidity } from '../items/pool-items.ts';

/**
 * The most liquid pool of the token created at most `maxAgeMs` before the move and holding at least
 * `minReserveUsd`; none if no pool is that young and that deep. A pool of a few dollars cannot move a
 * token, so it is no candidate.
 */
export function newPool(
  pools: readonly Pool[],
  mint: string,
  detectedAt: number,
  maxAgeMs: number,
  minReserveUsd: number,
): Pool | undefined {
  return poolsByLiquidity(pools, mint).find((pool) => {
    const { attributes } = pool;
    if (attributes.pool_created_at === null || !holdsReserve(pool, minReserveUsd)) return false;
    const age = detectedAt - Date.parse(attributes.pool_created_at);
    return age >= 0 && age <= maxAgeMs;
  });
}

export interface LargeFlow {
  count: number;
  buyCount: number;
  sellCount: number;
  buyUsd: number;
  sellUsd: number;
  firstTradeAt: number;
  lastTradeAt: number;
  /** The data is complete from the start of the window to its end. */
  coversWindow: boolean;
}

/**
 * The large trades inside the window of the move, the start included and the end left out. Anomalous
 * trades are dropped. `coversWindow` is true only when the range is proven. A window with fewer than `minCount` trades is no cause: it gives undefined.
 */
export function largeFlow(
  series: Series,
  windowStart: number,
  windowEnd: number,
  minCount: number,
  /** False when the series only holds the trades it was given, with no proof of what lies outside them. */
  rangeProven: boolean,
): LargeFlow | undefined {
  const trades = series.trades.filter(
    (trade) => !trade.anomalous && trade.at >= windowStart && trade.at < windowEnd,
  );
  if (trades.length === 0 || trades.length < minCount) return undefined;
  const times = trades.map((trade) => trade.at);
  const buys = trades.filter((trade) => trade.kind === 'buy');
  const sells = trades.filter((trade) => trade.kind === 'sell');
  const usd = (list: typeof trades) => list.reduce((sum, trade) => sum + trade.usd, 0);
  return {
    count: trades.length,
    buyCount: buys.length,
    sellCount: sells.length,
    buyUsd: usd(buys),
    sellUsd: usd(sells),
    firstTradeAt: Math.min(...times),
    lastTradeAt: Math.max(...times),
    coversWindow: rangeProven && series.from <= windowStart && series.to >= windowEnd,
  };
}
