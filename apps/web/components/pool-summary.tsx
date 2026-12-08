import type { Evidence, PoolSummary } from '@angler-movers/core';
import { Card } from '@/components/card';
import { FigureLink } from '@/components/figure-link';

type Props = { summary: PoolSummary; byId: ReadonlyMap<string, Evidence> };

const isCovered = (summary: PoolSummary, byId: ReadonlyMap<string, Evidence>) =>
  summary.covered !== undefined && byId.get(summary.covered)?.value === 'yes';

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-[11px] uppercase tracking-wide text-app-faint">{label}</dt>
      <dd className="mt-0.5 text-[14px]">{children}</dd>
    </div>
  );
}

/**
 * One pool at a glance: the flow before the news, the buyers, the price after. Each cell is a stored
 * figure with its link. The sentences below hold the same facts as grounded text.
 */
export function PoolSummaryCard({ summary, byId }: Props) {
  const covered = isCovered(summary, byId);
  const figure = (id: string | undefined) => <FigureLink id={id} byId={byId} />;
  const trades = (id: string | undefined) => (id && byId.get(id)?.value === 1 ? 'trade' : 'trades');
  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-[13px]">
        <span className="text-[12px] font-semibold uppercase tracking-wide text-app-faint">
          Pool
        </span>
        {figure(summary.pool)}
        <span className="text-app-muted">before the news, {figure(summary.window)}</span>
        <span className="ml-auto rounded-full border border-app-hairline-strong px-2 py-0.5 text-[11px] text-app-muted">
          {covered ? 'Whole window covered' : 'Does not cover the whole window'}
        </span>
      </div>
      {summary.empty ? (
        <p className="text-[14px] text-app-muted">
          No trades in the data for this window
          {covered ? '' : ' (the data does not cover all of it)'}.
        </p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-4">
          <Cell label="Bought">
            {figure(summary.buyUsd)}{' '}
            <span className="text-app-muted">
              in {figure(summary.buyCount)} {trades(summary.buyCount)}
            </span>
          </Cell>
          <Cell label="Sold">
            {figure(summary.sellUsd)}{' '}
            <span className="text-app-muted">
              in {figure(summary.sellCount)} {trades(summary.sellCount)}
            </span>
          </Cell>
          <Cell label="Wallets">{figure(summary.wallets)}</Cell>
          <Cell label="Series">
            {summary.series === 'large' ? 'Large trades only' : 'All trades'}
          </Cell>
        </dl>
      )}

      {summary.buyers.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-app-faint">
            Buyers before publication
          </h3>
          <table className="w-full text-left text-[13px]">
            <thead className="text-[11px] uppercase tracking-wide text-app-faint">
              <tr>
                <th className="py-1 pr-3 font-medium">Wallet</th>
                <th className="py-1 pr-3 font-medium">Bought</th>
                <th className="py-1 font-medium">Largest transaction</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-app-hairline">
              {summary.buyers.map((buyer) => (
                <tr key={buyer.wallet}>
                  <td className="py-1.5 pr-3">{figure(buyer.wallet)}</td>
                  <td className="py-1.5 pr-3">{figure(buyer.usd)}</td>
                  <td className="py-1.5">{figure(buyer.tx)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {summary.after && (
        <p className="mt-4 text-[14px]">
          <span className="text-app-muted">
            Price after the news, {figure(summary.after.range)}:{' '}
          </span>
          {figure(summary.after.open)} to {figure(summary.after.close)},{' '}
          {figure(summary.after.change)}
        </p>
      )}
    </Card>
  );
}
