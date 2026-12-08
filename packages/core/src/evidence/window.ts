import type { Move } from '../model.ts';
import type { OhlcvTimeframe } from '../sources/coingecko/index.ts';
import { SEC_PER_DAY, SEC_PER_HOUR, SEC_PER_MIN } from '../time.ts';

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
 * Candles to ask for so that the oldest one holds the start of the window: the window plus one
 * candle, because the newest candle is only partly over.
 */
export function candleLimit(window: MoveWindow): number {
  const { candles, hours } = WINDOWS[window];
  return (
    Math.ceil((hours * SEC_PER_HOUR) / candleSeconds(candles.timeframe, candles.aggregate)) + 1
  );
}
