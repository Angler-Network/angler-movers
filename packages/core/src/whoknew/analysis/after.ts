import type { z } from 'zod';
import { entry, yesNo } from '../../evidence/collect/draft.ts';
import { sourceOf } from '../../evidence/items/source.ts';
import type { Sourced } from '../../sources/coingecko/index.ts';
import type { ohlcvSchema } from '../../sources/coingecko/schemas.ts';
import type { KeyedDraft } from '../../trades-before-news/index.ts';
import { iso, MS_PER_SEC } from '../../util/time.ts';

const PCT = 100;

export interface AfterOptions {
  publishedAt: number;
  /** The price after is measured over this many seconds from the publication. */
  horizonSec: number;
  /** Length of one candle in seconds. */
  candleSec: number;
  fetchedAt: string;
}

export interface After {
  items: KeyedDraft[];
  /** Candles the price after is measured on. */
  candles: number;
  /** The horizon had passed when the data was fetched. */
  complete: boolean;
  /** The candles were read. False when the route failed: the note then says so, and a later read may fill it in. */
  read: boolean;
  /** The close of each whole candle read, by the start of the candle in epoch ms: the price line of the flow chart. */
  prices: { at: number; usd: number }[];
}

const keyed = (key: string, drafts: ReturnType<typeof entry>): KeyedDraft[] =>
  drafts.map((draft) => ({ key, draft }));

/**
 * What the pool price did over a fixed horizon after the publication: from the first whole candle
 * that starts at or after it to the last whole candle that ended within the horizon and before the
 * data was fetched. A candle that holds the publication is left out: part of it is from before. A
 * minute with no trade has no candle, so the first candle may start well after the publication: the
 * range says where. The horizon and whether it had passed are items too, so a note read before the
 * end of the horizon says how little of it the figures cover. No candle gives the horizon and no
 * change. The percent change is computed here from two stored prices.
 */
export function afterItems(
  response: Sourced<z.infer<typeof ohlcvSchema>>,
  { publishedAt, horizonSec, candleSec, fetchedAt }: AfterOptions,
): After {
  const from = publishedAt / MS_PER_SEC;
  const until = from + horizonSec;
  const fetchedSec = Date.parse(fetchedAt) / MS_PER_SEC;
  const complete = fetchedSec >= until;
  const source = sourceOf(response, fetchedAt);
  const horizon = keyed(
    'after.horizon',
    entry(
      'ohlcv',
      'Horizon of the price after publication',
      `${iso(from * MS_PER_SEC)} to ${iso(until * MS_PER_SEC)}`,
      'period',
      source,
    ),
  );
  const state = keyed(
    'after.complete',
    entry('ohlcv', 'Horizon had passed when the data was read', yesNo(complete), 'text', source),
  );
  const read = response.data.data.attributes.ohlcv_list;
  const prices = read
    .filter(([start]) => start + candleSec <= Math.min(until, fetchedSec))
    .sort((a, b) => a[0] - b[0])
    .map((candle) => ({ at: candle[0] * MS_PER_SEC, usd: candle[4] }))
    .filter(({ usd }) => usd > 0);
  const candles = read
    .filter(([start]) => start >= from && start + candleSec <= Math.min(until, fetchedSec))
    .sort((a, b) => a[0] - b[0]);
  const first = candles[0];
  const last = candles.at(-1);
  if (!first || !last || first[1] <= 0)
    return { items: [...horizon, ...state], candles: 0, complete, read: true, prices };
  const high = Math.max(...candles.map((candle) => candle[2]));
  const low = Math.min(...candles.map((candle) => candle[3]));
  const range = `${iso(first[0] * MS_PER_SEC)} to ${iso((last[0] + candleSec) * MS_PER_SEC)}`;
  return {
    candles: candles.length,
    complete,
    read: true,
    prices,
    items: [
      ...horizon,
      ...state,
      ...keyed(
        'after.range',
        entry('ohlcv', 'Candles used after publication', range, 'period', source),
      ),
      ...keyed(
        'after.candles',
        entry('ohlcv', 'Number of candles used after publication', candles.length, 'count', source),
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
    ],
  };
}
