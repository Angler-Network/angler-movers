import type { RepeatBuyer, WalletLine } from '@angler-movers/core';
import Link from 'next/link';
import { Badge } from '@/components/badge';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { EnglishSummary, LanguageTag } from '@/components/news-language';
import { RelativeTime } from '@/components/relative-time';
import { stacked } from '@/components/stacked-table';
import {
  amountQualifier,
  EARLIER_NOTE,
  formatAddress,
  formatPeriod,
  formatUsd,
  hasNoPnlRecord,
  pnlText,
  soldText,
  windowText,
} from '@/src/core';

type PnlRules = Parameters<typeof pnlText>[2];

/** What the wallet sold over its events; absent when an event does not say, so a sum never hides a gap. */
function soldOf(buyer: RepeatBuyer): number | undefined {
  const sold = buyer.events.map((event) => event.soldUsd);
  return sold.every((usd) => usd !== undefined)
    ? sold.reduce<number>((sum, usd) => sum + (usd ?? 0), 0)
    : undefined;
}

type Tag = { label: string; title: string };

/** What the list says a wallet may be, from the events it rests on. A label is short enough to stay on one line. */
function tags(buyer: RepeatBuyer): Tag[] {
  const some = (test: (event: RepeatBuyer['events'][number]) => boolean) => buyer.events.some(test);
  return [
    some((event) => event.signerOnly) && {
      label: 'Signer only',
      title: 'The wallet signed the transaction; who received the token was not read',
    },
    some((event) => !event.covered) && {
      label: 'Partial data',
      title: 'The trade data does not hold the whole window of an event',
    },
    some((event) => event.largeTradesOnly) && {
      label: 'Large trades',
      title: 'An event is described by its large trades only: the amounts are a lower bound',
    },
    some((event) => event.demo) && { label: 'Demo data', title: 'Recorded data, not live data' },
  ].filter((tag) => tag !== false);
}

/** What CoinGecko says about the wallet, each figure a link to its source. Nothing when the line was not read. */
function CoingeckoLine({
  line,
  bought,
  rules,
}: {
  line: WalletLine;
  bought: number;
  rules: PnlRules;
}) {
  const { source, topTraderOf } = line;
  const pnl = pnlText(line, bought, rules);
  const signed = (usd: number) => `${usd < 0 ? '-' : '+'}${formatUsd(Math.abs(usd))}`;
  const figure = (usd: number) => (
    <ExternalAnchor href={source.url} className="font-semibold underline">
      {signed(usd)}
    </ExternalAnchor>
  );
  return (
    <div className="space-y-1 text-body text-app-muted [overflow-wrap:anywhere]">
      {hasNoPnlRecord(line) && <p>CoinGecko has no profit and loss record for this wallet.</p>}
      {pnl && (
        <p>
          CoinGecko, for the whole wallet on Solana and not for these trades: realized PnL{' '}
          {figure(pnl.realizedUsd)} and unrealized PnL {figure(pnl.unrealizedUsd)} over {pnl.tokens}{' '}
          {pnl.tokens === 1 ? 'token' : 'tokens'}.
          {pnl.stableShare !== undefined && (
            <>
              {' '}
              {Math.round(pnl.stableShare * 100)}% of the realized figure is stablecoin, the flow of
              a router or a market maker more than a trader's profit.
            </>
          )}
          {pnl.outsized && (
            <>
              {' '}
              The figure is far above what the wallet bought in these events: read it as a hint that
              the wallet may be a router or a bot, not as a result.
            </>
          )}
        </p>
      )}
      {topTraderOf.length > 0 && (
        <p>
          {topTraderOf.map((trader) => (
            <span key={trader.mint}>
              Top trader of{' '}
              <ExternalAnchor href={trader.source.url} className="font-semibold underline">
                {trader.symbol}
              </ExternalAnchor>
              , number {trader.rank} in the list.{' '}
            </span>
          ))}
        </p>
      )}
    </div>
  );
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
            <LanguageTag language={event.newsLanguage} />
          </div>
          <EnglishSummary summary={event.newsSummary} />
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

const HEAD = ['Wallet', 'News', 'Tokens', 'Bought', 'Sold', 'Net', 'Last seen'];

/** One wallet to a row; its events open on a tap under the row. */
export function RepeatBuyersTable({
  buyers,
  lines,
  rules,
}: {
  buyers: readonly RepeatBuyer[];
  lines: ReadonlyMap<string, WalletLine>;
  rules: PnlRules;
}) {
  return (
    <table className={stacked.table}>
      <thead className={stacked.head}>
        <tr>
          {HEAD.map((title) => (
            <th key={title} className="whitespace-nowrap py-1 pr-3 font-medium">
              {title}
            </th>
          ))}
        </tr>
      </thead>
      {buyers.map((buyer) => {
        const sold = soldOf(buyer);
        const [last] = buyer.events;
        const cells = [
          ['News', buyer.newsCount],
          ['Tokens', buyer.tokenCount],
          ['Bought', formatUsd(buyer.totalUsd)],
          ['Sold', sold === undefined ? 'not stored' : sold === 0 ? 'none' : formatUsd(sold)],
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
                <span className="inline-flex items-center whitespace-nowrap">
                  <ExternalAnchor
                    href={buyer.walletUrl}
                    title={buyer.wallet}
                    className="whitespace-nowrap font-mono underline"
                  >
                    {formatAddress(buyer.wallet)}
                  </ExternalAnchor>
                  <CopyButton
                    value={buyer.wallet}
                    label={`Copy address ${formatAddress(buyer.wallet)}`}
                  />
                </span>
                {tags(buyer).length > 0 && (
                  <span className="mt-1 flex flex-wrap gap-1">
                    {tags(buyer).map(({ label, title }) => (
                      <Badge key={label} tone="warn" title={title} className="whitespace-nowrap">
                        {label}
                      </Badge>
                    ))}
                  </span>
                )}
              </td>
              {cells.map(([label, shown]) => (
                <td
                  key={label}
                  data-label={label}
                  className={`${stacked.cell} whitespace-nowrap tabular-nums`}
                >
                  {shown}
                </td>
              ))}
              <td data-label="Last seen" className={`${stacked.cell} whitespace-nowrap`}>
                {last && <RelativeTime iso={last.publishedAt} />}
              </td>
            </tr>
            <tr className="block sm:table-row">
              <td colSpan={HEAD.length} className="block pb-2 sm:table-cell">
                {lines.has(buyer.wallet) && (
                  <CoingeckoLine
                    line={lines.get(buyer.wallet) as WalletLine}
                    bought={buyer.totalUsd}
                    rules={rules}
                  />
                )}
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
