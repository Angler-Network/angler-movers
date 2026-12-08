import type { z } from 'zod';
import { entry } from '../evidence/draft.ts';
import type { Source } from '../model.ts';
import type { KeyedDraft } from '../prenews/index.ts';
import type { OhlcvTimeframe, Sourced } from '../sources/coingecko/index.ts';
import type { ohlcvSchema } from '../sources/coingecko/schemas.ts';

const MS_PER_SEC = 1000;
const SEC_PER_MIN = 60;
const PCT = 100;

export interface AfterOptions {
  publishedAt: number;
  /** Candles that start after the publication and before this many seconds past it are used. */
  windowSec: number;
  /** Length of one candle in seconds. */
  candleSec: number;
  fetchedAt: string;
}

const iso = (ms: number) => new Date(ms).toISOString();
const keyed = (key: string, drafts: ReturnType<typeof entry>): KeyedDraft[] =>
  drafts.map((draft) => ({ key, draft }));

/** Seconds in one candle of a timeframe and aggregate. */
export function candleSeconds(timeframe: OhlcvTimeframe, aggregate: number): number {
  const unit = {
    minute: SEC_PER_MIN,
    hour: SEC_PER_MIN * SEC_PER_MIN,
    day: 24 * SEC_PER_MIN * SEC_PER_MIN,
  };
  return unit[timeframe] * aggregate;
}

/**
 * What the pool price did after the publication, from the whole candles that start at or after it.
 * A candle that holds the publication is left out: part of it is from before. So is a candle that
 * was still forming when the data was fetched: its close is not final. No such candle gives
 * no item, and the note says so. The percent change is computed here from two stored prices.
 */
export function afterItems(
  response: Sourced<z.infer<typeof ohlcvSchema>>,
  { publishedAt, windowSec, candleSec, fetchedAt }: AfterOptions,
): KeyedDraft[] {
  const from = publishedAt / MS_PER_SEC;
  const until = from + windowSec;
  const fetchedSec = Date.parse(fetchedAt) / MS_PER_SEC;
  const candles = response.data.data.attributes.ohlcv_list
    .filter(([start]) => start >= from && start < until && start + candleSec <= fetchedSec)
    .sort((a, b) => a[0] - b[0]);
  const first = candles[0];
  const last = candles.at(-1);
  if (!first || !last || first[1] <= 0) return [];
  const source: Source = {
    provider: 'coingecko',
    url: response.pageUrl,
    endpoint: response.endpoint,
    fetchedAt,
  };
  const high = Math.max(...candles.map((candle) => candle[2]));
  const low = Math.min(...candles.map((candle) => candle[3]));
  const range = `${iso(first[0] * MS_PER_SEC)} to ${iso((last[0] + candleSec) * MS_PER_SEC)}`;
  return [
    ...keyed(
      'after.range',
      entry('ohlcv', 'Candles used after publication', range, 'period', source),
    ),
    ...keyed(
      'after.open',
      entry(
        'ohlcv',
        'Pool price at the start of the first candle after publication',
        first[1],
        'usd',
        source,
      ),
    ),
    ...keyed(
      'after.close',
      entry('ohlcv', 'Pool price at the end of the last candle used', last[4], 'usd', source),
    ),
    ...keyed(
      'after.high',
      entry('ohlcv', 'Highest pool price after publication', high, 'usd', source),
    ),
    ...keyed(
      'after.low',
      entry('ohlcv', 'Lowest pool price after publication', low, 'usd', source),
    ),
    ...keyed(
      'after.change',
      entry(
        'price_change',
        'Pool price change after publication',
        ((last[4] - first[1]) / first[1]) * PCT,
        'pct',
        source,
      ),
    ),
  ];
}
