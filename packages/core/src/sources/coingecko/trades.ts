import { tradesSchema } from './schemas.ts';
import type { Request } from './transport.ts';

export interface TradesOptions {
  /** Read past the response cache. A caller that states how far its data reaches needs this. */
  fresh?: boolean;
  /** Only trades above this value in USD: the same 300-trade cap then reaches further back. */
  minUsd?: number;
}

/** The trades of one pool, all of them or only the large ones, which have their own recorded file. */
export function tradesRequest(
  onchain: string,
  pool: string,
  { fresh, minUsd }: TradesOptions = {},
): Request<typeof tradesSchema> {
  const large = minUsd !== undefined;
  return {
    path: `${onchain}/pools/${pool}/trades`,
    query: large ? { trade_volume_in_usd_greater_than: minUsd } : {},
    schema: tradesSchema,
    fixture: `trades/${pool}${large ? '.large' : ''}.json`,
    ...(fresh && { fresh }),
  };
}
