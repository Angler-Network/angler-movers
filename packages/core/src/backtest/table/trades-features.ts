import type { z } from 'zod';
import type { tradesSchema } from '../../sources/coingecko/schemas.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import { round } from './round.ts';
import type { BacktestRow } from './row-schema.ts';

const USD_DECIMALS = 2;

/** The flow of the trades the route still holds, up to the move; null when fewer than `minTrades` are at or before it. */
export function tradesAsOf(
  file: Pick<z.infer<typeof tradesSchema>, 'data'> | undefined,
  moveSec: number,
  minTrades: number,
): BacktestRow['trades'] {
  const used = (file?.data ?? [])
    .map((t) => t.attributes)
    .filter((t) => Date.parse(t.block_timestamp) <= moveSec * MS_PER_SEC);
  if (used.length < minTrades) return null;
  const usd = (kind: 'buy' | 'sell') =>
    round(
      used.filter((t) => t.kind === kind).reduce((sum, t) => sum + t.volume_in_usd, 0),
      USD_DECIMALS,
    );
  const senders = used.flatMap((t) => (t.tx_from_address ? [t.tx_from_address] : []));
  const oldest = Math.min(...used.map((t) => Date.parse(t.block_timestamp)));
  return {
    from: new Date(oldest).toISOString(),
    count: used.length,
    buys: used.filter((t) => t.kind === 'buy').length,
    sells: used.filter((t) => t.kind === 'sell').length,
    buyUsd: usd('buy'),
    sellUsd: usd('sell'),
    wallets: senders.length > 0 ? new Set(senders).size : null,
  };
}
