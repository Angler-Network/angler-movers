import { z } from 'zod';
import type { Trade } from '../prenews/index.ts';

const evidenceId = z.string().regex(/^e\d+$/);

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
  pool: evidenceId,
  trades: z.array(storedTradeSchema),
});
export type PoolTrades = z.infer<typeof poolTradesSchema>;

/** The trades from `from` up to, not including, `to`, without the ones the data flags as anomalous: the same set the figures are summed over. */
export function storedTrades(trades: readonly Trade[], from: number, to: number): StoredTrade[] {
  return trades
    .filter((trade) => !trade.anomalous && trade.at >= from && trade.at < to)
    .map(({ at, kind, usd, wallet, txHash }) => ({ at, kind, usd, wallet, tx: txHash }));
}
