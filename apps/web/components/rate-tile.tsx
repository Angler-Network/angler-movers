import type { CallReport } from '@angler-movers/core';
import { CALL_TITLES } from '@/src/grade-card';

const PERCENT = 100;
const percent = (share: number) => `${Math.round(share * PERCENT)}%`;
/** The gain over the best simple rule in percentage points, signed with the true minus. */
const points = (gain: number) => {
  const value = Math.round(gain * PERCENT);
  return `${value > 0 ? '+' : value < 0 ? '−' : ''}${Math.abs(value)} pts`;
};

/**
 * One call on the held-out moves as a stat tile, in the anatomy of the Angler Trade portfolio card: the
 * label, the hit rate, and a small line with its gain over the best simple rule.
 */
export function RateTile({ report }: { report: CallReport }) {
  const baseline = report.rate !== null && report.gain !== null ? report.rate - report.gain : null;
  return (
    <section className="surface-card rounded-2xl px-4 py-3">
      <h2 className="text-[11px] font-medium text-app-faint">{CALL_TITLES[report.kind]}</h2>
      {report.rate === null || report.gain === null || baseline === null ? (
        <p className="mt-2 text-[12px] text-app-muted">Not enough calls to rate.</p>
      ) : (
        <>
          <p className="mt-1 text-[28px] font-semibold leading-tight tabular-nums text-app-ink">
            {percent(report.rate)}
          </p>
          <p className="mt-0.5 text-[12px] tabular-nums text-app-muted">
            <span
              className={
                report.gain > 0 ? 'text-app-accent' : report.gain < 0 ? 'text-app-danger' : ''
              }
            >
              {points(report.gain)}
            </span>{' '}
            against {percent(baseline)} for the best simple rule
          </p>
        </>
      )}
    </section>
  );
}
