import type { CallKind, CallPair, RecordSide } from '@angler-movers/core';
import { beatText, CALL_TITLES, sampleText, shareText } from '@/src/grades/grade-card.ts';

function Record({
  title,
  kind,
  live,
  side,
  minRated,
}: {
  title: string;
  kind: CallKind;
  live: boolean;
  side: RecordSide;
  minRated: number;
}) {
  return (
    <div className="min-w-0">
      <h3 className="text-label text-app-muted">{title}</h3>
      {side.rated ? (
        <>
          <p className="mt-1 text-metric text-app-ink sm:text-metric-lg">
            {shareText(side.rated.rate)}
          </p>
          <p className="text-label tabular-nums text-app-muted">
            {sampleText(kind, live, side.sample)}
          </p>
          <p className="mt-1 text-label tabular-nums text-app-muted">
            Best simple guess {shareText(side.rated.baseline)}: {beatText(side.rated.gain)}
          </p>
        </>
      ) : (
        <>
          <p className="mt-1 text-metric text-app-ink sm:text-metric-lg">
            {sampleText(kind, live, side.sample)}
          </p>
          <p className="mt-1 text-label tabular-nums text-app-muted">
            Too small a sample to rate. A rate and its simple guess show from {minRated}.
          </p>
        </>
      )}
    </div>
  );
}

/**
 * One published call as a stat tile: its rate on the held-out backtest and its rate on the live
 * graded notes side by side, each with its count and its own best simple guess, so neither is read alone.
 */
export function RateTile({ pair, minRated }: { pair: CallPair; minRated: number }) {
  return (
    <section className="surface-card rounded-card p-4">
      <h2 className="text-title text-app-ink">{CALL_TITLES[pair.kind]}</h2>
      <div className="mt-2 grid grid-cols-2 gap-4">
        <Record
          title="Held-out backtest"
          kind={pair.kind}
          live={false}
          side={pair.heldOut}
          minRated={minRated}
        />
        <Record
          title="Live graded notes"
          kind={pair.kind}
          live
          side={pair.live}
          minRated={minRated}
        />
      </div>
    </section>
  );
}
