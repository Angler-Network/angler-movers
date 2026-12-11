import type { Evidence, PoolSummary } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { FigureLink } from '@/components/figure-link';
import { type BuyerRow, buyerRows } from '@/src/buyer-rows';
import { formatAddress, formatUsd, plural } from '@/src/core';

type ById = ReadonlyMap<string, Evidence>;

/** Buyers listed before the rest fold into one line. */
const BUYERS_SHOWN = 5;

const CELL = 'py-0.5 md:py-2 md:pr-3 md:table-cell';
const SECOND = `${CELL} text-label text-app-muted before:text-app-faint before:content-[attr(data-label)] before:mr-1 md:text-body md:before:hidden`;

function Wallet({ id, byId }: { id: string; byId: ById }) {
  const item = byId.get(id);
  if (!item) return null;
  const address = String(item.value);
  return (
    <span className="inline-flex items-center">
      <span title={address} className="font-mono text-body">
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

/** One figure: a link to its source when it is one stored figure, the sum as plain text with its parts when it is several. */
function Amount({ ids, byId, sum }: { ids: (string | undefined)[]; byId: ById; sum: number }) {
  const [only, ...more] = ids;
  if (more.length === 0) return <FigureLink id={only} byId={byId} />;
  const parts = ids.map((id) => (id ? Number(byId.get(id)?.value) : 0));
  return (
    <span
      title={`${parts.map(formatUsd).join(' + ')} from ${ids.length} signers`}
      className="font-semibold"
    >
      {formatUsd(sum)}
    </span>
  );
}

function Row({ row, byId, signers }: { row: BuyerRow; byId: ById; signers: boolean }) {
  const { members, largest } = row;
  const single = members.length === 1;
  const net = row.soldUsd === undefined ? undefined : row.boughtUsd - row.soldUsd;
  return (
    <tr className="grid grid-cols-3 gap-x-2 py-2 md:table-row md:py-0">
      <td className={`${CELL} col-span-2 min-w-0`}>
        <Wallet id={row.receiver} byId={byId} />
        {row.signer && (
          <span className="block text-label text-app-muted md:hidden">
            signed by {formatAddress(String(byId.get(row.signer)?.value))}
          </span>
        )}
      </td>
      {signers && (
        <td className={`${CELL} hidden md:table-cell`}>
          {row.signer ? (
            <Wallet id={row.signer} byId={byId} />
          ) : (
            <span className="text-app-faint">same</span>
          )}
        </td>
      )}
      <td className={`${CELL} text-right md:text-left`}>
        <Amount ids={members.map((buyer) => buyer.usd)} byId={byId} sum={row.boughtUsd} />
      </td>
      <td className={SECOND} data-label="Sold">
        {single ? (
          <FigureLink id={largest.soldUsd} byId={byId} />
        ) : row.soldUsd === undefined ? (
          '-'
        ) : (
          formatUsd(row.soldUsd)
        )}
      </td>
      <td className={SECOND} data-label="Net">
        {net === undefined ? (
          '-'
        ) : (
          <span className={net >= 0 ? 'text-app-up' : 'text-app-down'} title="Bought minus sold">
            {net >= 0 ? '+' : '-'}
            {formatUsd(Math.abs(net))}
          </span>
        )}
      </td>
      <td className={SECOND} data-label="Tx">
        <FigureLink id={largest.tx} byId={byId} />
        {largest.txUsd && (
          <span className="hidden md:inline">
            {' '}
            (<FigureLink id={largest.txUsd} byId={byId} />)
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
        <th className="py-1 pr-3 text-left font-medium">Net</th>
        <th className="py-1 text-left font-medium">Largest transaction</th>
      </tr>
    </thead>
  );
}

/** The buyers before publication of one pool, one row for each receiver. The smaller ones fold. */
export function BuyersTable({ buyers, byId }: { buyers: PoolSummary['buyers']; byId: ById }) {
  const rows = buyerRows(buyers, byId);
  if (rows.length === 0) return null;
  const signers = rows.some((row) => row.signer !== undefined);
  const shown = rows.slice(0, BUYERS_SHOWN);
  const folded = rows.slice(BUYERS_SHOWN);
  const table = (list: BuyerRow[], head: boolean) => (
    <table className="block w-full text-left text-body md:table">
      {head && <Head signers={signers} />}
      <tbody className="block divide-y divide-app-hairline md:table-row-group">
        {list.map((row) => (
          <Row key={row.receiver} row={row} byId={byId} signers={signers} />
        ))}
      </tbody>
    </table>
  );
  return (
    <div>
      {table(shown, true)}
      {folded.length > 0 && (
        <details className="mt-2">
          <summary className="cursor-pointer text-body text-app-muted">
            {folded.length} smaller {plural(folded.length, 'buyer')}
          </summary>
          {table(folded, false)}
        </details>
      )}
    </div>
  );
}
