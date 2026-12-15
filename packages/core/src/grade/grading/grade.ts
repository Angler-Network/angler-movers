import { MS_PER_SEC } from '../../util/time.ts';
import { bandOf, directionOf } from '../schema/bands.ts';
import { realizedClasses } from '../schema/calls.ts';
import type { Expectation, ThreeCalls } from '../schema/expectation-schema.ts';
import type { GradedPrice, Outcome } from '../schema/grade-schema.ts';

/** One OHLCV row as CoinGecko sends it: opening time (s), open, high, low, close, volume. */
export type Candle = readonly [number, number, number, number, number, number];

export type GradeSettings = {
  delaySec: number;
  settleSec: number;
  candleSec: number;
  maxCandleAgeSec: number;
  maxRiseTimes: number;
};

/**
 * An hour whose end price is `maxRiseTimes` its start or more is not graded, with the prices kept
 * so the row can show them. Such a jump is one trade in a pool whose liquidity was pulled: nobody
 * could sell at that price. A fall is never held back: a token that loses its value is a real hour.
 */
export function withoutPriceJump(outcome: Outcome, maxRiseTimes: number): Outcome {
  if (outcome.status !== 'graded' || outcome.end.usd / outcome.start.usd < maxRiseTimes) {
    return outcome;
  }
  return { status: 'ungraded', reason: 'price_jump', start: outcome.start, end: outcome.end };
}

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

const LOW = 3;
const OPEN = 0;

type Hour = { start: GradedPrice; end: GradedPrice; returnPct: number; maxDropPct: number | null };

const round = (pct: number) => Number(pct.toFixed(RETURN_DECIMALS));

/**
 * The price at the note and one delay later, and the deepest drop of the candles that opened in
 * between against the start price (null when none opened). Nothing is interpolated.
 */
function hourOf(
  { at }: Pick<Expectation, 'at'>,
  candles: readonly Candle[],
  settings: GradeSettings,
): Hour | Extract<Outcome, { status: 'ungraded' }> {
  const startMs = Date.parse(at);
  const endMs = startMs + settings.delaySec * MS_PER_SEC;

  const start = priceAt(candles, startMs / MS_PER_SEC, settings);
  if (!start.ok) return { status: 'ungraded', reason: `start_${start.reason}` };
  const end = priceAt(candles, endMs / MS_PER_SEC, settings);
  if (!end.ok) return { status: 'ungraded', reason: `end_${end.reason}` };

  const lows = candles
    .filter((c) => c[OPEN] * MS_PER_SEC >= startMs && c[OPEN] * MS_PER_SEC < endMs)
    .map((c) => c[LOW]);
  return {
    start: start.price,
    end: end.price,
    returnPct: round((end.price.usd / start.price.usd - 1) * 100),
    maxDropPct:
      lows.length === 0
        ? null
        : round(Math.min(0, (Math.min(...lows) / start.price.usd - 1) * 100)),
  };
}

function gradeCalls(expectation: ThreeCalls, hour: Hour): Outcome {
  const { size, risk, direction } = realizedClasses(
    hour,
    expectation.moveDirection,
    expectation.edges,
  );
  const { start, end, returnPct, maxDropPct } = hour;
  return {
    status: 'graded',
    start,
    end,
    returnPct,
    maxDropPct,
    calls: {
      ...(expectation.size && {
        size: { realized: size, hit: size === expectation.size.predicted },
      }),
      ...(expectation.risk && {
        risk: { realized: risk, hit: risk === expectation.risk.predicted },
      }),
      ...(expectation.direction && {
        direction: {
          realized: direction,
          ...(expectation.direction.call !== 'unclear' && {
            hit: direction === expectation.direction.call,
          }),
        },
      }),
    },
  };
}

function gradeMomentum(
  expectation: Extract<Expectation, { rule: 'momentum_flow' }>,
  hour: Hour,
): Outcome {
  const realizedBand = bandOf(hour.returnPct, expectation.thresholds);
  const realizedDirection = directionOf(hour.returnPct, realizedBand);
  return {
    status: 'graded',
    start: hour.start,
    end: hour.end,
    returnPct: hour.returnPct,
    realizedDirection,
    realizedBand,
    directionHit: realizedDirection === expectation.direction,
    bandHit: realizedBand === expectation.band,
  };
}

/**
 * Grades one expectation against the candles of its pool: the price at the note time against the
 * price one delay later. The first rule is judged on the direction and band it expected; the three
 * calls are each judged on their own class. A note younger than the delay plus the settle time is
 * not graded yet.
 */
export function gradeReaction(
  expectation: Expectation,
  candles: readonly Candle[],
  now: Date,
  settings: GradeSettings,
): Graded {
  const ready = readyAt(expectation, settings);
  if (now < ready) return { status: 'too_young', readyAt: ready.toISOString() };
  const hour = hourOf(expectation, candles, settings);
  if ('status' in hour) return hour;
  return withoutPriceJump(
    expectation.rule === 'three_calls'
      ? gradeCalls(expectation, hour)
      : gradeMomentum(expectation, hour),
    settings.maxRiseTimes,
  );
}
