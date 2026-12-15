import { MS_PER_SEC } from '../../util/time.ts';
import type { BacktestRow } from './row-schema.ts';

export interface TimeSplit {
  train: BacktestRow[];
  test: BacktestRow[];
  /** The first instant of the test split. */
  testStart: string;
}

/**
 * The split of docs/backtest.md. Rows are sorted by `moveAt`; the first `trainShare` of them, cut at an
 * instant (rows of one instant stay together), are train and the rest are test. A train row whose label
 * hour ends after the test starts is dropped, so no train label looks at prices of the test period.
 */
export function splitByTime(
  rows: readonly BacktestRow[],
  trainShare: number,
  horizonSec: number,
): TimeSplit | undefined {
  const sorted = [...rows].sort((a, b) => a.moveAt.localeCompare(b.moveAt));
  const cutRow = sorted[Math.floor(sorted.length * trainShare)];
  if (!cutRow) return undefined;
  const testStart = cutRow.moveAt;
  const testStartMs = Date.parse(testStart);
  return {
    train: sorted.filter(
      (row) =>
        row.moveAt < testStart && Date.parse(row.moveAt) + horizonSec * MS_PER_SEC <= testStartMs,
    ),
    test: sorted.filter((row) => row.moveAt >= testStart),
    testStart,
  };
}
