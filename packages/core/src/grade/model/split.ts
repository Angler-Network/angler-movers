import { atMs, byTime, type ModelRow } from './row.ts';

/**
 * Forward-chaining folds inside the train split: the rows are cut into `folds + 1` blocks by time, and
 * block i is tested by a model fitted on the blocks before it (less the embargo). A model never sees the future.
 */
export function forwardFolds(
  train: readonly ModelRow[],
  folds: number,
  embargoMs: number,
): { fit: ModelRow[]; test: ModelRow[] }[] {
  const sorted = byTime(train);
  const size = Math.floor(sorted.length / (folds + 1));
  const out: { fit: ModelRow[]; test: ModelRow[] }[] = [];
  for (let i = 1; i <= folds; i++) {
    const test = sorted.slice(i * size, i === folds ? sorted.length : (i + 1) * size);
    const first = test[0];
    if (!first) continue;
    const fit = sorted.slice(0, i * size).filter((row) => atMs(row) + embargoMs <= atMs(first));
    out.push({ fit, test });
  }
  return out;
}
