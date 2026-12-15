import type { BacktestConfig } from '../config.ts';
import type { BacktestRow } from './row-schema.ts';

const EDGE_DECIMALS = 2;

/** The value at quantile `q` of a list, nearest rank. */
function quantile(sorted: readonly number[], q: number): number {
  return sorted[Math.floor(q * (sorted.length - 1))] ?? Number.NaN;
}

/**
 * The size edges and the crash size that the train rows suggest: where the size of the next hour (percent,
 * unsigned) is "flat" and "large" by the configured quantiles, and the drop that the configured share of
 * the rows exceeds. The test rows never reach this function. The values are then fixed in config.
 */
export function trainEdges(
  train: readonly BacktestRow[],
  { edgeQuantiles }: Pick<BacktestConfig, 'edgeQuantiles'>,
) {
  const graded = train.flatMap((row) => (row.label.status === 'graded' ? [row.label] : []));
  const sizes = graded.map((l) => Math.abs(l.returnPct)).sort((a, b) => a - b);
  const drops = graded
    .flatMap((l) => (l.maxDropPct === null ? [] : [-l.maxDropPct]))
    .sort((a, b) => b - a);
  const fixed = (value: number) => Number(value.toFixed(EDGE_DECIMALS));
  return {
    sizeFlatPct: fixed(quantile(sizes, edgeQuantiles.flat)),
    sizeLargePct: fixed(quantile(sizes, edgeQuantiles.large)),
    crashPct: fixed(quantile(drops, edgeQuantiles.crash)),
    trainRows: graded.length,
  };
}
