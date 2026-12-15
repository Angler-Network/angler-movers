import type { LegacyThresholds } from '../schema/expectation-schema.ts';
import type { CallsGrade, Grade, GradedOutcome, MomentumGrade } from '../schema/grade-schema.ts';
import { isCallsGrade } from '../schema/grade-schema.ts';

type Tally = { graded: number; hits: number };

export type GradeSummary = {
  graded: number;
  ungraded: number;
  bandHits: number;
  bandRate: number | null;
  /** Notes that expected up or down: the direction hit is a real call. */
  moving: Tally;
  /** Share of the up or down calls whose direction came true; null with none graded. */
  movingRate: number | null;
  /** Notes that expected flat. Shown apart: the rule made them for stalls until 8 December 2026 and for a slow pace since. */
  flat: Tally;
  /** Share of the up or down calls whose hour was flat: the rate of a rule that always says flat on those notes. */
  alwaysFlatRate: number | null;
  /** From the earliest note to the end of the latest graded hour; null with no graded note. */
  period: { from: string; to: string } | null;
};

const rate = (part: number, whole: number) => (whole > 0 ? part / whole : null);

function tally(graded: readonly { grade: MomentumGrade; outcome: GradedOutcome }[]): Tally {
  return {
    graded: graded.length,
    hits: graded.filter(({ outcome }) => outcome.directionHit).length,
  };
}

/** The grades of the first rule, the one that stated a direction and a size band until 9 December 2026. */
export const momentumGrades = (grades: readonly Grade[]): MomentumGrade[] =>
  grades.filter((grade): grade is MomentumGrade => !isCallsGrade(grade));

/** The grades of notes that stated the three calls. */
export const callsGrades = (grades: readonly Grade[]): CallsGrade[] => grades.filter(isCallsGrade);

export function summarize(grades: readonly MomentumGrade[]): GradeSummary {
  const graded = grades.flatMap((grade) =>
    'directionHit' in grade.outcome ? [{ grade, outcome: grade.outcome }] : [],
  );
  const bandHits = graded.filter(({ outcome }) => outcome.bandHit).length;
  const movingCalls = graded.filter(({ grade }) => grade.expected.direction !== 'flat');
  const flatHours = movingCalls.filter(
    ({ outcome }) => outcome.realizedDirection === 'flat',
  ).length;
  const flat = tally(graded.filter(({ grade }) => grade.expected.direction === 'flat'));
  const moving = tally(movingCalls);
  const times = graded.flatMap(({ grade }) => [grade.notedAt, grade.gradedHour]).sort();
  const [from, to] = [times[0], times.at(-1)];
  return {
    graded: graded.length,
    ungraded: grades.length - graded.length,
    bandHits,
    bandRate: rate(bandHits, graded.length),
    moving,
    movingRate: rate(moving.hits, moving.graded),
    flat,
    alwaysFlatRate: rate(flatHours, moving.graded),
    period: from && to ? { from, to } : null,
  };
}

/** The distinct thresholds the grades were judged with, as stored with each grade. */
export function thresholdsOf(grades: readonly MomentumGrade[]): LegacyThresholds[] {
  const seen = new Map<string, LegacyThresholds>();
  for (const { expected } of grades) {
    const { flatPct, largePct, confirmShare, minTrades } = expected;
    seen.set(JSON.stringify([flatPct, largePct, confirmShare, minTrades]), {
      flatPct,
      largePct,
      confirmShare,
      minTrades,
    });
  }
  return [...seen.values()];
}
