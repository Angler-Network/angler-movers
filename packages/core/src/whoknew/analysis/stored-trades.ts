import { z } from 'zod';
import { evidenceIdSchema } from '../../data-model.ts';
import type { Trade } from '../../trades-before-news/index.ts';

/** One swap of the window or the baseline, as a figure of the note is a sum of them. */
export const storedTradeSchema = z.object({
  /** Block time, epoch ms. */
  at: z.number().int(),
  kind: z.enum(['buy', 'sell']),
  usd: z.number().nonnegative(),
  /** The wallet that signed; absent when the response named none. */
  wallet: z.string().nullable(),
  tx: z.string(),
});
export type StoredTrade = z.infer<typeof storedTradeSchema>;

/** The trades of one pool that the figures of its summary add up. */
export const poolTradesSchema = z.object({
  /** The evidence item of the pool address. */
  pool: evidenceIdSchema,
  trades: z.array(storedTradeSchema),
  /** The pool had more trades than the note keeps: these are the largest, and no figure is shown as their sum. */
  cut: z.literal(true).optional(),
});
export type PoolTrades = z.infer<typeof poolTradesSchema>;

/**
 * The trades from `from` up to, not including, `to`, without the ones the data flags as anomalous:
 * the same set the figures are summed over. A pool with more than `max` of them keeps the largest,
 * in time order, and says so.
 */
export function storedTrades(
  trades: readonly Trade[],
  from: number,
  to: number,
  max: number,
): Omit<PoolTrades, 'pool'> {
  const all = trades
    .filter((trade) => !trade.anomalous && trade.at >= from && trade.at < to)
    .map(({ at, kind, usd, wallet, txHash }) => ({ at, kind, usd, wallet, tx: txHash }));
  if (all.length <= max) return { trades: all };
  const kept = [...all].sort((a, b) => b.usd - a.usd).slice(0, max);
  return { trades: kept.sort((a, b) => a.at - b.at), cut: true };
}
