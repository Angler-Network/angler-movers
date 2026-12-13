import { Wallet } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { FoldCard } from '@/components/card';
import { DemoBadge } from '@/components/demo-badge';
import { MarketFrame } from '@/components/market-frame';
import { RepeatBuyersTable } from '@/components/repeat-buyers-table';
import { ShowMore } from '@/components/show-more';
import { StateFrame } from '@/components/state-frame';
import {
  EARLIER_NOTE,
  formatCount,
  formatPeriod,
  formatTime,
  loadConfig,
  plural,
  REPEAT_EMPTY,
  REPEAT_INTRO,
  REPEAT_LIMITS,
  REPEAT_LIMITS_SHORT,
  REPEAT_TOTAL,
  splitBotLike,
  windowsNote,
  windowText,
} from '@/src/core';
import { paged, pageOf } from '@/src/paging';
import { repeatBuyersView } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Repeat early buyers' };

/** Said once, here: the profit and loss figures of a wallet are CoinGecko's, for the whole wallet. */
const COINGECKO_LINE_NOTE =
  "The profit and loss figures are CoinGecko's, for the whole wallet on Solana and not for these trades.";

export default async function RepeatEarlyBuyers({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const { report, lines } = await repeatBuyersView(config);
  const { buyers, windows } = report;
  const covered = windows.filter((read) => read.covered).length;
  const size = config.webWhoKnewPageSize;
  const { rows, remaining } = paged(buyers, page, size);
  const { traders, bots } = splitBotLike(rows, lines, (buyer) => buyer.totalUsd, config.whoKnew);

  return (
    <div data-wide>
      <BackLink href="/who-knew">All Who knew notes</BackLink>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-section font-semibold">Repeat early buyers</h1>
        {report.demo && <DemoBadge />}
      </div>
      <p className="mb-4 mt-1 text-body text-app-muted">
        {REPEAT_LIMITS_SHORT} {COINGECKO_LINE_NOTE}
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {buyers.length === 0 ? (
          <StateFrame icon={Wallet} title={REPEAT_EMPTY} />
        ) : (
          <>
            {traders.length > 0 && (
              <MarketFrame
                title="Wallets"
                subtitle={`${buyers.length} ${plural(buyers.length, 'wallet')} among the largest buyers before more than one news item, the most news items first`}
              >
                <RepeatBuyersTable buyers={traders} lines={lines} rules={config.whoKnew} />
              </MarketFrame>
            )}
            {bots.length > 0 && (
              <FoldCard title={`Likely routers and bots (${bots.length})`}>
                <RepeatBuyersTable buyers={bots} lines={lines} rules={config.whoKnew} />
              </FoldCard>
            )}
            <ShowMore
              href={`/who-knew/buyers?page=${page + 1}`}
              remaining={remaining}
              size={size}
              hidden="wallets not shown"
            />
            <p className="text-body text-app-muted">{REPEAT_TOTAL}</p>
          </>
        )}

        <FoldCard title="How the list is made" hint="method and the notes read">
          <p className="mb-2 text-body text-app-muted">{REPEAT_INTRO}</p>
          <p className="mb-2 text-body text-app-muted">{REPEAT_LIMITS}</p>
          <p className="mb-2 text-body text-app-muted">
            {formatCount(report.notesRead)} {plural(report.notesRead, 'note')} read; {covered} of
            the {windows.length} listed hold the whole window of their publication.{' '}
            {windowsNote(report)}
          </p>
          <ul className="divide-y divide-app-hairline text-body">
            {windows.map((read) => (
              <li key={read.noteId} className="py-2 [overflow-wrap:anywhere]">
                <Link href={`/who-knew/${read.noteId}`} className="font-semibold underline">
                  {read.symbol}
                </Link>{' '}
                <span className="text-app-muted">
                  published {formatTime(read.publishedAt)}, window {formatPeriod(read.window)}:{' '}
                  {windowText(read.covered)}
                  {read.earlier && `; ${EARLIER_NOTE}`}
                </span>
              </li>
            ))}
          </ul>
        </FoldCard>
      </div>

      <CoingeckoAttribution url={config.attribution.coingeckoUrl} always />
    </div>
  );
}
