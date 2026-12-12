import type { Evidence, PoolSummary } from '@angler-movers/core';
import { Card } from '@/components/card';
import { FigureLink } from '@/components/figure-link';

type Props = { summary: PoolSummary; byId: ReadonlyMap<string, Evidence> };

/** The pool, the window and the price after, for the side of the note on a wide screen. */
export function KeyFacts({ summary, byId }: Props) {
  const rows: [string, string | undefined][] = [
    ['Pool', summary.pool],
    ['Window', summary.window],
    ['Trades cover', summary.covers],
    ['Price after the news', summary.after?.change],
    ['Candles used', summary.after?.range],
  ];
  return (
    <Card title="Key facts">
      <dl className="space-y-3">
        {rows.map(([label, id]) =>
          id ? (
            <div key={label}>
              <dt className="text-label uppercase tracking-wide text-app-faint">{label}</dt>
              <dd className="mt-0.5 text-body">
                <FigureLink id={id} byId={byId} />
              </dd>
            </div>
          ) : null,
        )}
      </dl>
    </Card>
  );
}
