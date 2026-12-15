import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { errorName } from '../util/error-name.ts';
import { FixtureMissingError } from '../util/files/fixtures.ts';
import { HOURS_PER_DAY } from '../util/time.ts';

type Candles = readonly (readonly number[])[];

const TIME = 0;
const OPEN = 1;
const CLOSE = 4;
/** Fewer windows than this say nothing of what is usual (a pool of a few hours has no usual range). */
const MIN_WINDOWS = 24;

/**
 * The usual size of a move of this length for the token: the median absolute change over `hours`,
 * taken at every hour of the candles. Undefined when the candles are too few to say, a young pool
 * for one: the bar then rests on the threshold alone.
 */
export function usualChangePct(candles: Candles, hours: number): number | undefined {
  const ascending = [...candles].sort((a, b) => (a[TIME] ?? 0) - (b[TIME] ?? 0));
  const changes: number[] = [];
  for (let end = hours - 1; end < ascending.length; end++) {
    const open = ascending[end - hours + 1]?.[OPEN];
    const close = ascending[end]?.[CLOSE];
    if (open && close !== undefined) changes.push(Math.abs((close / open - 1) * 100));
  }
  if (changes.length < MIN_WINDOWS) return undefined;
  changes.sort((a, b) => a - b);
  const middle = Math.floor(changes.length / 2);
  return changes.length % 2 === 1
    ? changes[middle]
    : ((changes[middle - 1] ?? 0) + (changes[middle] ?? 0)) / 2;
}

/** The hour candles of the pool for the last `days` days; undefined when they cannot be read. */
export async function usualRange(
  source: CoingeckoSource,
  pool: string,
  hours: number,
  days: number,
  warn: (message: string) => void,
): Promise<number | undefined> {
  try {
    const response = await source.ohlcv(pool, {
      timeframe: 'hour',
      aggregate: 1,
      limit: days * HOURS_PER_DAY,
    });
    return usualChangePct(response.data.data.attributes.ohlcv_list, hours);
  } catch (error) {
    if (!(error instanceof FixtureMissingError)) {
      warn(`detector: could not read the usual range of a pool: ${errorName(error)}`);
    }
    return undefined;
  }
}
