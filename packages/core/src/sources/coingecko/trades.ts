import { tradesRangeSchema, tradesSchema } from './schemas.ts';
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

export interface TradesRangeOptions {
  /** Seconds since the epoch. The route takes a UNIX time in seconds, or a date and minute with no seconds. */
  fromSec: number;
  toSec: number;
  /** Trades per page, at most what the route allows. */
  perPage: number;
  /** The `meta.next_cursor` of the previous page; absent for the first. */
  cursor?: string;
  /** Zero for the first page. Only later pages need their own name: demo mode reads the first page, which holds every page the recording followed. */
  page: number;
}

/** The trades of one pool between two times, newest first, 300 a page at most and no limit on how long ago. */
export function tradesRangeRequest(
  onchain: string,
  pool: string,
  { fromSec, toSec, perPage, cursor, page }: TradesRangeOptions,
): Request<typeof tradesRangeSchema> {
  return {
    path: `${onchain}/pools/${pool}/trades/range`,
    query: { from: fromSec, to: toSec, per_page: perPage, ...(cursor && { cursor }) },
    schema: tradesRangeSchema,
    fixture: `trades_range/${pool}.${fromSec}-${toSec}${page > 0 ? `.${page}` : ''}.json`,
    fresh: true,
  };
}
