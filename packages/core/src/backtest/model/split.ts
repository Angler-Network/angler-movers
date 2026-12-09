import { atMs, byTime, type ModelRow } from './row.ts';

export type Split = { train: ModelRow[]; test: ModelRow[]; embargoed: number };

/**
 * Train is the earlier part, test the later one. A train row whose label horizon reaches into the
 * test period is dropped, so no price after the cut shapes a train label. The test period is never
 * used to choose anything.
 */
export function splitByTime(
  rows: readonly ModelRow[],
  trainShare: number,
  embargoMs: number,
): Split {
  const sorted = byTime(rows);
  let cutAt = Math.floor(sorted.length * trainShare);
  // The cut falls between two instants, never inside one: moves of one scan share a time.
  while (cutAt > 0 && sorted[cutAt - 1]?.at === sorted[cutAt]?.at) cutAt--;
  const first = sorted[cutAt];
  const test = sorted.slice(cutAt);
  if (!first) return { train: sorted, test, embargoed: 0 };
  const before = sorted.slice(0, cutAt);
  const train = before.filter((row) => atMs(row) + embargoMs <= atMs(first));
  return { train, test, embargoed: before.length - train.length };
}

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
