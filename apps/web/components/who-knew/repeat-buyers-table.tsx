import type { RepeatBuyer, WalletLine, WalletTrack } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { Badge, pillClass } from '@/components/ui/badge/badge.tsx';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { OpenDetailsLink } from '@/components/ui/open-details-link.tsx';
import { RelativeTime } from '@/components/ui/relative-time.tsx';
import { marketTable as M } from '@/components/ui/table/market-table.ts';
import {
  CoingeckoLine,
  Events,
  WalletProfile,
} from '@/components/who-knew/repeat-buyer-detail.tsx';
import {
  formatAddress,
  formatUsd,
  isBotLike,
  LOWER_BOUND_TOTAL,
  sharedText,
  signedUsd,
  totalText,
} from '@/src/core.ts';
import {
  boughtShort,
  type PnlRules,
  sharedHref,
  walletCounts,
} from '@/src/follow/wallet-profile.ts';

/** What the list says a wallet may be, from the events it rests on and the line CoinGecko gave it. A label is short enough to stay on one line. */
type Tag = { label: string; title: string };

const BOT_TITLE =
  "CoinGecko's profit and loss line for the whole wallet reads like a router or a bot: mostly stablecoin, or far above what the wallet bought before these news items. A hint, not a finding.";

/**
 * What the wallet sold over its events; absent when an event does not say, so a sum never hides a
 * gap, and when two windows overlap, so a sell is never counted twice.
 */
function soldOf(buyer: RepeatBuyer): number | undefined {
  if (buyer.folded > 0) return undefined;
  const sold = buyer.events.map((event) => event.soldUsd);
  return sold.every((usd) => usd !== undefined)
    ? sold.reduce<number>((sum, usd) => sum + (usd ?? 0), 0)
    : undefined;
}

const MAKER_TITLE =
  'This wallet buys and sells a lot in the same windows, or is a top buyer before many tokens, against all wallets read. A hint, not a finding: it may be a market maker, a router or a bot.';

function tags(buyer: RepeatBuyer, bot: boolean, maker: boolean): Tag[] {
  const some = (test: (event: RepeatBuyer['events'][number]) => boolean) => buyer.events.some(test);
  return [
    maker && { label: 'Likely market maker or bot', title: MAKER_TITLE },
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

const HEAD = [
  'Wallet',
  'News',
  'Tokens',
  'Bought',
  'Net',
  'Before the news',
  'Wallet profile',
  'Last seen',
] as const;

/** The headers over a right-aligned column, so the digits line up: the figures and the age. */
const RIGHT: ReadonlySet<string> = new Set(['News', 'Tokens', 'Bought', 'Net', 'Last seen']);
const TRACK_CELL = `hidden whitespace-nowrap sm:table-cell ${M.td}`;
const NUMBER_CELL = `hidden whitespace-nowrap sm:table-cell ${M.td}`;
/**
 * The market table classes from the `sm` width, written out: on a phone a row is a block with its own
 * padding. Tailwind reads class names from the source, so they cannot be built at run time.
 */
const SM_CELL_LEFT = 'sm:px-3 sm:py-1.5 sm:text-left';
const SM_CELL = 'sm:px-3 sm:py-1.5 sm:text-right';

/**
 * One wallet to a row, in the market table of Angler Trade. On a phone a row is two lines: the address, the tags and the last time it was
 * seen, then the counts and the net, which is the control that opens the rest (what it sold, CoinGecko's line for the
 * wallet and the events). From the `sm` width the row is a table row with a column for each figure.
 */
export function RepeatBuyersTable({
  buyers,
  lines,
  rules,
  tracks,
}: {
  buyers: readonly RepeatBuyer[];
  lines: ReadonlyMap<string, WalletLine>;
  rules: PnlRules;
  tracks: ReadonlyMap<string, WalletTrack>;
}) {
  return (
    <table className={`block w-full text-left text-body sm:table sm:text-[12px] sm:tabular-nums`}>
      <thead
        className={`sr-only sm:not-sr-only sm:table-header-group sm:sticky sm:top-0 sm:z-10 sm:bg-app-card`}
      >
        <tr>
          {HEAD.map((title) => (
            <th
              key={title}
              scope="col"
              className={`whitespace-nowrap ${RIGHT.has(title) ? M.th : M.thLeft}`}
            >
              {title}
            </th>
          ))}
        </tr>
      </thead>
      {buyers.map((buyer) => {
        const sold = soldOf(buyer);
        const line = lines.get(buyer.wallet);
        const track = tracks.get(buyer.wallet);
        const bot = isBotLike(line, buyer.totalUsd, rules);
        const net = sold === undefined ? undefined : signedUsd(buyer.totalUsd - sold);
        const soldText =
          buyer.folded > 0
            ? 'not summed, because the windows of some events overlap'
            : sold === undefined
              ? 'not stored'
              : sold === 0
                ? 'none'
                : formatUsd(sold);
        const [last] = buyer.events;
        return (
          <tbody
            key={buyer.wallet}
            className="accent-row block border-t border-app-hairline px-3 sm:table-row-group sm:px-0"
          >
            <tr className="flex flex-wrap items-center gap-x-2 sm:table-row sm:h-12">
              <td
                className={`flex min-w-0 flex-1 flex-wrap items-center gap-y-1 sm:table-cell ${SM_CELL_LEFT}`}
              >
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
                {buyer.shared.length > 0 && (
                  <OpenDetailsLink
                    href={sharedHref(buyer.wallet)}
                    title="Show the shared transactions of this wallet. One transaction is the largest purchase before several news items: their windows overlap. It is one purchase, counted once."
                    className={`${pillClass('warn')} mr-1 py-0.5 underline`}
                  >
                    {sharedText(buyer.shared)}
                  </OpenDetailsLink>
                )}
                {tags(buyer, bot, track?.likelyMarketMaker === true).map(({ label, title }) => (
                  <Badge key={label} tone="warn" title={title} className="mr-1">
                    {label}
                  </Badge>
                ))}
              </td>
              <td className={NUMBER_CELL}>{buyer.newsCount}</td>
              <td className={NUMBER_CELL}>{buyer.tokenCount}</td>
              <td className={NUMBER_CELL}>
                {buyer.folded > 0 ? (
                  <span title={LOWER_BOUND_TOTAL}>
                    <span aria-hidden>{boughtShort(buyer)}</span>
                    <span className="sr-only">
                      {totalText(buyer)}. {LOWER_BOUND_TOTAL}.
                    </span>
                  </span>
                ) : (
                  formatUsd(buyer.totalUsd)
                )}
              </td>
              <td className={NUMBER_CELL}>
                {net ?? (
                  <span className={M.missing}>
                    —
                    <span className="sr-only">
                      {buyer.folded > 0 ? 'sales not summed: windows overlap' : 'sales not stored'}
                    </span>
                  </span>
                )}
              </td>
              <td className={`${TRACK_CELL} text-left`}>
                {track ? (
                  <span title="In how many notes the wallet was a top net buyer before the publication, and in how many the pool price rose in the hour after. A count of what the data holds, not a sign of what the wallet knew.">
                    {track.n}× · price followed{' '}
                    <span className="font-medium">
                      {track.k} of {track.n}
                    </span>
                    {track.rate !== null && ` · ${Math.round(track.rate * 100)}%`}
                  </span>
                ) : (
                  <span className={M.missing}>no price after yet</span>
                )}
              </td>
              <td className={`hidden sm:table-cell ${SM_CELL_LEFT}`}>
                <WalletProfile line={line} bought={buyer.totalUsd} rules={rules} />
              </td>
              <td className={`whitespace-nowrap text-label sm:table-cell ${SM_CELL} ${M.muted}`}>
                {last && <RelativeTime iso={last.publishedAt} />}
              </td>
            </tr>
            <tr className="block sm:table-row">
              <td colSpan={HEAD.length} className="block pb-1 sm:table-cell sm:px-3 sm:pb-2">
                <details>
                  <summary className="flex min-h-11 cursor-pointer items-center py-0.5 text-body tabular-nums sm:py-2">
                    <span className="sm:hidden">{walletCounts(buyer, net)}</span>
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
