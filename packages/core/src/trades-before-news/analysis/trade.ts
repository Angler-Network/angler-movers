import { z } from 'zod';
import type { tradesSchema } from '../../sources/coingecko/schemas.ts';

/** One swap of a pool, as the buffer keeps it. Time is epoch milliseconds. */
export const tradeSchema = z.object({
  /** Tells swaps apart: a transaction can hold several swaps of one pool. */
  id: z.string(),
  txHash: z.string(),
  at: z.number().int(),
  kind: z.enum(['buy', 'sell']),
  usd: z.number().nonnegative(),
  /** Absent when the response had no `tx_from_address`: the trade counts in volume, not in wallets. */
  wallet: z.string().nullable(),
  anomalous: z.boolean(),
});
export type Trade = z.infer<typeof tradeSchema>;

export function toTrades(response: z.infer<typeof tradesSchema>): Trade[] {
  return response.data.map(({ attributes }) => ({
    id: [
      attributes.tx_hash,
      attributes.kind,
      attributes.from_token_amount,
      attributes.to_token_amount,
    ].join(':'),
    txHash: attributes.tx_hash,
    at: Date.parse(attributes.block_timestamp),
    kind: attributes.kind,
    usd: attributes.volume_in_usd,
    wallet: attributes.tx_from_address ?? null,
    anomalous: attributes.is_anomalous === true,
  }));
}
