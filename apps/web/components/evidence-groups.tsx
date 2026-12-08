import type { Evidence, PoolSummary } from '@angler-movers/core';
import { SURFACE } from '@/components/card';
import { EvidenceTable } from '@/components/evidence-table';
import { formatAddress } from '@/src/core';

const idNumber = (id: string) => Number(id.slice(1));

/**
 * The evidence of a Who knew note, grouped as it was stored: first what is not about a pool (the
 * news, the token), then each pool with its trades and its price after. A pool starts at the item
 * that holds its address, so no label has to say which pool it is about. Collapsed: the cards above
 * show the same figures.
 */
export function EvidenceGroups({
  evidence,
  summary,
}: {
  evidence: readonly Evidence[];
  summary: readonly PoolSummary[];
}) {
  const starts = summary
    .map((pool) => ({ pool, from: idNumber(pool.pool) }))
    .sort((a, b) => a.from - b.from);
  const firstPool = starts[0]?.from ?? Number.POSITIVE_INFINITY;
  const general = evidence.filter((item) => idNumber(item.id) < firstPool);
  const byId = new Map(evidence.map((item) => [item.id, item]));
  return (
    <details className={`${SURFACE} px-card-x py-card-y`}>
      <summary className="cursor-pointer">
        <h2 className="inline text-caption font-semibold uppercase tracking-wide text-app-faint">
          Data behind the note
        </h2>{' '}
        <span className="text-small text-app-muted">
          ({evidence.length} stored figures, each linked to its source)
        </span>
      </summary>
      <div className="mt-3 space-y-5">
        {general.length > 0 && (
          <section>
            <h3 className="mb-1 text-small font-semibold">The news and the token</h3>
            <EvidenceTable evidence={general} />
          </section>
        )}
        {starts.map(({ pool, from }, index) => {
          const until = starts[index + 1]?.from ?? Number.POSITIVE_INFINITY;
          const items = evidence.filter(
            (item) => idNumber(item.id) >= from && idNumber(item.id) < until,
          );
          const address = byId.get(pool.pool)?.value;
          return (
            <section key={pool.pool}>
              <h3 className="mb-1 text-small font-semibold">
                Pool {typeof address === 'string' ? formatAddress(address) : pool.pool},{' '}
                {pool.series === 'large' ? 'large trades only' : 'all trades'}
              </h3>
              <EvidenceTable evidence={items} />
            </section>
          );
        })}
      </div>
    </details>
  );
}
