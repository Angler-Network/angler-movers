import type { z } from 'zod';
import type { GradeConfig } from '../grade/config.ts';
import type { Move } from '../model.ts';
import { MS_PER_SEC } from '../time.ts';
import { asOfMove } from './features.ts';
import { labelMove } from './label.ts';
import type { PoolRef, tokenInfoFileSchema, tradesFileSchema } from './raw.ts';
import type { FoundMove } from './replay.ts';
import { round } from './round.ts';
import type { BacktestRow } from './row-schema.ts';
import type { Series } from './series.ts';

const USD_DECIMALS = 2;

type TradesFile = z.infer<typeof tradesFileSchema>;
type TokenInfoFile = z.infer<typeof tokenInfoFileSchema>;

/** The flow of the trades the route still holds, up to the move; null when fewer than `minTrades` are at or before it. */
export function tradesAsOf(
  file: TradesFile | undefined,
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

function todayOf(pool: PoolRef, info: TokenInfoFile | undefined): BacktestRow['today'] {
  const attributes = info?.info?.data.attributes;
  const holders = attributes?.holders;
  return {
    reserveUsd: pool.reserveUsd,
    fdvUsd: pool.fdvUsd,
    marketCapUsd: pool.marketCapUsd,
    holderCount: holders?.count ?? null,
    top10SharePct: holders?.distribution_percentage.top_10 ?? null,
    mintAuthoritySet: attributes ? attributes.mint_authority !== null : null,
    freezeAuthoritySet: attributes ? attributes.freeze_authority !== null : null,
  };
}

export interface RowInput {
  pool: PoolRef;
  series: Series;
  move: FoundMove;
  windowsSec: Record<Move['window'], number>;
  grade: Pick<GradeConfig, 'delaySec' | 'maxCandleAgeSec'>;
  minTrades: number;
  info?: TokenInfoFile;
  trades?: TradesFile;
}

/** One row of the table, or undefined when the candles hold no price at the move. */
export function buildRow({
  pool,
  series,
  move,
  windowsSec,
  grade,
  minTrades,
  info,
  trades,
}: RowInput): BacktestRow | undefined {
  const asOf = asOfMove(series, move.moveSec, windowsSec[move.window], pool.createdAt);
  if (!asOf) return undefined;
  return {
    id: `${pool.pool}:${move.moveSec}`,
    pool: pool.pool,
    mint: pool.mint,
    symbol: pool.symbol,
    window: move.window,
    moveDirection: move.changePct > 0 ? 'up' : 'down',
    moveAt: new Date(move.moveSec * MS_PER_SEC).toISOString(),
    asOf,
    today: todayOf(pool, info),
    trades: tradesAsOf(trades, move.moveSec, minTrades),
    label: labelMove(series, move.moveSec, grade),
  };
}
