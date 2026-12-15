import type { z } from 'zod';
import type { Move } from '../../data-model.ts';
import type { GradeConfig } from '../../grade/config.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { PoolRef, tokenInfoFileSchema, tradesFileSchema } from '../record/raw.ts';
import type { FoundMove } from '../replay/replay.ts';
import type { Series } from '../replay/series.ts';
import { featuresAt } from './features.ts';
import { labelMove } from './label.ts';
import type { BacktestRow } from './row-schema.ts';

type TradesFile = z.infer<typeof tradesFileSchema>;
type TokenInfoFile = z.infer<typeof tokenInfoFileSchema>;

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
  const features = featuresAt({
    series,
    atSec: move.moveSec,
    windowSec: windowsSec[move.window],
    createdAt: pool.createdAt,
    minTrades,
    trades,
  });
  if (!features) return undefined;
  return {
    id: `${pool.pool}:${move.moveSec}`,
    pool: pool.pool,
    mint: pool.mint,
    symbol: pool.symbol,
    window: move.window,
    moveDirection: move.changePct > 0 ? 'up' : 'down',
    moveAt: new Date(move.moveSec * MS_PER_SEC).toISOString(),
    asOf: features.asOf,
    today: todayOf(pool, info),
    trades: features.trades,
    label: labelMove(series, move.moveSec, grade),
  };
}
