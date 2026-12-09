import { ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { Card } from '@/components/card';
import { DemoBadge } from '@/components/demo-badge';
import { ExternalAnchor } from '@/components/external-link';
import { OlderNotes } from '@/components/older-notes';
import {
  amountQualifier,
  countOlder,
  EARLIER_NOTE,
  formatAddress,
  formatPeriod,
  formatUsd,
  loadConfig,
  newsItems,
  olderNotRead,
  plural,
  REPEAT_EMPTY,
  REPEAT_INTRO,
  REPEAT_LIMITS,
  REPEAT_TOTAL,
  soldText,
  tokensText,
  windowsNote,
  windowText,
} from '@/src/core';
import { formatMoment } from '@/src/format';
import { listWhoKnew, repeatBuyersReport } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Repeat early buyers' };

function External({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <ExternalAnchor
      href={href}
      className="inline-flex items-center gap-1 font-semibold underline decoration-app-hairline-strong underline-offset-2 hover:decoration-app-focus"
    >
      {children}
      <ExternalLink className="size-3 text-app-faint" aria-hidden />
    </ExternalAnchor>
  );
}

export default async function RepeatEarlyBuyers() {
  const config = loadConfig();
  const [report, notes, older] = await Promise.all([
    repeatBuyersReport(config),
    listWhoKnew(config),
    countOlder(config),
  ]);
  const { buyers, windows } = report;
  const covered = windows.filter((read) => read.covered).length;

  return (
    <>
      <BackLink href="/who-knew">All Who knew notes</BackLink>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Repeat early buyers</h1>
        {report.demo && <DemoBadge />}
      </div>
      <p className="mt-1 text-body text-app-muted">{REPEAT_INTRO}</p>
      <p className="mb-4 mt-2 text-body text-app-muted">{REPEAT_LIMITS}</p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {buyers.length === 0 ? (
          <Card>
            <p className="text-lead">{REPEAT_EMPTY}</p>
          </Card>
        ) : (
          <>
            <p className="text-small text-app-muted">{REPEAT_TOTAL}</p>
            {buyers.map((buyer) => (
              <Card key={buyer.wallet}>
                <div className="flex flex-wrap items-baseline gap-x-3 text-body">
                  <External href={buyer.walletUrl}>{formatAddress(buyer.wallet)}</External>
                  <span className="text-app-muted">
                    {formatUsd(buyer.totalUsd)} in total, before {newsItems(buyer.newsCount)},{' '}
                    {tokensText(buyer.tokenCount)}
                  </span>
                </div>
                <ul className="mt-3 divide-y divide-app-hairline">
                  {buyer.events.map((event) => (
                    <li key={event.noteId} className="py-2.5 text-body [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold">{event.symbol}</span>
                        <External href={event.newsUrl}>{event.newsTitle}</External>
                      </div>
                      <p className="mt-0.5 text-app-muted">
                        Published {formatMoment(event.publishedAt)}. Bought{' '}
                        {event.earlier ? (
                          <span className="font-semibold">{formatUsd(event.usd)}</span>
                        ) : (
                          <Link
                            href={`/who-knew/${event.noteId}`}
                            className="font-semibold underline"
                          >
                            {formatUsd(event.usd)}
                          </Link>
                        )}
                        {amountQualifier(event)}, from the pools' figures{' '}
                        {event.usdSources.map((url, index) => (
                          <span key={url}>
                            {index > 0 && ', '}
                            <External href={url}>source {index + 1}</External>
                          </span>
                        ))}
                        . Largest transaction {formatUsd(event.txUsd)},{' '}
                        <External href={event.txUrl}>{formatAddress(event.tx)}</External>. In that
                        window, {soldText(event)}.
                      </p>
                      <p className="text-app-muted">
                        Window {formatPeriod(event.window)}: {windowText(event.covered)}.{' '}
                        {event.earlier ? (
                          <span className="first-letter:uppercase">{EARLIER_NOTE}.</span>
                        ) : (
                          <Link href={`/who-knew/${event.noteId}`} className="underline">
                            Who knew note
                          </Link>
                        )}
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </>
        )}

        <Card title="Notes read">
          <p className="mb-2 text-body text-app-muted">
            {report.notesRead} {plural(report.notesRead, 'note')} read; {covered} of the{' '}
            {windows.length} listed hold the whole window of their publication.{' '}
            {windowsNote(report)}
          </p>
          <ul className="divide-y divide-app-hairline text-small">
            {windows.map((read) => (
              <li key={read.noteId} className="py-2 [overflow-wrap:anywhere]">
                {read.earlier ? (
                  <span className="font-semibold">{read.symbol}</span>
                ) : (
                  <Link href={`/who-knew/${read.noteId}`} className="font-semibold underline">
                    {read.symbol}
                  </Link>
                )}{' '}
                <span className="text-app-muted">
                  published {formatMoment(read.publishedAt)}, window {formatPeriod(read.window)}:{' '}
                  {windowText(read.covered)}
                  {read.earlier && `; ${EARLIER_NOTE}`}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <OlderNotes count={olderNotRead(report, older.whoKnew)} />
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
