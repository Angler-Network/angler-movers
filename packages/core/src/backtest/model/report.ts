import { type Scored, stated } from './pipeline.ts';

export type Rate = { hits: number; n: number; rate: number; low: number; high: number };

/** The Wilson interval: it stays inside 0 to 1 and is honest for a small `n`. */
export function rate(hits: number, n: number, z: number): Rate {
  const p = hits / n;
  const denominator = 1 + z ** 2 / n;
  const centre = (p + z ** 2 / (2 * n)) / denominator;
  const spread = (z * Math.sqrt((p * (1 - p)) / n + z ** 2 / (4 * n ** 2))) / denominator;
  return {
    hits,
    n,
    rate: p,
    low: Math.max(0, centre - spread),
    high: Math.min(1, centre + spread),
  };
}

export type ReportSettings = { coverages: readonly number[]; ciZ: number };

/** How a call stands against the two baselines of the contract, on the held-out rows. */
export type CallReport = {
  /** Held-out rows of the call. */
  rows: number;
  /** Share of each class among them. */
  classShare: Record<string, number>;
  /** The calls the model makes, and how many of them are right. Direction: only the stated ones. */
  rate: Rate | null;
  /** Always the class most frequent in the train split: its hit rate on the held-out rows. */
  majority: { class: string; rate: number };
  /** Always the class most frequent among the held-out rows: the stricter of the two majorities when the mix shifts. */
  heldOutMajority: { class: string; rate: number };
  /** One over the number of classes the call chooses between. */
  coinFlip: number;
  /** `rate` over the highest of the three baselines, as a share of rows. Negative: worse than the baseline. */
  gain: number | null;
  /** The same from the low end of the interval: positive only when the gain is not luck. */
  gainLow: number | null;
  /** For each class: how often the model said it, and how often it was right. */
  perClass: { class: string; said: number; right: number }[];
};

export type DirectionReport = CallReport & {
  /** Share of all held-out rows where a direction is stated. */
  coverage: number;
  /** The top rows by confidence: `coverage` of all rows. `rate` null when too few rows are free of rug signs. */
  atCoverage: { coverage: number; rate: Rate | null }[];
};

const hit = (s: Scored) => s.predicted === s.label;

export function majorityClass(labels: readonly string[]): string {
  const counts = new Map<string, number>();
  for (const label of labels) counts.set(label, (counts.get(label) ?? 0) + 1);
  return [...counts.entries()].reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])[0];
}

function report(
  all: readonly Scored[],
  made: readonly Scored[],
  trainMajority: string,
  coinFlip: number,
  z: number,
): CallReport {
  const labels = [...new Set(all.map((s) => s.label))];
  const majorityRate = all.filter((s) => s.label === trainMajority).length / all.length;
  const heldOutMajority = majorityClass(all.map((s) => s.label));
  const heldOutRate = all.filter((s) => s.label === heldOutMajority).length / all.length;
  const measured = made.length > 0 ? rate(made.filter(hit).length, made.length, z) : null;
  const best = Math.max(majorityRate, heldOutRate, coinFlip);
  return {
    rows: all.length,
    classShare: Object.fromEntries(
      labels.map((cls) => [cls, all.filter((s) => s.label === cls).length / all.length]),
    ),
    rate: measured,
    majority: { class: trainMajority, rate: majorityRate },
    heldOutMajority: { class: heldOutMajority, rate: heldOutRate },
    coinFlip,
    gain: measured ? measured.rate - best : null,
    gainLow: measured ? measured.low - best : null,
    perClass: [...new Set(made.map((s) => s.predicted))].sort().map((cls) => ({
      class: cls,
      said: made.filter((s) => s.predicted === cls).length,
      right: made.filter((s) => s.predicted === cls && hit(s)).length,
    })),
  };
}

/** Size and risk: the model always answers, so the rate is its hit rate on every held-out row. */
export function evaluateAnswers(
  scored: readonly Scored[],
  classCount: number,
  trainMajority: string,
  { ciZ }: ReportSettings,
): CallReport {
  return report(scored, scored, trainMajority, 1 / classCount, ciZ);
}

/**
 * Direction: a class is stated only at or above the threshold (and not blocked by the filter). A row
 * that ends flat is a miss for a stated direction, as the grader counts it. The coin flip is one of
 * two, which is the contract's baseline and is above what a coin does on rows that end flat.
 */
export function evaluateDirection(
  scored: readonly Scored[],
  threshold: number | null,
  trainMajority: string,
  { ciZ, coverages }: ReportSettings,
): DirectionReport {
  const calls = scored.filter((s) => stated(s, threshold) !== undefined);
  const ranked = scored.filter((s) => !s.blocked).sort((a, b) => b.confidence - a.confidence);
  const n = scored.length;
  return {
    ...report(scored, calls, trainMajority, 0.5, ciZ),
    coverage: calls.length / n,
    atCoverage: coverages.map((coverage) => {
      const wanted = Math.ceil(coverage * n);
      const top = ranked.slice(0, wanted);
      return {
        coverage,
        rate: top.length === wanted ? rate(top.filter(hit).length, wanted, ciZ) : null,
      };
    }),
  };
}
