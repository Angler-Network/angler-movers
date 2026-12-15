import type { Candle } from '../../grade/grading/grade.ts';

const OPEN = 1;
const HIGH = 2;
const LOW = 3;
const CLOSE = 4;
const VOLUME = 5;

/**
 * The candles of one pool on a fixed grid, so every lookup the replay makes (the price at a time,
 * the volume of a span) is O(1) instead of a scan of the list. A slot with no candle (a gap) has
 * NaN prices; nothing is filled in, except that `lastReal` tells the last real slot at or before one.
 */
export interface Series {
  firstSec: number;
  stepSec: number;
  length: number;
  /** The history starts at the first trade of the pool, not at the cut of the recording. */
  complete: boolean;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
  lastReal: Int32Array;
  /** Prefix sums over the slots: volume, and the count of slots with a trade. */
  volumeSum: Float64Array;
  activeSum: Int32Array;
}

/** A price and the time its candle ended. */
export interface PricePoint {
  usd: number;
  endSec: number;
  /** Index of the slot of the candle. */
  slot: number;
}

export function buildSeries(
  candles: readonly Candle[],
  stepSec: number,
  complete: boolean,
): Series | undefined {
  const onGrid = candles.filter((c) => c[0] % stepSec === 0 && c[CLOSE] > 0);
  const first = onGrid.reduce((min, c) => Math.min(min, c[0]), Number.POSITIVE_INFINITY);
  const last = onGrid.reduce((max, c) => Math.max(max, c[0]), Number.NEGATIVE_INFINITY);
  if (onGrid.length === 0) return undefined;
  const length = (last - first) / stepSec + 1;
  const series: Series = {
    firstSec: first,
    stepSec,
    length,
    complete,
    open: new Float64Array(length).fill(Number.NaN),
    high: new Float64Array(length).fill(Number.NaN),
    low: new Float64Array(length).fill(Number.NaN),
    close: new Float64Array(length).fill(Number.NaN),
    volume: new Float64Array(length),
    lastReal: new Int32Array(length).fill(-1),
    volumeSum: new Float64Array(length + 1),
    activeSum: new Int32Array(length + 1),
  };
  for (const candle of onGrid) {
    const i = (candle[0] - first) / stepSec;
    series.open[i] = candle[OPEN];
    series.high[i] = candle[HIGH];
    series.low[i] = candle[LOW];
    series.close[i] = candle[CLOSE];
    series.volume[i] = candle[VOLUME];
  }
  let real = -1;
  for (let i = 0; i < length; i++) {
    if (!Number.isNaN(series.close[i])) real = i;
    series.lastReal[i] = real;
    series.volumeSum[i + 1] = (series.volumeSum[i] ?? 0) + (series.volume[i] ?? 0);
    series.activeSum[i + 1] =
      (series.activeSum[i] ?? 0) +
      (!Number.isNaN(series.close[i]) && (series.volume[i] ?? 0) > 0 ? 1 : 0);
  }
  return series;
}

/** The last slot whose candle ended at or before `atSec`; -1 when none did, and the last slot when all did. */
export function endedSlot(series: Series, atSec: number): number {
  const slot = Math.floor((atSec - series.firstSec) / series.stepSec) - 1;
  return Math.min(slot, series.length - 1);
}

/** The close of the last real candle that ended at or before `atSec`, of any age. */
export function lastPrice(series: Series, atSec: number): PricePoint | undefined {
  const ended = endedSlot(series, atSec);
  const slot = ended < 0 ? -1 : (series.lastReal[ended] ?? -1);
  if (slot < 0) return undefined;
  return {
    usd: series.close[slot] as number,
    endSec: series.firstSec + (slot + 1) * series.stepSec,
    slot,
  };
}

/** Whether the candles hold what happened at `atSec`: they start before it, or they start at the pool's first trade. */
export const reaches = (series: Series, atSec: number): boolean =>
  series.complete || series.firstSec <= atSec;

/** Sum of the slots in `[fromSec, toSec)`, or undefined when the candles do not reach `fromSec`. */
export function sumOver(
  prefix: Float64Array | Int32Array,
  series: Series,
  fromSec: number,
  toSec: number,
): number | undefined {
  if (!reaches(series, fromSec)) return undefined;
  const from = Math.max(0, Math.ceil((fromSec - series.firstSec) / series.stepSec));
  const to = Math.max(from, endedSlot(series, toSec) + 1);
  return (prefix[to] ?? 0) - (prefix[from] ?? 0);
}
