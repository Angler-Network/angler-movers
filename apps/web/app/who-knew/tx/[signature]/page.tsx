import Link from 'next/link';
import { notFound } from 'next/navigation';
import { BackLink } from '@/components/layout/back-link.tsx';
import { MarketFrame } from '@/components/note/figures/market-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { NewsHeadline } from '@/components/note/sources/news-title.tsx';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import {
  eventTitles,
  formatAddress,
  formatPeriod,
  formatTime,
  formatUsd,
  loadConfig,
  newsTitles,
  SHARED_TX_LIMITS,
  sharedText,
} from '@/src/core.ts';
import { checkedTransaction, eventsOfTransaction } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'One transaction, several headlines' };

/**
 * One Solana transaction that is the largest purchase of a listed wallet before more than one news
 * item: the headlines it is the evidence under, and what Solana says about it. The amount is shown
 * once, as it is one purchase.
 */
export default async function SharedTransactionPage({
  params,
}: {
  params: Promise<{ signature: string }>;
}) {
  const { signature } = await params;
  const config = loadConfig();
  const events = await eventsOfTransaction(config, signature);
  const headlines = [...new Map(events.map((event) => [event.newsId, event])).values()];
  const [first] = events;
  if (!first || headlines.length < 2) notFound();
  const wallets = [...new Map(events.map((event) => [event.wallet, event])).values()];
  const check = await checkedTransaction(config, signature);
  const title = sharedText([
    {
      tx: signature,
      txUrl: first.txUrl,
      txUsd: first.txUsd,
      noteIds: headlines.map((e) => e.noteId),
    },
  ]);

  return (
    <div data-wide>
      <BackLink href="/who-knew/buyers">Repeat early buyers</BackLink>
      <h1 className="text-section font-semibold">{title}</h1>
      <p className="mb-4 mt-1 text-body text-app-muted">{SHARED_TX_LIMITS}</p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        <MarketFrame title="The transaction">
          <div className="space-y-2 px-3 py-3 text-body [overflow-wrap:anywhere]">
            <p>
              <mark className="rounded-control bg-app-warn/15 px-1 font-mono text-app-ink">
                {signature}
              </mark>{' '}
              <ExternalAnchor href={first.txUrl} className="underline">
                Open in the explorer
              </ExternalAnchor>
            </p>
            <p>
              Bought in it:{' '}
              <Link href={`/who-knew/${first.noteId}`} className="font-semibold underline">
                {formatUsd(first.txUsd)}
              </Link>
              , counted once. Wallet{' '}
              {wallets.map((event, index) => (
                <span key={event.wallet}>
                  {index > 0 && ', '}
                  <ExternalAnchor href={event.walletUrl} className="font-mono underline">
                    {formatAddress(event.wallet)}
                  </ExternalAnchor>
                </span>
              ))}
              .
            </p>
            {check ? (
              <p>
                <Badge tone={check.succeeded ? 'ok' : 'warn'} className="mr-2">
                  {check.succeeded ? 'Checked on Solana' : 'Failed on Solana'}
                </Badge>
                Block time {formatTime(check.blockTime)}
                {Date.parse(check.blockTime) < Date.parse(headlines[0]?.publishedAt ?? '') &&
                  ', before the first of the publications'}
                ; Solana RPC says the transaction {check.succeeded ? 'succeeded' : 'failed'}.
              </p>
            ) : (
              <p className="text-app-muted">
                Not checked on Solana: the RPC node did not answer. The match below is of the stored
                transaction links only.
              </p>
            )}
          </div>
        </MarketFrame>

        <MarketFrame
          title="Headlines"
          subtitle={`The same transaction is the largest purchase before each of these ${headlines.length} news items`}
        >
          <ul className="divide-y divide-app-hairline">
            {headlines.map((event) => (
              <li key={event.noteId} className="px-3 py-2.5 text-body [overflow-wrap:anywhere]">
                <div className="flex flex-wrap items-baseline gap-x-2">
                  <span className="font-semibold">{event.symbol}</span>
                  <ExternalAnchor href={event.newsUrl} className="underline">
                    <NewsHeadline titles={newsTitles(eventTitles(event))} />
                  </ExternalAnchor>
                </div>
                <p className="mt-0.5 text-app-muted">
                  Published {formatTime(event.publishedAt)}; window {formatPeriod(event.window)}.
                  Largest transaction{' '}
                  <mark className="rounded-control bg-app-warn/15 px-1 font-mono text-app-ink">
                    {formatAddress(event.tx)}
                  </mark>
                  .{' '}
                  <Link href={`/who-knew/${event.noteId}`} className="font-semibold underline">
                    Who knew note
                  </Link>
                </p>
              </li>
            ))}
          </ul>
        </MarketFrame>
      </div>

      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </div>
  );
}
