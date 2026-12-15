import type { Evidence } from '../../data-model.ts';
import { WINDOWS } from '../../evidence/items/window.ts';
import { MIN_PER_HOUR, SEC_PER_DAY, SEC_PER_HOUR, SEC_PER_MIN } from '../../util/time.ts';
import type { FeatureRow } from '../model/features.ts';

/** One stored figure a driver cites. */
export type FigureItem = {
  kind: Evidence['kind'];
  label: string;
  unit: Evidence['unit'];
  value: number | string;
};

/**
 * The figures a feature of the model stands on, and a phrase for a note. A feature that is a ratio or
 * a trend stands on all of its figures, so a note never names it with a figure that does not carry its
 * direction.
 */
export type Figure = {
  items: FigureItem[];
  /** The placeholders of the items, in order. The phrase holds no other figure and no digit. */
  phrase: (ids: readonly string[]) => string;
};

type Reader = (row: FeatureRow, candleSec: number) => Figure | undefined;

const item = (
  value: number | null,
  kind: FigureItem['kind'],
  label: string,
  unit: FigureItem['unit'],
): FigureItem | undefined => (value === null ? undefined : { value, kind, label, unit });

/** Undefined when any item is missing: a feature is named only with all the figures it is computed from. */
function figure(
  items: readonly (FigureItem | undefined)[],
  phrase: Figure['phrase'],
): Figure | undefined {
  const present = items.filter((i) => i !== undefined);
  return present.length === items.length ? { items: present, phrase } : undefined;
}

const windowChange = (row: FeatureRow) =>
  item(
    row.asOf.changePct[WINDOWS[row.window].poolKey],
    'price_change',
    'Price change of the pool over the window, from its candles',
    'pct',
  );

/**
 * The change and the volumes the calls read come from the pool candles, so they can differ from the
 * change and the volume CoinGecko gives for the pool over the same window. The phrase says where.
 */
const CANDLES = "in the pool's candles";
const changePhrase = (id: string | undefined) =>
  `the price change of {${id}} over the window ${CANDLES}`;

const recentChange =
  (key: 'm5' | 'm15' | 'm30', text: string): Reader =>
  (row) =>
    figure(
      [
        item(
          row.asOf.recentChangePct[key],
          'price_change',
          `Price change of the pool over the last ${text}`,
          'pct',
        ),
      ],
      ([id]) => `the price change of {${id}} over the last ${text}`,
    );

const volumeHour = (row: FeatureRow) =>
  item(
    row.asOf.volumeUsd.h1,
    'volume',
    'Volume of the pool over the last hour, from its candles',
    'usd',
  );
const volumeDay = (row: FeatureRow) =>
  item(
    row.asOf.volumeUsd.h24,
    'volume',
    'Volume of the pool over the last 24 hours, from its candles',
    'usd',
  );
const volumePriorDay = (row: FeatureRow) =>
  item(
    row.asOf.volumeUsdPrior24h,
    'volume',
    'Volume of the pool over the 24 hours before the last 24 hours, from its candles',
    'usd',
  );
/**
 * The volatility the model was trained on carries the last price over a slot with no candle, which is
 * a return of zero. The label says so, so a reader who computes it from the candles of the page knows
 * why the figure differs.
 */
const volatility = (row: FeatureRow, candleSec: number, hours: 1 | 6) =>
  item(
    hours === 1 ? row.asOf.volatilityPct.h1 : row.asOf.volatilityPct.h6,
    'ohlcv',
    `Volatility of the ${candleSec / SEC_PER_MIN}-minute close returns over the last ${hours === 1 ? 'hour' : '6 hours'}, a slot with no trade counted as no change`,
    'pct',
  );

const activeCandles =
  (key: 'h1' | 'h24', span: number, text: string): Reader =>
  (row, candleSec) =>
    figure(
      [
        item(
          row.asOf.activeCandles[key],
          'ohlcv',
          `Candles with a trade among the ${span / candleSec} of the last ${text}`,
          'count',
        ),
      ],
      ([id]) => `{${id}} candles with a trade in the last ${text === 'hour' ? 'hour' : 'day'}`,
    );

/**
 * For each feature of the model that a note can name: the figures it is computed from. A feature with
 * no entry (a flag, a constant, a figure of the trades) is never named as a driver, so the note only
 * names what a reader can look up. Several features can share one figure.
 */
const READERS: Record<string, Reader> = {
  change: (row) => figure([windowChange(row)], ([id]) => changePhrase(id)),
  logAbsChange: (row) => figure([windowChange(row)], ([id]) => changePhrase(id)),
  logPace: (row) => figure([windowChange(row)], ([id]) => changePhrase(id)),
  changeOverVolatility: (row, candleSec) =>
    figure(
      [windowChange(row), volatility(row, candleSec, 6)],
      ([change, volatility]) =>
        `a price change of {${change}} over the window ${CANDLES} against a volatility of {${volatility}} over the last six hours`,
    ),
  change5m: recentChange('m5', 'five minutes'),
  change15m: recentChange('m15', 'quarter hour'),
  change30m: recentChange('m30', 'half hour'),
  logVolume1h: (row) =>
    figure([volumeHour(row)], ([id]) => `a volume of {${id}} in the last hour ${CANDLES}`),
  volumeShare1h: (row) =>
    figure(
      [volumeHour(row), volumeDay(row)],
      ([hour, day]) =>
        `a volume of {${hour}} in the last hour against {${day}} in the last day, ${CANDLES}`,
    ),
  logVolume24h: (row) =>
    figure([volumeDay(row)], ([id]) => `a volume of {${id}} in the last day ${CANDLES}`),
  logVolumeTrend: (row) =>
    figure(
      [volumeDay(row), volumePriorDay(row)],
      ([day, prior]) =>
        `a volume of {${day}} in the last day against {${prior}} on the day before, ${CANDLES}`,
    ),
  activeShare1h: activeCandles('h1', SEC_PER_HOUR, 'hour'),
  activeShare24h: activeCandles('h24', SEC_PER_DAY, '24 hours'),
  logVolatility1h: (row, candleSec) =>
    figure([volatility(row, candleSec, 1)], ([id]) => `a volatility of {${id}} over the last hour`),
  logVolatility6h: (row, candleSec) =>
    figure(
      [volatility(row, candleSec, 6)],
      ([id]) => `a volatility of {${id}} over the last six hours`,
    ),
  logGivenBack: (row) => {
    const up = row.moveDirection === 'up';
    return figure(
      [
        item(
          up ? row.asOf.fromWindowHighPct : row.asOf.fromWindowLowPct,
          'ohlcv',
          up
            ? 'Distance of the price from the high of the window'
            : 'Distance of the price from the low of the window',
          'pct',
        ),
      ],
      ([id]) =>
        up
          ? `the price standing {${id}} from the high of the window`
          : `the price standing {${id}} from the low of the window`,
    );
  },
  logMinutesSinceExtreme: (row) => {
    const up = row.moveDirection === 'up';
    return figure(
      [
        item(
          up ? row.asOf.minutesSinceWindowHigh : row.asOf.minutesSinceWindowLow,
          'ohlcv',
          up ? 'Time since the high of the window' : 'Time since the low of the window',
          'minutes',
        ),
      ],
      ([id]) =>
        up ? `{${id}} since the high of the window` : `{${id}} since the low of the window`,
    );
  },
  logPoolAgeHours: (row) =>
    figure(
      [
        item(
          row.asOf.poolAgeHours === null ? null : row.asOf.poolAgeHours * MIN_PER_HOUR,
          'pool',
          'Age of the pool',
          'minutes',
        ),
      ],
      ([id]) => `a pool aged {${id}}`,
    ),
};

export const figureOf = (
  feature: string,
  row: FeatureRow,
  candleSec: number,
): Figure | undefined =>
  Object.hasOwn(READERS, feature) ? READERS[feature]?.(row, candleSec) : undefined;
