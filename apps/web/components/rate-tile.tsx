import type { CallReport } from '@angler-movers/core';
import { CALL_TITLES } from '@/src/grade-card';

const percent = (share: number) => `${Math.round(share * 100)}%`;

function Bar({ share, label, tone }: { share: number; label: string; tone: string }) {
  return (
    <div className="flex items-center gap-2 text-label text-app-muted">
      <span className="w-24 shrink-0">{label}</span>
      <span aria-hidden className="h-2 flex-1 rounded-full bg-app-chip">
        <span
          className={`block h-2 rounded-full ${tone}`}
          style={{ width: `${Math.round(share * 100)}%` }}
        />
      </span>
      <span className="w-10 shrink-0 text-right tabular-nums">{percent(share)}</span>
    </div>
  );
}

/** One call on the held-out moves: its hit rate as a bar against the best simple rule. */
export function RateTile({ report }: { report: CallReport }) {
  const baseline = report.rate !== null && report.gain !== null ? report.rate - report.gain : null;
  return (
    <section className="rounded-card border border-app-hairline bg-app-card px-card-x py-card-y">
      <h2 className="text-label font-semibold uppercase tracking-wide text-app-faint">
        {CALL_TITLES[report.kind]}
      </h2>
      {report.rate === null || baseline === null ? (
        <p className="mt-2 text-body text-app-muted">Not enough calls to rate.</p>
      ) : (
        <>
          <p className="mt-1 text-hero font-semibold tabular-nums">
            {percent(report.rate)}
            <span className="ml-2 text-body font-normal text-app-muted">
              against {percent(baseline)}
            </span>
          </p>
          <div className="mt-3 grid gap-1.5">
            <Bar share={report.rate} label="The agent" tone="bg-app-up" />
            <Bar share={baseline} label="Best simple rule" tone="bg-app-faint" />
          </div>
        </>
      )}
    </section>
  );
}
