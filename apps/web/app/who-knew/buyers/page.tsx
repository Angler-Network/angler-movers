import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { Card, FoldCard } from '@/components/card';
import { DemoBadge } from '@/components/demo-badge';
import { OlderNotes } from '@/components/older-notes';
import { RepeatBuyersTable } from '@/components/repeat-buyers-table';
import {
  countOlder,
  EARLIER_NOTE,
  formatPeriod,
  formatTime,
  loadConfig,
  olderNotRead,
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
import { listWhoKnew, repeatBuyersView } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Repeat early buyers' };

/** Said once, here: the profit and loss figures of a wallet are CoinGecko's, for the whole wallet. */
const COINGECKO_LINE_NOTE =
  "The profit and loss figures are CoinGecko's, for the whole wallet on Solana and not for these trades.";

export default async function RepeatEarlyBuyers() {
  const config = loadConfig();
  const [{ report, lines }, notes, older] = await Promise.all([
    repeatBuyersView(config),
    listWhoKnew(config),
    countOlder(config),
  ]);
  const { buyers, windows } = report;
  const covered = windows.filter((read) => read.covered).length;
  const { traders, bots } = splitBotLike(buyers, lines, (buyer) => buyer.totalUsd, config.whoKnew);

  return (
    <>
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
          <Card>
            <p className="text-title">{REPEAT_EMPTY}</p>
          </Card>
        ) : (
          <>
            {traders.length > 0 && (
              <Card>
                <RepeatBuyersTable buyers={traders} lines={lines} rules={config.whoKnew} />
              </Card>
            )}
            {bots.length > 0 && (
              <FoldCard title={`Likely routers and bots (${bots.length})`}>
                <RepeatBuyersTable buyers={bots} lines={lines} rules={config.whoKnew} />
              </FoldCard>
            )}
            <p className="text-body text-app-muted">{REPEAT_TOTAL}</p>
          </>
        )}

        <FoldCard title="How the list is made" hint="method and the notes read">
          <p className="mb-2 text-body text-app-muted">{REPEAT_INTRO}</p>
          <p className="mb-2 text-body text-app-muted">{REPEAT_LIMITS}</p>
          <p className="mb-2 text-body text-app-muted">
            {report.notesRead} {plural(report.notesRead, 'note')} read; {covered} of the{' '}
            {windows.length} listed hold the whole window of their publication.{' '}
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

      <OlderNotes count={olderNotRead(report, older.whoKnew)} />
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
