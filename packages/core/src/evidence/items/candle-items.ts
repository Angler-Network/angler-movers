import type { Source } from '../../data-model.ts';
import { iso, MS_PER_SEC, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';
import type { OhlcvResponse } from './coingecko-types.ts';
import { sourceOf } from './source.ts';
import { candleSeconds, type MoveWindow, WINDOWS, youngPoolCandles } from './window.ts';

type Candle = OhlcvResponse['data']['data']['attributes']['ohlcv_list'][number];

/** CoinGecko sends percentages with four decimals; the computed change keeps no more than that. */
const PCT_DECIMALS = 4;
const PCT = 100;

export const HIGH_LABEL = 'Highest price over the window';
export const LOW_LABEL = 'Lowest price over the window';
export const CANDLES_RANGE_LABEL = 'Time range of the candles behind the highest and lowest price';
export const FIRST_CANDLE_OPEN_LABEL = 'Open of the first candle of the pool';
export const FIRST_CANDLE_START_LABEL = 'Start of the first candle of the pool';
export const FIRST_CANDLE_GAP_LABEL =
  'Time from the creation of the pool to the start of its first candle';
export const CLOSE_LATEST_LABEL = 'Close of the latest candle';
export const CHANGE_SINCE_OPEN_LABEL =
  'Price change of the top pool from the open of its first candle';

/**
 * High and low of the candles of the window, and the time range those candles cover. The window ends
 * at the newest candle and starts one window before it. The candle that holds that start is kept:
 * the change CoinGecko reports is measured from the price at that instant, so a range that left the
 * candle out could be narrower than the change. A pool that traded for less than the window gives the
 * candles it has; empty intervals have no candle, so counting candles would reach back past the window.
 * The range ends at the end of the newest candle, or at `at` when that candle is not over yet.
 * A pool younger than the window gives its candles from its creation on. The candle that holds the
 * creation is kept: with minute candles its open is the first trade of the pool, and leaving it out
 * would start the change after the price had already moved, which can flip its sign. The change of
 * such a pool is computed from the open of its first candle to the close of the newest candle,
 * because CoinGecko's figure for the window starts at an instant the note cannot show. The low and
 * the high are of the same candles, so the range and the change agree.
 */
export function ohlcvItems(
  response: OhlcvResponse,
  window: MoveWindow,
  at: string,
  poolCreatedAt?: string,
): EvidenceDraft[] {
  const all = response.data.data.attributes.ohlcv_list;
  if (all.length === 0) return [];
  const { hours, candles } = WINDOWS[window];
  const spec = poolCreatedAt ? youngPoolCandles(poolCreatedAt, at) : candles;
  const newest = Math.max(...all.map(([time]) => time));
  const inWindow = all.filter(([time]) => time >= newest - hours * SEC_PER_HOUR);
  const created = poolCreatedAt ? Date.parse(poolCreatedAt) / MS_PER_SEC : undefined;
  const candleLength = candleSeconds(spec.timeframe, spec.aggregate);
  const sinceCreation = inWindow.filter(
    ([time]) => created === undefined || time + candleLength > created,
  );
  const kept = sinceCreation.length > 0 ? sinceCreation : inWindow;
  const first = Math.min(...kept.map(([time]) => time));
  const candleEnd = newest + candleLength;
  const rangeEnd = Math.max(newest, Math.min(candleEnd, Date.parse(at) / MS_PER_SEC));
  const source = sourceOf(response, at);
  const high = Math.max(...kept.map(([, , candleHigh]) => candleHigh));
  const low = Math.min(...kept.map(([, , , candleLow]) => candleLow));
  return [
    ...entry('ohlcv', HIGH_LABEL, high, 'usd', source),
    ...entry('ohlcv', LOW_LABEL, low, 'usd', source),
    ...entry(
      'window',
      CANDLES_RANGE_LABEL,
      `${iso(first * MS_PER_SEC)} to ${iso(rangeEnd * MS_PER_SEC)}`,
      'period',
      source,
    ),
    ...(sinceCreation.length > 0 && created !== undefined
      ? sinceOpenItems(sinceCreation, created, source)
      : []),
  ];
}

/**
 * Open of the oldest candle, close of the newest, and the change between them; none when the open is
 * not a price. A pool with no trade in the minute of its creation has a first candle that starts
 * later: that start and how long after the creation it is are stored too, so a note can name them.
 */
function sinceOpenItems(
  candles: readonly Candle[],
  createdSec: number,
  source: Source,
): EvidenceDraft[] {
  const oldest = candles.reduce((a, b) => (b[0] < a[0] ? b : a));
  const newest = candles.reduce((a, b) => (b[0] > a[0] ? b : a));
  const open = oldest[1];
  const close = newest[4];
  if (open <= 0) return [];
  const startsAfterCreation = oldest[0] > createdSec;
  return [
    ...entry('ohlcv', FIRST_CANDLE_OPEN_LABEL, open, 'usd', source),
    ...(startsAfterCreation
      ? [
          ...entry('window', FIRST_CANDLE_START_LABEL, iso(oldest[0] * MS_PER_SEC), 'time', source),
          ...entry(
            'window',
            FIRST_CANDLE_GAP_LABEL,
            gapText(oldest[0] - createdSec),
            'text',
            source,
          ),
        ]
      : []),
    ...entry('ohlcv', CLOSE_LATEST_LABEL, close, 'usd', source),
    ...entry(
      'price_change',
      CHANGE_SINCE_OPEN_LABEL,
      Number((((close - open) / open) * PCT).toFixed(PCT_DECIMALS)),
      'pct',
      source,
    ),
  ];
}

const gapText = (seconds: number): string => {
  const minutes = Math.round(seconds / SEC_PER_MIN);
  return minutes < 1 ? 'less than 1 min' : `${minutes} min`;
};
