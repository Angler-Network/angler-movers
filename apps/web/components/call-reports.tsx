import type { CallReport } from '@angler-movers/core';
import { plural } from '@/src/core';
import { CALL_QUESTIONS, CALL_TITLES, directionNeverLine, gainLine } from '@/src/grade-card';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/**
 * One block per call: its rate, the three baselines it has to beat and its sample size. A call is
 * worth something only above the highest baseline, so the gain is the line that matters. A rate under
 * `minRated` moves is not shown as a rate.
 */
export function CallReports({
  reports,
  minRated,
  directionThreshold,
}: {
  reports: readonly CallReport[];
  minRated: number;
  /** The confidence a direction is stated at, from the model file; null when none is. */
  directionThreshold: number | null;
}) {
  return (
    <ul className="mt-3 grid gap-3">
      {reports.map((report) => (
        <li key={report.kind} className="rounded-card border border-app-hairline px-3 py-2">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-small font-semibold">{CALL_TITLES[report.kind]}</span>
            <span className="text-caption text-app-muted">{CALL_QUESTIONS[report.kind]}</span>
          </p>
          {report.rate === null || report.called < minRated ? (
            <p className="mt-1 text-small text-app-muted">
              {(report.kind === 'direction' && report.called === 0
                ? directionNeverLine(directionThreshold)
                : undefined) ??
                `${report.called} ${plural(report.called, 'call')} stated: too few to rate.`}
            </p>
          ) : (
            <>
              <p className="mt-1 text-2xl font-semibold tabular-nums">{percent(report.rate)}</p>
              <p className="text-small text-app-muted">
                right in {report.hits} of {report.called} stated {plural(report.called, 'call')}
                {report.interval &&
                  ` (95% interval ${percent(report.interval.low)} to ${percent(report.interval.high)})`}
                ; {gainLine(report.gain)}.
              </p>
            </>
          )}
          <p className="mt-1 text-caption text-app-muted">
            Baselines: always calling the most common class of the earlier moves,{' '}
            {percent(report.trainMajority)}; of these moves, {percent(report.heldOutMajority)}; a
            coin flip, {percent(report.coinFlip)}. The gain is measured against the highest. Moves
            counted: {report.n}.
            {report.kind === 'direction' && report.coverage !== null && report.called > 0 && (
              <> A direction was stated on {percent(report.coverage)} of the moves.</>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
