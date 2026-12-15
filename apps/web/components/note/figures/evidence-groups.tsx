import type { Evidence, PoolSummary } from '@angler-movers/core';
import { EvidenceTable } from '@/components/note/figures/evidence-table.tsx';
import { FoldCard } from '@/components/ui/card.tsx';
import { formatAddress } from '@/src/core.ts';

const idNumber = (id: string) => Number(id.slice(1));

/** What the pool traded before the news, in USD: the order of the pools in the table. */
function volumeOf(byId: ReadonlyMap<string, Evidence>, pool: PoolSummary): number {
  const usd = (id: string | undefined) => {
    const value = id === undefined ? undefined : byId.get(id)?.value;
    return typeof value === 'number' ? value : 0;
  };
  return usd(pool.buyUsd) + usd(pool.sellUsd);
}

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
    <FoldCard title={`Data (${evidence.length} figures)`} hint="each linked to its source">
      <div className="space-y-5">
        {general.length > 0 && (
          <section>
            <h3 className="mb-1 text-body font-semibold">The news and the token</h3>
            <EvidenceTable evidence={general} />
          </section>
        )}
        {[...starts]
          .map((start, index) => ({
            ...start,
            until: starts[index + 1]?.from ?? Number.POSITIVE_INFINITY,
          }))
          .sort((a, b) => volumeOf(byId, b.pool) - volumeOf(byId, a.pool) || a.from - b.from)
          .map(({ pool, from, until }) => {
            const items = evidence.filter(
              (item) => idNumber(item.id) >= from && idNumber(item.id) < until,
            );
            const address = byId.get(pool.pool)?.value;
            const table = (
              <>
                <h3 className="mb-1 text-body font-semibold">
                  Pool {typeof address === 'string' ? formatAddress(address) : pool.pool},{' '}
                  {pool.series === 'large' ? 'large trades only' : 'all trades'}
                </h3>
                <EvidenceTable evidence={items} />
              </>
            );
            return pool.empty ? (
              <details key={pool.pool}>
                <summary className="min-h-11 cursor-pointer text-body text-app-muted">
                  Pool {typeof address === 'string' ? formatAddress(address) : pool.pool}: no trades
                  in the window ({items.length} figures)
                </summary>
                <section className="mt-2">{table}</section>
              </details>
            ) : (
              <section key={pool.pool}>{table}</section>
            );
          })}
      </div>
    </FoldCard>
  );
}
