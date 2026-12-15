import { SEC_PER_DAY, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import {
  endedSlot,
  lastPrice,
  type PricePoint,
  reaches,
  type Series,
  sumOver,
} from '../replay/series.ts';
import { round } from './round.ts';
import type { BacktestRow } from './row-schema.ts';
import { tradesAsOf } from './trades-features.ts';

type AsOf = BacktestRow['asOf'];

const PERCENT = 100;
const PCT_DECIMALS = 4;
const USD_DECIMALS = 2;
const HOURS = { h1: SEC_PER_HOUR, h6: 6 * SEC_PER_HOUR, h24: SEC_PER_DAY } as const;
const RECENT_MIN = { m5: 5, m15: 15, m30: 30 } as const;

const pct = (now: number, before: number): number =>
  round((now / before - 1) * PERCENT, PCT_DECIMALS);

/**
 * The change over `windowSec` at `atSec`, the way a pool reports it: the price now against the price one
 * window earlier. A pool whose history starts inside the window is read from its first candle (`sinceOpen`).
 * Undefined when the candles do not reach the start of the window.
 */
export function windowChange(
  series: Series,
  atSec: number,
  windowSec: number,
): { pct: number; sinceOpen: boolean } | undefined {
  const now = lastPrice(series, atSec);
  if (!now) return undefined;
  const before = lastPrice(series, atSec - windowSec);
  if (before) return { pct: pct(now.usd, before.usd), sinceOpen: false };
  const opening = series.open[0];
  if (!series.complete || opening === undefined || Number.isNaN(opening)) return undefined;
  return { pct: pct(now.usd, opening), sinceOpen: true };
}

/** Standard deviation (percent) of the 5-minute returns of the last `slots` slots, gaps carried at the last price. */
function volatility(series: Series, endSlot: number, slots: number): number | null {
  if (endSlot - slots < 0) return null;
  const returns: number[] = [];
  for (let slot = endSlot - slots + 1; slot <= endSlot; slot++) {
    const now = series.lastReal[slot] ?? -1;
    const before = series.lastReal[slot - 1] ?? -1;
    if (now < 0 || before < 0) return null;
    returns.push(((series.close[now] as number) / (series.close[before] as number) - 1) * PERCENT);
  }
  const mean = returns.reduce((sum, r) => sum + r, 0) / returns.length;
  const variance = returns.reduce((sum, r) => sum + (r - mean) ** 2, 0) / returns.length;
  return round(Math.sqrt(variance), PCT_DECIMALS);
}

/** Position of the price in the range of the candles of the window. */
function rangeOf(series: Series, atSec: number, windowSec: number, price: PricePoint) {
  const first = Math.max(0, Math.ceil((atSec - windowSec - series.firstSec) / series.stepSec));
  const last = endedSlot(series, atSec);
  let high = { usd: Number.NEGATIVE_INFINITY, slot: first };
  let low = { usd: Number.POSITIVE_INFINITY, slot: first };
  for (let slot = first; slot <= last; slot++) {
    const hi = series.high[slot] as number;
    const lo = series.low[slot] as number;
    if (Number.isNaN(hi) || lo <= 0) continue;
    if (hi >= high.usd) high = { usd: hi, slot };
    if (lo <= low.usd) low = { usd: lo, slot };
  }
  const minutesSince = ({ slot }: { slot: number }) =>
    round(
      Math.max(0, (atSec - (series.firstSec + (slot + 1) * series.stepSec)) / SEC_PER_MIN),
      PCT_DECIMALS,
    );
  return {
    fromWindowHighPct: Math.min(0, pct(price.usd, high.usd)),
    fromWindowLowPct: Math.max(0, pct(price.usd, low.usd)),
    minutesSinceWindowHigh: minutesSince(high),
    minutesSinceWindowLow: minutesSince(low),
  };
}

const orNull = (value: number | undefined): number | null =>
  value === undefined ? null : round(value, USD_DECIMALS);

/**
 * Everything the model may know at `atSec`: only candles that ended at or before it. Undefined when
 * the candles hold no price yet.
 */
export function asOfMove(
  series: Series,
  atSec: number,
  windowSec: number,
  createdAt: string | null,
): AsOf | undefined {
  const price = lastPrice(series, atSec);
  if (!price) return undefined;
  const change = (sec: number) => windowChange(series, atSec, sec);
  const recent = (min: number) => {
    const before = lastPrice(series, atSec - min * SEC_PER_MIN);
    return before ? pct(price.usd, before.usd) : null;
  };
  const volume = (sec: number) => orNull(sumOver(series.volumeSum, series, atSec - sec, atSec));
  const ended = endedSlot(series, atSec);
  const active = (slots: number) =>
    (series.activeSum[ended + 1] ?? 0) - (series.activeSum[Math.max(0, ended + 1 - slots)] ?? 0);
  const moveWindow = change(windowSec);
  const prior24h = sumOver(series.volumeSum, series, atSec - 2 * SEC_PER_DAY, atSec - SEC_PER_DAY);
  return {
    priceUsd: price.usd,
    changePct: {
      h1: change(HOURS.h1)?.pct ?? null,
      h6: change(HOURS.h6)?.pct ?? null,
      h24: change(HOURS.h24)?.pct ?? null,
    },
    recentChangePct: {
      m5: recent(RECENT_MIN.m5),
      m15: recent(RECENT_MIN.m15),
      m30: recent(RECENT_MIN.m30),
    },
    volumeUsd: { h1: volume(HOURS.h1), h6: volume(HOURS.h6), h24: volume(HOURS.h24) },
    volumeUsdPrior24h: reaches(series, atSec - 2 * SEC_PER_DAY) ? orNull(prior24h) : null,
    activeCandles: {
      h1: active(HOURS.h1 / series.stepSec),
      h24: active(HOURS.h24 / series.stepSec),
    },
    volatilityPct: {
      h1: volatility(series, ended, HOURS.h1 / series.stepSec),
      h6: volatility(series, ended, HOURS.h6 / series.stepSec),
    },
    ...rangeOf(series, atSec, windowSec, price),
    sinceOpen: moveWindow?.sinceOpen ?? false,
    poolAgeHours: createdAt
      ? round(Math.max(0, (atSec - Date.parse(createdAt) / 1000) / SEC_PER_HOUR), PCT_DECIMALS)
      : null,
  };
}

export interface FeatureInput {
  series: Series;
  atSec: number;
  windowSec: number;
  createdAt: string | null;
  minTrades: number;
  trades?: Parameters<typeof tradesAsOf>[0];
}

/**
 * The features of a move that are known at `atSec`: the single function that the recorder (a past move)
 * and the live note (a move now) both call, so the two can never compute them differently.
 */
export function featuresAt({
  series,
  atSec,
  windowSec,
  createdAt,
  minTrades,
  trades,
}: FeatureInput): { asOf: AsOf; trades: BacktestRow['trades'] } | undefined {
  const asOf = asOfMove(series, atSec, windowSec, createdAt);
  return asOf && { asOf, trades: tradesAsOf(trades, atSec, minTrades) };
}
