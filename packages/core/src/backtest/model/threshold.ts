import type { Scored } from './pipeline.ts';

export type ThresholdSettings = { targetPrecision: number; minCalls: number };

export type ThresholdChoice = {
  /** A direction is stated at or above this confidence. Null: no confidence made enough calls, so none is stated. */
  threshold: number | null;
  /** False when no threshold reached the target precision and the one with the highest precision was taken. */
  reachedTarget: boolean;
};

/**
 * The lowest confidence at which the out-of-fold calls of the train split reach the target precision
 * with at least `minCalls` calls: the most coverage the target allows. When none does, the confidence
 * with the highest precision among those that make `minCalls` calls, and `reachedTarget` is false.
 */
export function chooseThreshold(
  outOfFold: readonly Scored[],
  { targetPrecision, minCalls }: ThresholdSettings,
): ThresholdChoice {
  const ranked = outOfFold.filter((s) => !s.blocked).sort((a, b) => b.confidence - a.confidence);
  let hits = 0;
  let meeting: number | undefined;
  let best: { threshold: number; precision: number } | undefined;
  for (const [i, s] of ranked.entries()) {
    if (s.predicted === s.label) hits++;
    const calls = i + 1;
    const lastOfTie = ranked[calls]?.confidence !== s.confidence;
    if (!lastOfTie || calls < minCalls) continue;
    const precision = hits / calls;
    if (precision >= targetPrecision) meeting = s.confidence;
    if (!best || precision >= best.precision) best = { threshold: s.confidence, precision };
  }
  if (meeting !== undefined) return { threshold: meeting, reachedTarget: true };
  return { threshold: best?.threshold ?? null, reachedTarget: false };
}
