import type { Move } from '../../data-model.ts';
import type { OhlcvTimeframe } from '../../sources/coingecko/index.ts';
import { MS_PER_SEC, SEC_PER_DAY, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';

export type MoveWindow = Move['window'];

/** Seconds in one candle of a timeframe and aggregate. */
export function candleSeconds(timeframe: OhlcvTimeframe, aggregate: number): number {
  const unit = { minute: SEC_PER_MIN, hour: SEC_PER_HOUR, day: SEC_PER_DAY };
  return unit[timeframe] * aggregate;
}

type Candles = { timeframe: OhlcvTimeframe; aggregate: number };

/**
 * Length of each move window, the key of that window in CoinGecko pool data, how a note names it
 * (the text is stored as evidence, so a note never writes a number of hours itself) and the candles
 * its low and high are read from. The candles are finer than the window, so the window is covered
 * to within one candle: one minute-5 candle for 1 hour, one hour candle for 6 and 24 hours.
 */
export const WINDOWS = {
  '1h': { hours: 1, poolKey: 'h1', text: '1 hour', candles: { timeframe: 'minute', aggregate: 5 } },
  '6h': { hours: 6, poolKey: 'h6', text: '6 hours', candles: { timeframe: 'hour', aggregate: 1 } },
  '24h': {
    hours: 24,
    poolKey: 'h24',
    text: '24 hours',
    candles: { timeframe: 'hour', aggregate: 1 },
  },
} as const satisfies Record<
  MoveWindow,
  { hours: number; poolKey: 'h1' | 'h6' | 'h24'; text: string; candles: Candles }
>;

/**
 * The minute candles the split of a move around its news is read from: fine enough that a news item
 * falls within a few minutes of a close, few enough for one call (a window of 24 hours is 96 candles
 * of 15 minutes).
 */
export const SPLIT_AGGREGATE: Record<MoveWindow, number> = { '1h': 1, '6h': 5, '24h': 15 };

/** The split candles to ask for: the whole window, plus one before its start and the one still open. */
export function splitCandles(window: MoveWindow): Candles & { limit: number } {
  const aggregate = SPLIT_AGGREGATE[window];
  const count = (WINDOWS[window].hours * SEC_PER_HOUR) / candleSeconds('minute', aggregate);
  return { timeframe: 'minute', aggregate, limit: count + 2 };
}

/**
 * Candles to ask for so that the oldest one holds the start of the window: the window plus one
 * candle, because the newest candle is only partly over.
 */
export function candleLimit(window: MoveWindow): number {
  const { candles, hours } = WINDOWS[window];
  return (
    Math.ceil((hours * SEC_PER_HOUR) / candleSeconds(candles.timeframe, candles.aggregate)) + 1
  );
}

/** The most candles CoinGecko returns for one call. */
const MAX_CANDLES = 1000;
const FINE_AGGREGATE = 1;
const COARSE_AGGREGATE = 5;

/**
 * The candles to read for a pool younger than its window: minute candles, the finest that reach back
 * to its creation in one call, so the candle that holds the creation opens at its first trade.
 * A pool is younger than 24 hours at most, so the 5 minute candles always reach it.
 */
export function youngPoolCandles(createdAt: string, at: string): Candles & { limit: number } {
  const ageSec = Math.max(0, (Date.parse(at) - Date.parse(createdAt)) / MS_PER_SEC);
  const count = (aggregate: number) => Math.ceil(ageSec / candleSeconds('minute', aggregate)) + 1;
  const aggregate = count(FINE_AGGREGATE) <= MAX_CANDLES ? FINE_AGGREGATE : COARSE_AGGREGATE;
  return { timeframe: 'minute', aggregate, limit: count(aggregate) };
}
