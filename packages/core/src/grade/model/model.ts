import { type FitSettings, fitLogistic, type Logistic, probability } from './logistic.ts';
import type { CallName, ModelRow } from './row.ts';

/** What one call asks of the model: which call, the classes it chooses between and the columns it reads. */
export type CallSpec = {
  name: CallName;
  classes: readonly string[];
  features: readonly string[];
};

/** One call's model: the column order, how to standardize it and one regression per class (class against the rest). */
export type CallModel = {
  features: string[];
  means: number[];
  stds: number[];
  heads: Record<string, Logistic>;
};

export type Scores = Record<string, number>;

function moments(rows: readonly ModelRow[], feature: string) {
  const values = rows.flatMap((row) => row.features[feature] ?? []);
  if (values.length === 0) return { mean: 0, std: 1 };
  const mean = values.reduce((a, b) => a + b, 0) / values.length;
  const variance = values.reduce((a, b) => a + (b - mean) ** 2, 0) / values.length;
  return { mean, std: variance > 0 ? Math.sqrt(variance) : 1 };
}

/** A missing value takes the mean of the train split, which is 0 once standardized: it pushes neither way. */
function vector(
  model: Pick<CallModel, 'features' | 'means' | 'stds'>,
  row: Pick<ModelRow, 'features'>,
) {
  return model.features.map((feature, j) => {
    const value = row.features[feature];
    return typeof value === 'number' ? (value - (model.means[j] ?? 0)) / (model.stds[j] ?? 1) : 0;
  });
}

export function trainModel(
  rows: readonly ModelRow[],
  call: CallSpec,
  lambda: number,
  fit: FitSettings,
): CallModel {
  const stats = call.features.map((feature) => moments(rows, feature));
  const base = {
    features: [...call.features],
    means: stats.map((s) => s.mean),
    stds: stats.map((s) => s.std),
  };
  const x = rows.map((row) => vector(base, row));
  const heads = Object.fromEntries(
    call.classes.map((cls) => [
      cls,
      fitLogistic(
        x,
        rows.map((row) => row.classes[call.name] === cls),
        lambda,
        fit,
      ),
    ]),
  );
  return { ...base, heads };
}

export function scoreRow(model: CallModel, row: Pick<ModelRow, 'features'>): Scores {
  const x = vector(model, row);
  return Object.fromEntries(
    Object.entries(model.heads).map(([cls, head]) => [cls, probability(head, x)]),
  );
}

/** The class the model leans to, and how likely it is. */
export function lean(scores: Scores): { predicted: string; confidence: number } {
  let best = { predicted: '', confidence: -1 };
  for (const [predicted, confidence] of Object.entries(scores)) {
    if (confidence > best.confidence) best = { predicted, confidence };
  }
  return best;
}
