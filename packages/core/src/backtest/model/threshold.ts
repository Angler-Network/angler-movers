import type { Scored } from './pipeline.ts';

export type ThresholdSettings = { targetPrecision: number; minCalls: number };

/**
 * The lowest confidence at which the out-of-fold calls of the train rows reach the target precision
 * with at least `minCalls` calls: the most coverage the target allows. A direction is stated at or
 * above it. Null when no confidence does: the model is not strong anywhere, so a note never states
 * a direction (a threshold that misses the target is not a strong one).
 */
export function chooseThreshold(
  outOfFold: readonly Scored[],
  { targetPrecision, minCalls }: ThresholdSettings,
): number | null {
  const ranked = outOfFold.filter((s) => !s.blocked).sort((a, b) => b.confidence - a.confidence);
  let hits = 0;
  let threshold: number | null = null;
  for (const [i, s] of ranked.entries()) {
    if (s.predicted === s.label) hits++;
    const calls = i + 1;
    const lastOfTie = ranked[calls]?.confidence !== s.confidence;
    if (lastOfTie && calls >= minCalls && hits / calls >= targetPrecision) threshold = s.confidence;
  }
  return threshold;
}
