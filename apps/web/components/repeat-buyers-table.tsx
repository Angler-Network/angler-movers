import type { RepeatBuyer } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { RelativeTime } from '@/components/relative-time';
import { stacked } from '@/components/stacked-table';
import {
  amountQualifier,
  EARLIER_NOTE,
  formatAddress,
  formatPeriod,
  formatUsd,
  soldText,
  windowText,
} from '@/src/core';

/** What the wallet sold over its events; absent when an event does not say, so a sum never hides a gap. */
function soldOf(buyer: RepeatBuyer): number | undefined {
  const sold = buyer.events.map((event) => event.soldUsd);
  return sold.every((usd) => usd !== undefined)
    ? sold.reduce<number>((sum, usd) => sum + (usd ?? 0), 0)
    : undefined;
}

/** What the list says a wallet may be, from the events it rests on. */
function tags(buyer: RepeatBuyer): string[] {
  return [
    buyer.events.some((event) => event.signerOnly) && 'Signer, receiver not read',
    buyer.events.some((event) => !event.covered) && 'Partial data',
    buyer.events.some((event) => event.largeTradesOnly) && 'Large trades only',
    buyer.events.some((event) => event.demo) && 'Demo data',
  ].filter((tag) => tag !== false);
}

function Events({ buyer }: { buyer: RepeatBuyer }) {
  return (
    <ul className="divide-y divide-app-hairline">
      {buyer.events.map((event) => (
        <li key={event.noteId} className="py-2.5 text-body [overflow-wrap:anywhere]">
          <div className="flex flex-wrap items-baseline gap-x-2">
            <span className="font-semibold">{event.symbol}</span>
            <ExternalAnchor href={event.newsUrl} className="underline">
              {event.newsTitle}
            </ExternalAnchor>
          </div>
          <p className="mt-0.5 text-app-muted">
            <RelativeTime iso={event.publishedAt} />. Bought{' '}
            <Link href={`/who-knew/${event.noteId}`} className="font-semibold underline">
              {formatUsd(event.usd)}
            </Link>
            {amountQualifier(event)}. Largest transaction {formatUsd(event.txUsd)},{' '}
            <ExternalAnchor href={event.txUrl} className="underline">
              {formatAddress(event.tx)}
            </ExternalAnchor>
            . <span className="first-letter:uppercase">{soldText(event)}</span>.
          </p>
          <p className="text-app-muted">
            Window {formatPeriod(event.window)}: {windowText(event.covered)}.{' '}
            {event.earlier && <span className="first-letter:uppercase">{EARLIER_NOTE}. </span>}
          </p>
        </li>
      ))}
    </ul>
  );
}

const HEAD = ['Wallet', 'News items', 'Tokens', 'Bought', 'Sold', 'Net', 'Last seen', 'Tags'];

/** One wallet to a row; its events open on a tap under the row. */
export function RepeatBuyersTable({ buyers }: { buyers: readonly RepeatBuyer[] }) {
  return (
    <table className={stacked.table}>
      <thead className={stacked.head}>
        <tr>
          {HEAD.map((title) => (
            <th key={title} className="py-1 pr-3 font-medium">
              {title}
            </th>
          ))}
        </tr>
      </thead>
      {buyers.map((buyer) => {
        const sold = soldOf(buyer);
        const [last] = buyer.events;
        const cells = [
          ['News items', buyer.newsCount],
          ['Tokens', buyer.tokenCount],
          ['Bought', formatUsd(buyer.totalUsd)],
          ['Sold', sold === undefined ? 'not stored' : formatUsd(sold)],
          [
            'Net',
            sold === undefined
              ? '-'
              : `${buyer.totalUsd >= sold ? '+' : '-'}${formatUsd(Math.abs(buyer.totalUsd - sold))}`,
          ],
        ] as const;
        return (
          <tbody key={buyer.wallet} className={`${stacked.body} border-t border-app-hairline`}>
            <tr className={stacked.row}>
              <td data-label="Wallet" className={stacked.cell}>
                <span className="inline-flex items-center">
                  <ExternalAnchor
                    href={buyer.walletUrl}
                    title={buyer.wallet}
                    className="font-mono underline"
                  >
                    {formatAddress(buyer.wallet)}
                  </ExternalAnchor>
                  <CopyButton
                    value={buyer.wallet}
                    label={`Copy address ${formatAddress(buyer.wallet)}`}
                  />
                </span>
              </td>
              {cells.map(([label, shown]) => (
                <td key={label} data-label={label} className={`${stacked.cell} tabular-nums`}>
                  {shown}
                </td>
              ))}
              <td data-label="Last seen" className={stacked.cell}>
                {last && <RelativeTime iso={last.publishedAt} />}
              </td>
              <td data-label="Tags" className={stacked.cell}>
                <span className="inline-flex flex-wrap gap-1">
                  {tags(buyer).map((tag) => (
                    <Badge key={tag} tone="warn">
                      {tag}
                    </Badge>
                  ))}
                </span>
              </td>
            </tr>
            <tr className="block sm:table-row">
              <td colSpan={HEAD.length} className="block pb-2 sm:table-cell">
                <details>
                  <summary className="min-h-11 cursor-pointer py-2 text-body font-medium">
                    Events ({buyer.events.length})
                  </summary>
                  <Events buyer={buyer} />
                </details>
              </td>
            </tr>
          </tbody>
        );
      })}
    </table>
  );
}
