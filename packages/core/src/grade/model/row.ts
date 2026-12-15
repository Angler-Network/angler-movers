import type { Classes } from '../../backtest/table/classes.ts';

export type CallName = keyof Classes;

/**
 * A move as the model sees it: the numbers read at its time (`features.ts`) and the class of each
 * call, from what the price did in the hour after it. Built from a graded row of the backtest table.
 */
export type ModelRow = {
  id: string;
  /** The time of the move. Rows are ordered and split by it. */
  at: string;
  /** Null where the data did not exist at the time of the move. */
  features: Record<string, number | null>;
  classes: Classes;
};

export const atMs = (row: Pick<ModelRow, 'at'>): number => Date.parse(row.at);

export const byTime = (rows: readonly ModelRow[]): ModelRow[] =>
  [...rows].sort((a, b) => atMs(a) - atMs(b));
