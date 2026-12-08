import { z } from 'zod';
import { type Trade, tradeSchema } from './trade.ts';

/**
 * The trades of one pool that the buffer knows, and the time range they are complete for: no trade
 * of that range is missing. `from` and `to` are epoch milliseconds.
 */
export const seriesSchema = z.object({
  trades: z.array(tradeSchema),
  from: z.number().int(),
  to: z.number().int(),
  /** Key-free route that returned the newest response, for the source of every figure. */
  endpoint: z.string(),
});
export type Series = z.infer<typeof seriesSchema>;

/** One response of the trades route. `at` is the time just before the call. */
export interface Fetched {
  trades: readonly Trade[];
  at: number;
  endpoint: string;
}

export interface SeriesRules {
  /** The route lists trades of this long ago at most. */
  lookbackMs: number;
  /** The route returns this many trades at most. */
  pageMax: number;
  /** Block times have this resolution, so the oldest second of a full page can be cut. */
  resolutionMs: number;
  /** The buffer keeps this much history. */
  spanMs: number;
}

/**
 * How far back a response is complete. A full page stops at its oldest trade; a short page holds
 * every trade of the lookback, which a quiet pool does not fill.
 */
function reach(fetched: Fetched, rules: SeriesRules): number {
  if (fetched.trades.length < rules.pageMax) return fetched.at - rules.lookbackMs;
  const oldest = Math.min(...fetched.trades.map((trade) => trade.at));
  return oldest + rules.resolutionMs;
}

/**
 * Adds one response to a series. A response that does not reach back to the previous poll leaves a
 * hole: the series then restarts at the response, because trades from before a hole are not part of
 * a complete range. Trades repeat between polls, so they are merged by transaction hash. One
 * transaction can hold several swaps of a pool; this key keeps one of them.
 */
export function observe(
  previous: Series | undefined,
  fetched: Fetched,
  rules: SeriesRules,
): Series {
  const reaches = reach(fetched, rules);
  const continuous = previous !== undefined && reaches <= previous.to;
  const cutoff = fetched.at - rules.spanMs;
  const from = Math.max(continuous ? previous.from : reaches, cutoff);

  const byHash = new Map<string, Trade>();
  for (const trade of [...(continuous ? previous.trades : []), ...fetched.trades]) {
    if (trade.at >= from) byHash.set(trade.txHash, trade);
  }
  const trades = [...byHash.values()].sort((a, b) => a.at - b.at);
  return { trades, from, to: fetched.at, endpoint: fetched.endpoint };
}
