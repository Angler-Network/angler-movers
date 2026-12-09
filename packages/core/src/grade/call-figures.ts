import type { FeatureRow } from '../backtest/model/features.ts';
import { WINDOWS } from '../evidence/window.ts';
import type { Evidence } from '../model.ts';

/** The figure a feature of the model stands on, as a stored item a note can cite. */
export type Figure = {
  kind: Evidence['kind'];
  label: string;
  unit: Evidence['unit'];
  value: number;
  /** A phrase for a note. Its only figure is the placeholder of the item; it holds no digit. */
  phrase: (id: string) => string;
};

type Reader = (row: FeatureRow) => Figure | undefined;

const figure = (value: number | null, rest: Omit<Figure, 'value'>): Figure | undefined =>
  value === null ? undefined : { value, ...rest };

const windowChange: Reader = (row) =>
  figure(row.asOf.changePct[WINDOWS[row.window].poolKey], {
    kind: 'price_change',
    label: 'Price change of the pool over the window, from its candles',
    unit: 'pct',
    phrase: (id) => `the price change of {${id}} over the window`,
  });

const recentChange =
  (key: 'm5' | 'm15' | 'm30', text: string): Reader =>
  (row) =>
    figure(row.asOf.recentChangePct[key], {
      kind: 'price_change',
      label: `Price change of the pool over the last ${text}`,
      unit: 'pct',
      phrase: (id) => `the price change of {${id}} over the last ${text}`,
    });

const volume =
  (read: (row: FeatureRow) => number | null, label: string, where: string): Reader =>
  (row) =>
    figure(read(row), {
      kind: 'volume',
      label,
      unit: 'usd',
      phrase: (id) => `a volume of {${id}} ${where}`,
    });

const volatility =
  (key: 'h1' | 'h6', label: string, where: string): Reader =>
  (row) =>
    figure(row.asOf.volatilityPct[key], {
      kind: 'ohlcv',
      label,
      unit: 'pct',
      phrase: (id) => `a volatility of {${id}} ${where}`,
    });

/**
 * For each feature of the model that a note can name: the figure it is computed from. A feature with
 * no entry (a flag, a constant, a figure of the trades) is never named as a driver, so the note only
 * names what a reader can look up. Several features can share one figure.
 */
const READERS: Record<string, Reader> = {
  change: windowChange,
  logAbsChange: windowChange,
  logPace: windowChange,
  change5m: recentChange('m5', 'five minutes'),
  change15m: recentChange('m15', 'quarter hour'),
  change30m: recentChange('m30', 'half hour'),
  logVolume1h: volume(
    (r) => r.asOf.volumeUsd.h1,
    'Volume of the pool over the last hour',
    'in the last hour',
  ),
  volumeShare1h: volume(
    (r) => r.asOf.volumeUsd.h1,
    'Volume of the pool over the last hour',
    'in the last hour',
  ),
  logVolume24h: volume(
    (r) => r.asOf.volumeUsd.h24,
    'Volume of the pool over the last 24 hours',
    'in the last day',
  ),
  logVolumeTrend: volume(
    (r) => r.asOf.volumeUsdPrior24h,
    'Volume of the pool over the 24 hours before the last 24 hours',
    'on the day before',
  ),
  activeShare1h: (row) =>
    figure(row.asOf.activeCandles.h1, {
      kind: 'ohlcv',
      label: 'Candles with a trade among the 12 of the last hour',
      unit: 'count',
      phrase: (id) => `{${id}} five-minute candles with a trade in the last hour`,
    }),
  activeShare24h: (row) =>
    figure(row.asOf.activeCandles.h24, {
      kind: 'ohlcv',
      label: 'Candles with a trade among the 288 of the last 24 hours',
      unit: 'count',
      phrase: (id) => `{${id}} five-minute candles with a trade in the last day`,
    }),
  logVolatility1h: volatility(
    'h1',
    'Volatility of the 5-minute returns over the last hour',
    'over the last hour',
  ),
  logVolatility6h: volatility(
    'h6',
    'Volatility of the 5-minute returns over the last 6 hours',
    'over the last six hours',
  ),
  changeOverVolatility: volatility(
    'h6',
    'Volatility of the 5-minute returns over the last 6 hours',
    'over the last six hours',
  ),
  logGivenBack: (row) => {
    const up = row.moveDirection === 'up';
    return figure(up ? row.asOf.fromWindowHighPct : row.asOf.fromWindowLowPct, {
      kind: 'ohlcv',
      label: up
        ? 'Distance of the price from the high of the window'
        : 'Distance of the price from the low of the window',
      unit: 'pct',
      phrase: (id) =>
        up
          ? `the price standing {${id}} from the high of the window`
          : `the price standing {${id}} from the low of the window`,
    });
  },
  logMinutesSinceExtreme: (row) => {
    const up = row.moveDirection === 'up';
    return figure(up ? row.asOf.minutesSinceWindowHigh : row.asOf.minutesSinceWindowLow, {
      kind: 'ohlcv',
      label: up ? 'Minutes since the high of the window' : 'Minutes since the low of the window',
      unit: 'count',
      phrase: (id) =>
        up
          ? `{${id}} minutes since the high of the window`
          : `{${id}} minutes since the low of the window`,
    });
  },
  logPoolAgeHours: (row) =>
    figure(row.asOf.poolAgeHours, {
      kind: 'pool',
      label: 'Age of the pool in hours',
      unit: 'count',
      phrase: (id) => `a pool aged {${id}} hours`,
    }),
};

export const figureOf = (feature: string, row: FeatureRow): Figure | undefined =>
  Object.hasOwn(READERS, feature) ? READERS[feature]?.(row) : undefined;
