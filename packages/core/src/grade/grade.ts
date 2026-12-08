import { MS_PER_SEC } from '../time.ts';
import { bandOf, directionOf } from './bands.ts';
import type { Expectation } from './expectation-schema.ts';
import type { GradedPrice, Outcome } from './grade-schema.ts';

/** One OHLCV row as CoinGecko sends it: opening time (s), open, high, low, close, volume. */
export type Candle = readonly [number, number, number, number, number, number];

export type GradeSettings = {
  delaySec: number;
  settleSec: number;
  candleSec: number;
  maxCandleAgeSec: number;
};

export type PriceLookup =
  | { ok: true; price: GradedPrice }
  | { ok: false; reason: 'missing' | 'too_old' };

const CLOSE = 4;
/** The move is rounded before it is banded, so a move of exactly an edge is not pushed under it by float error. */
const RETURN_DECIMALS = 4;

/**
 * The close of the last candle that ended at or before `atSec`. Empty minutes have no candle and a
 * gap is never filled: when that candle ended longer ago than `maxAgeSec`, there is no price.
 */
export function priceAt(
  candles: readonly Candle[],
  atSec: number,
  { candleSec, maxCandleAgeSec }: Pick<GradeSettings, 'candleSec' | 'maxCandleAgeSec'>,
): PriceLookup {
  let last: Candle | undefined;
  for (const candle of candles) {
    const ended = candle[0] + candleSec <= atSec;
    if (ended && candle[CLOSE] > 0 && (!last || candle[0] > last[0])) last = candle;
  }
  if (!last) return { ok: false, reason: 'missing' };
  if (atSec - (last[0] + candleSec) > maxCandleAgeSec) return { ok: false, reason: 'too_old' };
  return {
    ok: true,
    price: { candleTime: new Date(last[0] * MS_PER_SEC).toISOString(), usd: last[CLOSE] },
  };
}

/** The time from which a note can be graded: the end of its hour plus the settle time. */
export function readyAt(expectation: Pick<Expectation, 'at'>, settings: GradeSettings): Date {
  return new Date(
    Date.parse(expectation.at) + (settings.delaySec + settings.settleSec) * MS_PER_SEC,
  );
}

export type Graded = { status: 'too_young'; readyAt: string } | Outcome;

/**
 * Grades one expectation against the candles of its pool: the price at the note time against the price
 * one delay later, and the realized move against the expected direction and size band. Nothing is
 * interpolated. A note younger than the delay plus the settle time is not graded yet.
 */
export function gradeReaction(
  expectation: Expectation,
  candles: readonly Candle[],
  now: Date,
  settings: GradeSettings,
): Graded {
  const ready = readyAt(expectation, settings);
  if (now < ready) return { status: 'too_young', readyAt: ready.toISOString() };
  const startMs = Date.parse(expectation.at);
  const endMs = startMs + settings.delaySec * MS_PER_SEC;

  const start = priceAt(candles, startMs / MS_PER_SEC, settings);
  if (!start.ok) return { status: 'ungraded', reason: `start_${start.reason}` };
  const end = priceAt(candles, endMs / MS_PER_SEC, settings);
  if (!end.ok) return { status: 'ungraded', reason: `end_${end.reason}` };

  const returnPct = Number(((end.price.usd / start.price.usd - 1) * 100).toFixed(RETURN_DECIMALS));
  const realizedBand = bandOf(returnPct, expectation.thresholds);
  const realizedDirection = directionOf(returnPct, realizedBand);
  return {
    status: 'graded',
    start: start.price,
    end: end.price,
    returnPct,
    realizedDirection,
    realizedBand,
    directionHit: realizedDirection === expectation.direction,
    bandHit: realizedBand === expectation.band,
  };
}
