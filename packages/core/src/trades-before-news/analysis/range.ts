import type { z } from 'zod';
import type { tradesRangeSchema } from '../../sources/coingecko/schemas.ts';
import type { Sourced } from '../../sources/coingecko/types.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { Series } from './series.ts';
import { type Trade, toTrades } from './trade.ts';

/** What one read of the range route asked for and when it ran. */
export interface RangeRead {
  /** The range asked for, epoch ms. */
  fromMs: number;
  toMs: number;
  /** When the response was read, less the lag the route needs to index a trade. */
  indexedUntilMs: number;
}

/**
 * The trades of a range read as a series. The route lists the newest trades first, so a read that
 * stopped on its page limit holds the end of the range and lacks the start: the series then starts
 * at its oldest trade, one block-time second later, because that second may be cut. A range whose
 * end the route had not indexed yet ends where the index did.
 */
export function rangeSeries(
  response: Sourced<z.infer<typeof tradesRangeSchema>>,
  { fromMs, toMs, indexedUntilMs }: RangeRead,
): Series {
  const byId = new Map<string, Trade>();
  for (const trade of toTrades(response.data)) byId.set(trade.id, trade);
  const all = [...byId.values()].sort((a, b) => a.at - b.at);
  const cut = response.data.meta.next_cursor !== null && all.length > 0;
  const from = cut ? Math.max(fromMs, (all[0]?.at ?? fromMs) + MS_PER_SEC) : fromMs;
  return {
    trades: all.filter((trade) => trade.at >= from),
    from,
    to: Math.min(toMs, indexedUntilMs),
    endpoint: response.endpoint,
  };
}
