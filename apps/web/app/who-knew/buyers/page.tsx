import { Wallet } from 'lucide-react';
import Link from 'next/link';
import { BackLink } from '@/components/layout/back-link.tsx';
import { DemoBadge } from '@/components/layout/demo-badge.tsx';
import { ShowMore } from '@/components/layout/show-more.tsx';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { MarketFrame } from '@/components/note/figures/market-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { FoldCard } from '@/components/ui/card.tsx';
import { RepeatBuyersTable } from '@/components/who-knew/repeat-buyers-table.tsx';
import {
  byWalletTrack,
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
  TRACK_METHOD,
  windowsNote,
  windowText,
} from '@/src/core.ts';
import { paged, pageOf } from '@/src/lib/format/paging.ts';
import { repeatBuyersView } from '@/src/who-knew/who-knew.ts';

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
  const { report, lines, tracks } = await repeatBuyersView(config);
  const { windows } = report;
  // The wallets with a track record first, best rate first with the number of notes shown; the rest as the list gives them.
  const buyers = [...report.buyers].sort((a, b) => {
    const [x, y] = [tracks.get(a.wallet), tracks.get(b.wallet)];
    return x && y ? byWalletTrack(x, y) : x ? -1 : y ? 1 : 0;
  });
  const covered = windows.filter((read) => read.covered).length;
  const size = config.webWhoKnewPageSize;
  const { rows, remaining } = paged(buyers, page, size);
  const split = splitBotLike(rows, lines, (buyer) => buyer.totalUsd, config.whoKnew);
  const makers = split.traders.filter((buyer) => tracks.get(buyer.wallet)?.likelyMarketMaker);
  const traders = split.traders.filter((buyer) => !makers.includes(buyer));
  const bots = [...makers, ...split.bots];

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
                subtitle={`${buyers.length} ${plural(buyers.length, 'wallet')} among the largest buyers before more than one news item, best track record first`}
              >
                <RepeatBuyersTable
                  buyers={traders}
                  lines={lines}
                  rules={config.whoKnew}
                  tracks={tracks}
                />
              </MarketFrame>
            )}
            {bots.length > 0 && (
              <FoldCard title={`Likely market makers and bots (${bots.length})`}>
                <RepeatBuyersTable
                  buyers={bots}
                  lines={lines}
                  rules={config.whoKnew}
                  tracks={tracks}
                />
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
          <p className="mb-2 text-body text-app-muted">{TRACK_METHOD}</p>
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
