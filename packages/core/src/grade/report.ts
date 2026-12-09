import {
  type Baselines,
  baselines,
  CALL_KINDS,
  type CallKind,
  type Counts,
  gainOver,
} from './calls.ts';
import type { CallsGrade } from './grade-schema.ts';
import type { Results } from './results-schema.ts';

/** What one call did over a set of moves: the held-out set of a model or the graded notes of the live agent. */
export type Tally = {
  /** The moves by what their hour turned out to be. */
  counts: Counts;
  /** Moves the call was stated for. For size and risk every move; for the direction, those it was sure of. */
  called: number;
  hits: number;
};

export type CallReport = Baselines & {
  kind: CallKind;
  called: number;
  hits: number;
  /** Share of stated calls that came true; null with none stated. */
  rate: number | null;
  /** Share of the moves the call was stated for. */
  coverage: number | null;
  /** The rate above the best baseline; null with none stated. */
  gain: number | null;
  /** The 95% interval of the rate, as the held-out test measured it; null for the live record. */
  interval: { low: number; high: number } | null;
};

export function callReport(
  kind: CallKind,
  tally: Tally,
  majorityClass: string,
  interval: CallReport['interval'] = null,
): CallReport {
  const base = baselines(kind, tally.counts, majorityClass);
  const rate = tally.called > 0 ? tally.hits / tally.called : null;
  return {
    ...base,
    kind,
    called: tally.called,
    hits: tally.hits,
    rate,
    coverage: base.n > 0 ? tally.called / base.n : null,
    gain: rate === null ? null : gainOver(rate, base),
    interval,
  };
}

/**
 * The call with the largest honest gain over its baseline, not the largest raw rate. A call that does
 * not beat its baselines can still be the best of three: the caller says so when the gain is not above zero.
 */
export function headlineCall(reports: readonly CallReport[]): CallReport | undefined {
  return reports
    .filter((report) => report.gain !== null)
    .reduce<CallReport | undefined>(
      (best, report) =>
        best === undefined || (report.gain ?? 0) > (best.gain ?? 0) ? report : best,
      undefined,
    );
}

const emptyTally = (): Tally => ({ counts: {}, called: 0, hits: 0 });

/**
 * The live record of the graded notes that stated the three calls, per call. A note that was graded
 * counts for each call it stated; a direction the note called unclear adds to the moves counted but
 * not to the calls.
 */
export function liveTallies(grades: readonly CallsGrade[]): Record<CallKind, Tally> {
  const tallies = { size: emptyTally(), risk: emptyTally(), direction: emptyTally() };
  for (const { outcome } of grades) {
    if (!('calls' in outcome)) continue;
    for (const kind of CALL_KINDS) {
      const result = outcome.calls[kind];
      if (!result) continue;
      const tally = tallies[kind];
      tally.counts[result.realized] = (tally.counts[result.realized] ?? 0) + 1;
      if (result.hit !== undefined) tally.called++;
      if (result.hit) tally.hits++;
    }
  }
  return tallies;
}

/** The results file names the direction call "continuation". */
const RESULT_KEY = { size: 'size', risk: 'risk', direction: 'continuation' } as const;

/**
 * The held-out report of each call, from the results file. A call that was never stated has no rate;
 * for the direction that is the result: no threshold on the train split made it better than the baselines.
 */
export function heldOutReports(results: Results): CallReport[] {
  return CALL_KINDS.map((kind) => {
    const { rows, classShare, rate, majority } = results.asOf[RESULT_KEY[kind]];
    const counts = Object.fromEntries(
      Object.entries(classShare).map(([name, share]) => [name, Math.round(share * rows)]),
    );
    const tally = { counts, called: rate?.n ?? 0, hits: rate?.hits ?? 0 };
    return callReport(kind, tally, majority.class, rate && { low: rate.low, high: rate.high });
  });
}

/** The live record of the graded notes that stated calls, against the same baselines as the held-out test. */
export function liveReports(grades: readonly CallsGrade[], results: Results): CallReport[] {
  const tallies = liveTallies(grades);
  return CALL_KINDS.map((kind) =>
    callReport(kind, tallies[kind], results.asOf[RESULT_KEY[kind]].majority.class),
  );
}
