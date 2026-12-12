import type { Evidence, PoolSummary } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/badge';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { FigureLink } from '@/components/figure-link';
import { formatAddress, formatUsd, plural } from '@/src/core';

type ById = ReadonlyMap<string, Evidence>;
type Buyer = PoolSummary['buyers'][number];

/** Buyers listed before the rest fold into one line. The note orders them: automated-looking wallets last. */
const BUYERS_SHOWN = 5;

const CELL = 'whitespace-nowrap md:table-cell md:py-2 md:pr-3';
const LABEL =
  'before:mr-1.5 before:text-app-faint before:content-[attr(data-label)] md:before:hidden';
const FIGURE = `${CELL} text-label md:text-body ${LABEL}`;
const SECOND = `${FIGURE} text-app-muted`;

const value = (byId: ById, id: string | undefined) => (id ? byId.get(id)?.value : undefined);

function Wallet({ id, byId }: { id: string; byId: ById }) {
  const item = byId.get(id);
  if (!item) return null;
  const address = String(item.value);
  return (
    <span className="inline-flex items-center">
      <span title={address} className="whitespace-nowrap font-mono text-body">
        {formatAddress(address)}
      </span>
      <CopyButton value={address} label={`Copy address ${formatAddress(address)}`} />
      <ExternalAnchor
        href={item.source.url}
        aria-label={`Open ${formatAddress(address)} in the explorer, new tab`}
        className="inline-flex size-11 items-center justify-center rounded-md text-app-muted hover:text-app-ink sm:size-7"
      >
        <ExternalLink className="size-4" aria-hidden />
      </ExternalAnchor>
    </span>
  );
}

/** The tag the note gives a wallet whose signer's trades read as automated, with the reason as the note states it. */
function Tag({ buyer, byId }: { buyer: Buyer; byId: ById }) {
  const reason = value(byId, buyer.signs);
  if (typeof reason !== 'string') return null;
  const trades = value(byId, buyer.trades);
  const title = `${reason}${typeof trades === 'number' ? `, in ${trades} ${plural(trades, 'trade')} of its signer in the window` : ''}`;
  return (
    <Badge tone="warn" title={title} className="ml-1 align-middle">
      Automated-looking
    </Badge>
  );
}

/** Bought minus sold, from the two stored figures; both are in the title. */
function Difference({ buyer, byId }: { buyer: Buyer; byId: ById }) {
  const bought = value(byId, buyer.usd);
  const sold = value(byId, buyer.soldUsd);
  if (typeof bought !== 'number' || typeof sold !== 'number' || sold === 0) return <>-</>;
  const net = bought - sold;
  return (
    <span
      className={net >= 0 ? 'text-app-up' : 'text-app-down'}
      title={`Bought ${formatUsd(bought)} minus sold ${formatUsd(sold)}`}
    >
      {net >= 0 ? '+' : '-'}
      {formatUsd(Math.abs(net))}
    </span>
  );
}

function Row({ buyer, byId, signers }: { buyer: Buyer; byId: ById; signers: boolean }) {
  const receiver = buyer.receiver ?? buyer.wallet;
  const signer = buyer.receiver && value(byId, buyer.receiver) !== value(byId, buyer.wallet);
  const count = value(byId, buyer.signers);
  const soldNothing = value(byId, buyer.soldUsd) === 0;
  return (
    <tr className="flex flex-wrap items-baseline gap-x-4 gap-y-0.5 py-2 md:table-row md:py-0">
      <td className={`${CELL} basis-full`}>
        <Wallet id={receiver} byId={byId} />
        <Tag buyer={buyer} byId={byId} />
        {signer && (
          <span className="block text-label text-app-muted md:hidden">
            signed by {formatAddress(String(value(byId, buyer.wallet)))}
          </span>
        )}
      </td>
      {signers && (
        <td className={`${CELL} hidden md:table-cell`}>
          {signer ? (
            <>
              <Wallet id={buyer.wallet} byId={byId} />
              {typeof count === 'number' && (
                <span className="block text-label text-app-muted">largest of {count} signers</span>
              )}
            </>
          ) : (
            <span className="text-app-faint">same</span>
          )}
        </td>
      )}
      <td className={FIGURE} data-label="Bought">
        <FigureLink id={buyer.usd} byId={byId} />
      </td>
      <td className={SECOND} data-label="Sold">
        {soldNothing ? 'none' : <FigureLink id={buyer.soldUsd} byId={byId} />}
      </td>
      <td className={`${SECOND}${soldNothing ? ' max-md:hidden' : ''}`} data-label="Net">
        <Difference buyer={buyer} byId={byId} />
      </td>
      <td className={SECOND} data-label="Largest transaction">
        <FigureLink id={buyer.tx} byId={byId} />
        {buyer.txUsd && (
          <span className="hidden md:inline">
            {' '}
            (<FigureLink id={buyer.txUsd} byId={byId} />)
          </span>
        )}
      </td>
    </tr>
  );
}

function Head({ signers }: { signers: boolean }) {
  return (
    <thead className="sr-only text-label uppercase tracking-wide text-app-faint md:not-sr-only md:table-header-group">
      <tr className="md:table-row">
        <th className="py-1 pr-3 text-left font-medium">Receiver</th>
        {signers && <th className="py-1 pr-3 text-left font-medium">Signer</th>}
        <th className="py-1 pr-3 text-left font-medium">Bought</th>
        <th className="py-1 pr-3 text-left font-medium">Sold</th>
        <th className="py-1 pr-3 text-left font-medium" title="Bought minus sold">
          Net
        </th>
        <th className="py-1 text-left font-medium">Largest transaction</th>
      </tr>
    </thead>
  );
}

/**
 * The buyers before publication of one pool, as the note groups and orders them: one row for each
 * receiver, automated-looking wallets last and tagged. The smaller ones fold.
 */
export function BuyersTable({ buyers, byId }: { buyers: PoolSummary['buyers']; byId: ById }) {
  if (buyers.length === 0) return null;
  const signers = buyers.some(
    (buyer) => buyer.receiver && value(byId, buyer.receiver) !== value(byId, buyer.wallet),
  );
  const table = (list: PoolSummary['buyers'], head: boolean) => (
    <table className="block w-full text-left text-body md:table">
      {head && <Head signers={signers} />}
      <tbody className="block divide-y divide-app-hairline md:table-row-group">
        {list.map((buyer) => (
          <Row key={buyer.receiver ?? buyer.wallet} buyer={buyer} byId={byId} signers={signers} />
        ))}
      </tbody>
    </table>
  );
  const folded = buyers.slice(BUYERS_SHOWN);
  return (
    <div>
      {table(buyers.slice(0, BUYERS_SHOWN), true)}
      {folded.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-body text-app-muted">
            {folded.length} more {plural(folded.length, 'buyer')}
          </summary>
          {table(folded, false)}
        </details>
      )}
    </div>
  );
}
