import type { Grade } from './grade-schema.ts';

export type GradeSummary = {
  graded: number;
  ungraded: number;
  directionHits: number;
  bandHits: number;
  /** Share of graded notes whose direction came true; null with no graded note. */
  directionRate: number | null;
  bandRate: number | null;
  /** From the earliest note to the end of the latest graded hour; null with no graded note. */
  period: { from: string; to: string } | null;
};

export function summarize(grades: readonly Grade[]): GradeSummary {
  const graded = grades.flatMap((grade) =>
    grade.outcome.status === 'graded' ? [{ grade, outcome: grade.outcome }] : [],
  );
  const directionHits = graded.filter(({ outcome }) => outcome.directionHit).length;
  const bandHits = graded.filter(({ outcome }) => outcome.bandHit).length;
  const times = graded.flatMap(({ grade }) => [grade.notedAt, grade.gradedHour]).sort();
  const [from, to] = [times[0], times.at(-1)];
  return {
    graded: graded.length,
    ungraded: grades.length - graded.length,
    directionHits,
    bandHits,
    directionRate: graded.length > 0 ? directionHits / graded.length : null,
    bandRate: graded.length > 0 ? bandHits / graded.length : null,
    period: from && to ? { from, to } : null,
  };
}
