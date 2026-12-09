import type { ModelRow } from './row.ts';

/** A feature and the side of it where the sign of a rug or an exhausted pump lies. */
export type FilterSpec = { feature: string; side: 'above' | 'below' };

/** `above`: a value over the cut trips the rule. `below`: a value under it does. A missing value never does. */
export type FilterRule = FilterSpec & { cut: number };

export type FilterSettings = {
  /** Candidate cuts: the feature value that leaves this share of the train rows on the safe side. */
  quantiles: readonly number[];
  /** A cut is kept only if the share of up moves that went on, among the rows beyond it, is at most this. */
  maxContinuedShare: number;
  /** ...and only if at least this many rows lie beyond it. */
  minRows: number;
};

const trips = (rule: FilterRule, value: number | null | undefined): boolean =>
  typeof value === 'number' && (rule.side === 'above' ? value > rule.cut : value < rule.cut);

export const rugSigns = (
  rules: readonly FilterRule[],
  row: Pick<ModelRow, 'features'>,
): boolean =>
  rules.some((rule) => trips(rule, row.features[rule.feature]));

function quantile(sorted: readonly number[], q: number): number {
  const index = Math.min(sorted.length - 1, Math.max(0, Math.floor(q * (sorted.length - 1))));
  return sorted[index] ?? 0;
}

/**
 * For each feature, the widest cut beyond which the train split says an up move rarely goes on. No cut
 * qualifies, no rule: a feature that shows no reversal in the train split filters nothing. Only up
 * moves count: the filter takes back a call that an up move goes on.
 */
export function learnFilter(
  rows: readonly ModelRow[],
  specs: readonly FilterSpec[],
  settings: FilterSettings,
): FilterRule[] {
  const rules: FilterRule[] = [];
  const upMoves = rows.filter((row) => row.features.moveUp === 1);
  for (const spec of specs) {
    const known = upMoves.filter((row) => typeof row.features[spec.feature] === 'number');
    const sorted = known.flatMap((row) => row.features[spec.feature] ?? []).sort((a, b) => a - b);
    // A quantile is the share of rows left on the safe side: the tail it cuts off is the same for both sides.
    const tail = (q: number) => quantile(sorted, spec.side === 'above' ? q : 1 - q);
    const cuts = [...new Set(settings.quantiles.map(tail))];
    // The widest cut is the one that trips on the most rows.
    cuts.sort((a, b) => (spec.side === 'above' ? a - b : b - a));
    for (const cut of cuts) {
      const beyond = known.filter((row) => trips({ ...spec, cut }, row.features[spec.feature]));
      const wentOn = beyond.filter((row) => row.classes.continuation === 'continued').length;
      if (
        beyond.length >= settings.minRows &&
        wentOn / beyond.length <= settings.maxContinuedShare
      ) {
        rules.push({ ...spec, cut });
        break;
      }
    }
  }
  return rules;
}
