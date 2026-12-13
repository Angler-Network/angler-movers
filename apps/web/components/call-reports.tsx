import type { CallReport } from '@angler-movers/core';
import {
  baselineLine,
  CALL_QUESTIONS,
  CALL_TITLES,
  callCount,
  directionNeverLine,
  dropLine,
  gainLine,
} from '@/src/grade-card';

const percent = (share: number) => `${Math.round(share * 100)}%`;

/**
 * One block per call: its rate, the three simple guesses it has to beat and its sample size. A call is
 * worth something only above the highest baseline, so the gain is the line that matters. A rate under
 * `minRated` calls is not shown as a rate, and the simple guesses under `minRated` moves are not shown at all:
 * 0% and 100% from two notes would read as a finding.
 */
export function CallReports({
  reports,
  minRated,
  directionThreshold,
  crashPct,
}: {
  reports: readonly CallReport[];
  minRated: number;
  /** The confidence a direction is stated at, from the model file; null when none is. */
  directionThreshold: number | null;
  /** The fall that counts as a sharp drop, from the results file: the risk call states it. */
  crashPct: number;
}) {
  return (
    <ul className="mt-3 grid gap-3">
      {reports.map((report) => (
        <li key={report.kind} className="rounded-inset border border-app-hairline px-3 py-2">
          <p className="flex flex-wrap items-baseline justify-between gap-x-3">
            <span className="text-body font-semibold">{CALL_TITLES[report.kind]}</span>
            <span className="text-label text-app-muted">{CALL_QUESTIONS[report.kind]}</span>
          </p>
          {report.kind === 'risk' && (
            <p className="mt-1 text-label text-app-muted">{dropLine(crashPct)}</p>
          )}
          {report.rate === null || report.called < minRated ? (
            <p className="mt-1 text-body text-app-muted">
              {(report.kind === 'direction' && report.called === 0
                ? directionNeverLine(directionThreshold)
                : undefined) ?? `${callCount(report.kind, report.called)}: too few to rate.`}
            </p>
          ) : (
            <>
              <p className="mt-1 text-section font-semibold tabular-nums">{percent(report.rate)}</p>
              <p className="text-body text-app-muted">
                right in {report.hits} of {callCount(report.kind, report.called)}
                {report.interval &&
                  ` (the true rate is probably between ${percent(report.interval.low)} and ${percent(report.interval.high)})`}
                ; {gainLine(report.gain)}.
              </p>
            </>
          )}
          <p className="mt-1 text-label text-app-muted">
            {baselineLine(report, minRated)}
            {report.kind === 'direction' && report.coverage !== null && report.called > 0 && (
              <> A direction was stated on {percent(report.coverage)} of the moves.</>
            )}
          </p>
        </li>
      ))}
    </ul>
  );
}
