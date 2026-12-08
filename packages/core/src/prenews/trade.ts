import { z } from 'zod';
import type { tradesSchema } from '../sources/coingecko/schemas.ts';

/** One swap of a pool, as the buffer keeps it. Time is epoch milliseconds. */
export const tradeSchema = z.object({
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
  return response.data.flatMap(({ attributes }) => {
    const at = Date.parse(attributes.block_timestamp);
    if (Number.isNaN(at)) return [];
    return [
      {
        txHash: attributes.tx_hash,
        at,
        kind: attributes.kind,
        usd: attributes.volume_in_usd,
        wallet: attributes.tx_from_address ?? null,
        anomalous: attributes.is_anomalous === true,
      },
    ];
  });
}
