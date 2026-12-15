import type { GradeConfig } from '../../grade/config.ts';
import { endedSlot, lastPrice, type Series } from '../replay/series.ts';
import { round } from './round.ts';
import type { BacktestLabel } from './row-schema.ts';

const RETURN_DECIMALS = 4;
const PERCENT = 100;

type Lookup = { usd: number } | { reason: 'missing' | 'too_old' };

/** The grader's price rule (`priceAt`): the last candle that ended at or before the time, if it ended recently enough. */
export function gradedPrice(series: Series, atSec: number, maxAgeSec: number): Lookup {
  const point = lastPrice(series, atSec);
  if (!point) return { reason: 'missing' };
  return atSec - point.endSec > maxAgeSec ? { reason: 'too_old' } : { usd: point.usd };
}

/** The deepest drop and the highest rise of the candles that opened in the hour after the move, against the start price. */
function extremes(series: Series, fromSec: number, toSec: number, startUsd: number) {
  const first = Math.max(0, Math.ceil((fromSec - series.firstSec) / series.stepSec));
  let lowest = Number.POSITIVE_INFINITY;
  let highest = Number.NEGATIVE_INFINITY;
  for (let slot = first; slot <= endedSlot(series, toSec); slot++) {
    const low = series.low[slot] as number;
    const high = series.high[slot] as number;
    if (Number.isNaN(low) || low <= 0) continue;
    lowest = Math.min(lowest, low);
    highest = Math.max(highest, high);
  }
  if (!Number.isFinite(lowest)) return { maxDropPct: null, maxRisePct: null };
  return {
    maxDropPct: round(Math.min(0, (lowest / startUsd - 1) * PERCENT), RETURN_DECIMALS),
    maxRisePct: round(Math.max(0, (highest / startUsd - 1) * PERCENT), RETURN_DECIMALS),
  };
}

/** What the grader would find in the hour after a move at `moveSec`, plus the extremes of that hour. */
export function labelMove(
  series: Series,
  moveSec: number,
  { delaySec, maxCandleAgeSec }: Pick<GradeConfig, 'delaySec' | 'maxCandleAgeSec'>,
): BacktestLabel {
  const start = gradedPrice(series, moveSec, maxCandleAgeSec);
  if ('reason' in start) return { status: 'ungraded', reason: `start_${start.reason}` };
  const end = gradedPrice(series, moveSec + delaySec, maxCandleAgeSec);
  if ('reason' in end) return { status: 'ungraded', reason: `end_${end.reason}` };
  return {
    status: 'graded',
    startUsd: start.usd,
    endUsd: end.usd,
    returnPct: round((end.usd / start.usd - 1) * PERCENT, RETURN_DECIMALS),
    ...extremes(series, moveSec, moveSec + delaySec, start.usd),
  };
}
