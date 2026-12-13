import type { RepeatBuyer, WalletLine } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { Badge } from '@/components/badge';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { RelativeTime } from '@/components/relative-time';
import { CoingeckoLine, Events, WalletProfile } from '@/components/repeat-buyer-detail';
import { formatAddress, formatUsd, isBotLike, signedUsd } from '@/src/core';
import type { PnlRules } from '@/src/wallet-profile';

/** What the list says a wallet may be, from the events it rests on and the line CoinGecko gave it. A label is short enough to stay on one line. */
type Tag = { label: string; title: string };

const BOT_TITLE =
  "CoinGecko's profit and loss line for the whole wallet reads like a router or a bot: mostly stablecoin, or far above what the wallet bought before these news items. A hint, not a finding.";

/** What the wallet sold over its events; absent when an event does not say, so a sum never hides a gap. */
function soldOf(buyer: RepeatBuyer): number | undefined {
  const sold = buyer.events.map((event) => event.soldUsd);
  return sold.every((usd) => usd !== undefined)
    ? sold.reduce<number>((sum, usd) => sum + (usd ?? 0), 0)
    : undefined;
}

function tags(buyer: RepeatBuyer, bot: boolean): Tag[] {
  const some = (test: (event: RepeatBuyer['events'][number]) => boolean) => buyer.events.some(test);
  return [
    bot && { label: 'Likely bot', title: BOT_TITLE },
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

const HEAD = ['Wallet', 'News', 'Tokens', 'Bought', 'Net', 'Wallet profile', 'Last seen'] as const;

const DESKTOP_CELL = 'hidden whitespace-nowrap tabular-nums sm:table-cell sm:py-2 sm:pr-2';
/** The columns that hold a number: right-aligned, header and cells, so the digits line up. */
const NUMERIC: ReadonlySet<string> = new Set(['News', 'Tokens', 'Bought', 'Net']);
const NUMBER_CELL = `${DESKTOP_CELL} text-right`;

/**
 * One wallet to a row. On a phone a row is two lines: the address, the tags and the last time it was
 * seen, then the counts and the net, which is the control that opens the rest (what it sold, CoinGecko's line for the
 * wallet and the events). From the `sm` width the row is a table row with a column for each figure.
 */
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
    <table className="block w-full text-left text-body sm:table">
      <thead className="sr-only text-label text-app-muted sm:not-sr-only sm:table-header-group">
        <tr>
          {HEAD.map((title) => (
            <th
              key={title}
              scope="col"
              className={`whitespace-nowrap py-2 pr-3 font-normal ${NUMERIC.has(title) ? 'text-right' : ''}`}
            >
              {title}
            </th>
          ))}
        </tr>
      </thead>
      {buyers.map((buyer) => {
        const sold = soldOf(buyer);
        const line = lines.get(buyer.wallet);
        const bot = isBotLike(line, buyer.totalUsd, rules);
        const net = sold === undefined ? undefined : signedUsd(buyer.totalUsd - sold);
        const soldText = sold === undefined ? 'not stored' : sold === 0 ? 'none' : formatUsd(sold);
        const [last] = buyer.events;
        return (
          <tbody
            key={buyer.wallet}
            className="block border-t border-app-hairline first:border-t-0 sm:table-row-group"
          >
            <tr className="flex flex-wrap items-center gap-x-2 sm:table-row">
              <td className="flex min-w-0 flex-1 flex-wrap items-center gap-y-1 sm:table-cell sm:py-2 sm:pr-3">
                <span className="inline-flex items-center whitespace-nowrap">
                  <span title={buyer.wallet} className="font-mono">
                    {formatAddress(buyer.wallet)}
                  </span>
                  <CopyButton
                    value={buyer.wallet}
                    label={`Copy address ${formatAddress(buyer.wallet)}`}
                  />
                  <ExternalAnchor
                    href={buyer.walletUrl}
                    aria-label={`Open ${formatAddress(buyer.wallet)} in the explorer, new tab`}
                    className="inline-flex size-11 items-center justify-center rounded-control text-app-muted hover:text-app-ink sm:size-7"
                  >
                    <ExternalLink className="size-4" aria-hidden />
                  </ExternalAnchor>
                </span>
                {tags(buyer, bot).map(({ label, title }) => (
                  <Badge key={label} tone="warn" title={title} className="mr-1">
                    {label}
                  </Badge>
                ))}
              </td>
              <td className={NUMBER_CELL}>{buyer.newsCount}</td>
              <td className={NUMBER_CELL}>{buyer.tokenCount}</td>
              <td className={NUMBER_CELL}>{formatUsd(buyer.totalUsd)}</td>
              <td className={NUMBER_CELL}>
                {net ?? (
                  <span className="text-app-faint">
                    —<span className="sr-only">sales not stored</span>
                  </span>
                )}
              </td>
              <td className="hidden sm:table-cell sm:py-2 sm:pr-2">
                <WalletProfile line={line} bought={buyer.totalUsd} rules={rules} />
              </td>
              <td className="whitespace-nowrap text-label text-app-muted sm:table-cell sm:py-2 sm:text-body">
                {last && <RelativeTime iso={last.publishedAt} short />}
              </td>
            </tr>
            <tr className="block sm:table-row">
              <td colSpan={HEAD.length} className="block pb-1 sm:table-cell sm:pb-2">
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center py-0.5 text-body tabular-nums sm:py-2">
                    <span className="sm:hidden">
                      {buyer.newsCount} news · {buyer.tokenCount} tokens · Bought{' '}
                      {formatUsd(buyer.totalUsd)}
                      {net && ` · Net ${net}`}
                    </span>
                    <span className="hidden font-medium sm:inline">
                      Events ({buyer.events.length})
                    </span>
                  </summary>
                  <p className="mb-2 text-body text-app-muted">Sold in these events: {soldText}.</p>
                  {line && (
                    <div className="mb-2">
                      <CoingeckoLine line={line} bought={buyer.totalUsd} rules={rules} />
                    </div>
                  )}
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
