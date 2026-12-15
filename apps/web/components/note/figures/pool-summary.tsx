import type { Evidence, PoolSummary } from '@angler-movers/core';
import { stacked } from '@/components/home/stacked-table.ts';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { Card } from '@/components/ui/card.tsx';
import { NO_DATA_TEXT, noFlowKind, plural } from '@/src/core.ts';

const SIGNER_NOTE =
  "Amounts are the signer's: the wallet that signed the transaction. It can differ from the wallet that received the token.";

type Props = { summary: PoolSummary; byId: ReadonlyMap<string, Evidence> };

/** A figure column of a window table: right-aligned in tabular figures once the table is a table. */
const NUMBER_HEAD = 'py-1 pr-3 font-normal sm:text-right';
const NUMBER_CELL = `${stacked.cell} tabular-nums sm:text-right`;

const isCovered = (summary: PoolSummary, byId: ReadonlyMap<string, Evidence>) =>
  summary.covered !== undefined && byId.get(summary.covered)?.value === 'yes';

function Cell({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-label text-app-muted">{label}</dt>
      <dd className="mt-0.5 text-body">{children}</dd>
    </div>
  );
}

/** The price after the news. A note stored before the horizon was kept has no candle count or horizon: those are left out, not shown as dashes. */
export function PriceAfter({
  after,
  byId,
}: {
  after: NonNullable<PoolSummary['after']>;
  byId: ReadonlyMap<string, Evidence>;
}) {
  const figure = (id: string | undefined) => <FigureLink id={id} byId={byId} />;
  const candles = after.candles ? Number(byId.get(after.candles)?.value) : undefined;
  const over = after.complete ? byId.get(after.complete)?.value === 'yes' : undefined;
  return (
    <p className="mt-4 text-body">
      <span className="text-app-muted">
        Price after the news, {figure(after.range)}
        {candles !== undefined && (
          <>
            , {figure(after.candles)} {plural(candles, 'candle')}
          </>
        )}
        :{' '}
      </span>
      {figure(after.open)} to {figure(after.close)}, {figure(after.change)}
      {after.horizon && (
        <span className="text-app-muted">
          {' '}
          (horizon {figure(after.horizon)}
          {over === false ? ', not over when read: part of it' : ''})
        </span>
      )}
    </p>
  );
}

/**
 * CoinGecko names the signer of a transaction, and the amounts are the signer's. The cell says what
 * the transaction showed about who received the token: the signer did, another wallet did, or it
 * was not read. The sentences of the note use the same words.
 */
function walletCell(buyer: PoolSummary['buyers'][number], byId: ReadonlyMap<string, Evidence>) {
  const figure = (id: string | undefined) => <FigureLink id={id} byId={byId} />;
  const receiver = buyer.receiver === undefined ? undefined : byId.get(buyer.receiver);
  if (!receiver) {
    return (
      <>
        {figure(buyer.wallet)} <span className="text-app-muted">signer, receiver not read</span>
      </>
    );
  }
  if (receiver.value === byId.get(buyer.wallet)?.value) {
    return (
      <>
        {figure(buyer.wallet)} <span className="text-app-muted">signed and received</span>
      </>
    );
  }
  return (
    <>
      {figure(buyer.receiver)}{' '}
      <span className="text-app-muted">signed by {figure(buyer.wallet)}</span>
    </>
  );
}

/** What the signer sold in the same window. A note stored before the figure was kept shows that, not zero. */
function soldCell(
  buyer: Pick<PoolSummary['buyers'][number], 'soldUsd' | 'soldCount'>,
  byId: ReadonlyMap<string, Evidence>,
) {
  if (!buyer.soldUsd || !buyer.soldCount) {
    return <span className="text-app-muted">not stored in this note</span>;
  }
  const count = Number(byId.get(buyer.soldCount)?.value);
  return (
    <>
      <FigureLink id={buyer.soldUsd} byId={byId} />{' '}
      <span className="text-app-muted">
        in <FigureLink id={buyer.soldCount} byId={byId} /> {plural(count, 'trade')}
      </span>
    </>
  );
}

/** What a pool with no trade in the data says, by what the data holds of the window. */
function emptyLine(summary: PoolSummary, figure: (id: string | undefined) => React.ReactNode) {
  switch (noFlowKind(summary)) {
    case 'no-data':
      return (
        <>
          {NO_DATA_TEXT}
          {summary.dataStart && <> (the data starts at {figure(summary.dataStart)})</>}.
        </>
      );
    case 'part':
      return <>No trades in the part of the window the data covers; it does not cover all of it.</>;
    case 'no-large-trades':
      return (
        <>
          No trades above {figure(summary.minTrade)} in the window; smaller trades are not covered.
        </>
      );
    default:
      return <>No trades in the window.</>;
  }
}

/** Wallets that bought and sold in the window, selling as much as they bought or more. They are not buyers before publication. */
export function BoughtAndSold({ summary, byId }: Props) {
  const figure = (id: string | undefined) => <FigureLink id={id} byId={byId} />;
  if (!summary.boughtAndSold || summary.boughtAndSold.length === 0) return null;
  return (
    <div className="mt-4">
      <h3 className="mb-1 text-label font-semibold text-app-muted">
        Bought and sold in the window
      </h3>
      <p className="mb-1 text-body text-app-muted">
        These wallets sold as much as they bought, or more. They are not listed as buyers before
        publication.
      </p>
      <table className={stacked.table}>
        <thead className={stacked.head}>
          <tr>
            <th className="py-1 pr-3 font-normal">Wallet</th>
            <th className={NUMBER_HEAD}>Bought in window</th>
            <th className={NUMBER_HEAD}>Sold in window</th>
          </tr>
        </thead>
        <tbody className={stacked.body}>
          {summary.boughtAndSold.map((wallet) => (
            <tr key={wallet.wallet} className={stacked.row}>
              <td data-label="Wallet" className={stacked.cell}>
                {figure(wallet.wallet)}
              </td>
              <td data-label="Bought in window" className={NUMBER_CELL}>
                {figure(wallet.usd)}
              </td>
              <td data-label="Sold in window" className={NUMBER_CELL}>
                {soldCell(wallet, byId)}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/**
 * One pool at a glance: the flow before the news, the buyers, the price after. Each cell is a stored
 * figure with its link. The sentences below hold the same facts as grounded text.
 */
export function PoolSummaryCard({ summary, byId }: Props) {
  const covered = isCovered(summary, byId);
  const large = summary.series === 'large';
  const figure = (id: string | undefined) => <FigureLink id={id} byId={byId} />;
  const series = large ? <>trades above {figure(summary.minTrade)} only</> : 'all trades';
  const trades = (id: string | undefined) => plural(Number(byId.get(id ?? '')?.value), 'trade');
  return (
    <Card>
      <div className="mb-2 flex flex-wrap items-center gap-2 text-body">
        <span className="text-label font-semibold text-app-muted">Pool</span>
        {figure(summary.pool)}
        <span className="text-app-muted">before the news, {figure(summary.window)}</span>
        <span className="text-app-muted">({series})</span>
        {!covered && summary.dataEnd && (
          <span className="text-app-muted">The data ends {figure(summary.dataEnd)}.</span>
        )}
        <Badge tone={covered ? 'up' : 'warn'} className="ml-auto">
          {covered ? 'Whole window covered' : 'Does not cover the whole window'}
          {large ? ', large trades only' : ''}
        </Badge>
      </div>
      {summary.empty ? (
        <p className="text-body text-app-muted">{emptyLine(summary, figure)}</p>
      ) : (
        <dl className="grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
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
        </dl>
      )}

      {summary.buyers.length > 0 && (
        <div className="mt-4">
          <h3 className="mb-1 text-label font-semibold text-app-muted">
            Buyers before publication
          </h3>
          <p className="mb-1 text-body text-app-muted">{SIGNER_NOTE}</p>
          <table className={stacked.table}>
            <thead className={stacked.head}>
              <tr>
                <th className="py-1 pr-3 font-normal">Wallet</th>
                <th className={NUMBER_HEAD}>Bought in window</th>
                <th className={NUMBER_HEAD}>Sold in window</th>
                <th className="py-1 font-normal">Largest transaction</th>
              </tr>
            </thead>
            <tbody className={stacked.body}>
              {summary.buyers.map((buyer) => (
                <tr key={buyer.wallet} className={stacked.row}>
                  <td data-label="Wallet" className={stacked.cell}>
                    {walletCell(buyer, byId)}
                  </td>
                  <td data-label="Bought in window" className={NUMBER_CELL}>
                    {figure(buyer.usd)}
                  </td>
                  <td data-label="Sold in window" className={NUMBER_CELL}>
                    {soldCell(buyer, byId)}
                  </td>
                  <td data-label="Largest transaction" className={stacked.cell}>
                    {figure(buyer.tx)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <BoughtAndSold summary={summary} byId={byId} />

      {summary.after && <PriceAfter after={summary.after} byId={byId} />}
    </Card>
  );
}
