import { classesOf, type Edges } from '../../backtest/table/classes.ts';
import type { BacktestRow } from '../../backtest/table/row-schema.ts';
import { WINDOWS } from '../../evidence/items/window.ts';
import type { FilterSpec } from './filter.ts';
import type { ModelRow } from './row.ts';
import type { CallSpecs } from './train.ts';

type Value = number | null;
/** The part of a row a feature of the move reads: all of it exists for a live move too. */
export type FeatureRow = Pick<BacktestRow, 'window' | 'moveDirection' | 'asOf' | 'trades'>;

type Feature<R = FeatureRow> = readonly [name: string, read: (row: R, sign: 1 | -1) => Value];

const log1p = (v: Value): Value => (v === null ? null : Math.log1p(Math.max(0, v)));
const ratio = (a: Value, b: Value): Value => (a === null || b === null || b <= 0 ? null : a / b);
const signed = (v: Value, sign: number): Value => (v === null ? null : v * sign);
const move = (row: FeatureRow) => row.asOf.changePct[WINDOWS[row.window].poolKey];
const flag = (v: boolean | null): Value => (v === null ? null : v ? 1 : 0);

/**
 * Every figure is read at the move, from candles that ended at or before it. Those in the direction
 * of the move are signed so that a positive value is "with the move": one rule serves up and down moves.
 */
const AS_OF: readonly Feature[] = [
  ['moveUp', (_, s) => (s > 0 ? 1 : 0)],
  ['logWindowHours', (r) => Math.log(WINDOWS[r.window].hours)],
  ['change', (r, s) => signed(move(r), s)],
  ['logAbsChange', (r) => log1p(Math.abs(move(r) ?? 0))],
  ['logPace', (r) => log1p(Math.abs(move(r) ?? 0) / WINDOWS[r.window].hours)],
  ['change5m', (r, s) => signed(r.asOf.recentChangePct.m5, s)],
  ['change15m', (r, s) => signed(r.asOf.recentChangePct.m15, s)],
  ['change30m', (r, s) => signed(r.asOf.recentChangePct.m30, s)],
  ['logVolume1h', (r) => log1p(r.asOf.volumeUsd.h1)],
  ['logVolume24h', (r) => log1p(r.asOf.volumeUsd.h24)],
  ['volumeShare1h', (r) => ratio(r.asOf.volumeUsd.h1, r.asOf.volumeUsd.h24)],
  [
    'logVolumeTrend',
    (r) => {
      const { h24 } = r.asOf.volumeUsd;
      const prior = r.asOf.volumeUsdPrior24h;
      return h24 === null || prior === null ? null : Math.log((h24 + 1) / (prior + 1));
    },
  ],
  ['activeShare1h', (r) => r.asOf.activeCandles.h1 / 12],
  ['activeShare24h', (r) => r.asOf.activeCandles.h24 / 288],
  ['logVolatility1h', (r) => log1p(r.asOf.volatilityPct.h1)],
  ['logVolatility6h', (r) => log1p(r.asOf.volatilityPct.h6)],
  ['changeOverVolatility', (r) => ratio(Math.abs(move(r) ?? 0), r.asOf.volatilityPct.h6)],
  ['logGivenBack', (r, s) => log1p(s > 0 ? -r.asOf.fromWindowHighPct : r.asOf.fromWindowLowPct)],
  [
    'logMinutesSinceExtreme',
    (r, s) => log1p(s > 0 ? r.asOf.minutesSinceWindowHigh : r.asOf.minutesSinceWindowLow),
  ],
  ['logPoolAgeHours', (r) => log1p(r.asOf.poolAgeHours)],
  ['sinceOpen', (r) => (r.asOf.sinceOpen ? 1 : 0)],
  [
    'flowImbalance',
    (r, s) => {
      const t = r.trades;
      return t && t.buyUsd + t.sellUsd > 0
        ? s * ((t.buyUsd - t.sellUsd) / (t.buyUsd + t.sellUsd))
        : null;
    },
  ],
  ['walletsPerTrade', (r) => (r.trades ? ratio(r.trades.wallets, r.trades.count) : null)],
];

/**
 * Figures of the day of the recording. They are not what was true at an old move, so the model reads
 * them only in the run that measures the leakage, and the report says so.
 */
const TODAY: readonly Feature<BacktestRow>[] = [
  ['todayLogReserve', (r) => log1p(r.today.reserveUsd)],
  ['todayLogFdv', (r) => log1p(r.today.fdvUsd)],
  ['todayLogHolders', (r) => log1p(r.today.holderCount)],
  ['todayTop10Share', (r) => r.today.top10SharePct],
  ['todayMintAuthoritySet', (r) => flag(r.today.mintAuthoritySet)],
  ['todayFreezeAuthoritySet', (r) => flag(r.today.freezeAuthoritySet)],
];

/** Where the signs of a rug or an exhausted pump lie, among the figures as of the move. */
export const FILTER_SPECS: readonly FilterSpec[] = [
  { feature: 'logGivenBack', side: 'above' },
  { feature: 'logAbsChange', side: 'above' },
  { feature: 'volumeShare1h', side: 'below' },
  { feature: 'logPoolAgeHours', side: 'below' },
];

export type FeatureSet = { names: string[]; rows: ModelRow[]; ungraded: number };

/**
 * The features of one move, as the model reads them, for a move that has no outcome yet: the same
 * figures `modelRows` computes for the table. The sign makes a figure "with the move".
 */
export function asOfFeatures(row: FeatureRow): Record<string, Value> {
  const sign = row.moveDirection === 'up' ? 1 : -1;
  return Object.fromEntries(AS_OF.map(([name, read]) => [name, read(row, sign)]));
}

/** The graded rows of the table as model rows. An ungraded row has no outcome and is left out, as the product leaves it out. */
export function modelRows(
  table: readonly BacktestRow[],
  edges: Edges,
  { includeToday }: { includeToday: boolean },
): FeatureSet {
  const features: readonly Feature<BacktestRow>[] = includeToday ? [...AS_OF, ...TODAY] : AS_OF;
  const rows: ModelRow[] = [];
  for (const row of table) {
    if (row.label.status !== 'graded') continue;
    const sign = row.moveDirection === 'up' ? 1 : -1;
    rows.push({
      id: row.id,
      at: row.moveAt,
      features: Object.fromEntries(features.map(([name, read]) => [name, read(row, sign)])),
      classes: classesOf(row.label, row.moveDirection, edges),
    });
  }
  return { names: features.map(([name]) => name), rows, ungraded: table.length - rows.length };
}

/** The classes each call chooses between, and the columns the calls read. */
export function callSpecs(names: readonly string[]): CallSpecs {
  return {
    size: { name: 'size', classes: ['flat', 'small', 'large'], features: names },
    risk: { name: 'risk', classes: ['crash', 'no_crash'], features: names },
    // "flat" is not a class of the call: a stated direction is a choice between going on and turning.
    continuation: { name: 'continuation', classes: ['continued', 'reversed'], features: names },
  };
}
