import { ArrowLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { Card } from '@/components/card';
import { DemoBadge } from '@/components/demo-badge';
import {
  formatValue,
  LARGE_TRADES_ONLY,
  loadConfig,
  newsItems,
  REPEAT_EMPTY,
  REPEAT_INTRO,
  REPEAT_LIMITS,
  REPEAT_TOTAL,
  windowsNote,
  windowText,
} from '@/src/core';
import { formatMoment } from '@/src/format';
import { listWhoKnew, repeatBuyersReport } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Repeat early buyers' };

const usd = (value: number) => formatValue({ kind: 'trades', value, unit: 'usd' });
const period = (value: string) => formatValue({ kind: 'trades', value, unit: 'period' });
const address = (value: string) => formatValue({ kind: 'trades', value, unit: 'address' });

function External({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      target="_blank"
      rel="noopener noreferrer"
      className="inline-flex items-center gap-1 font-semibold underline decoration-app-hairline-strong underline-offset-2 hover:decoration-app-focus"
    >
      {children}
      <ExternalLink className="size-3 text-app-faint" aria-hidden />
    </a>
  );
}

export default async function RepeatEarlyBuyers() {
  const config = loadConfig();
  const [report, notes] = await Promise.all([repeatBuyersReport(config), listWhoKnew(config)]);
  const { buyers, windows } = report;
  const covered = windows.filter((read) => read.covered).length;

  return (
    <>
      <Link
        href="/who-knew"
        className="mb-4 inline-flex items-center gap-1 text-[13px] text-app-muted hover:text-app-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All Who knew notes
      </Link>
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold">Repeat early buyers</h1>
        {report.demo && <DemoBadge />}
      </div>
      <p className="mt-1 text-[14px] text-app-muted">{REPEAT_INTRO}</p>
      <p className="mb-4 mt-2 text-[14px] text-app-muted">{REPEAT_LIMITS}</p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {buyers.length === 0 ? (
          <Card>
            <p className="text-[15px]">{REPEAT_EMPTY}</p>
          </Card>
        ) : (
          <>
            <p className="text-[13px] text-app-muted">{REPEAT_TOTAL}</p>
            {buyers.map((buyer) => (
              <Card key={buyer.wallet}>
                <div className="flex flex-wrap items-baseline gap-x-3 text-[14px]">
                  <External href={buyer.walletUrl}>{address(buyer.wallet)}</External>
                  <span className="text-app-muted">
                    {usd(buyer.totalUsd)} in total, before {newsItems(buyer.newsCount)}
                  </span>
                </div>
                <ul className="mt-3 divide-y divide-app-hairline">
                  {buyer.events.map((event) => (
                    <li key={event.noteId} className="py-2.5 text-[14px] [overflow-wrap:anywhere]">
                      <div className="flex flex-wrap items-baseline gap-x-2">
                        <span className="font-semibold">{event.symbol}</span>
                        <External href={event.newsUrl}>{event.newsTitle}</External>
                      </div>
                      <p className="mt-0.5 text-app-muted">
                        Published {formatMoment(event.publishedAt)}. Bought{' '}
                        <Link
                          href={`/who-knew/${event.noteId}`}
                          className="font-semibold underline"
                        >
                          {usd(event.usd)}
                        </Link>
                        {event.largeTradesOnly && <> ({LARGE_TRADES_ONLY})</>}, from the pools'
                        figures{' '}
                        {event.usdSources.map((url, index) => (
                          <span key={url}>
                            {index > 0 && ', '}
                            <External href={url}>source {index + 1}</External>
                          </span>
                        ))}
                        . Largest transaction {usd(event.txUsd)},{' '}
                        <External href={event.txUrl}>{address(event.tx)}</External>.
                      </p>
                      <p className="text-app-muted">
                        Window {period(event.window)}: {windowText(event.covered)}.{' '}
                        <Link href={`/who-knew/${event.noteId}`} className="underline">
                          Who knew note
                        </Link>
                      </p>
                    </li>
                  ))}
                </ul>
              </Card>
            ))}
          </>
        )}

        <Card title="Notes read">
          <p className="mb-2 text-[14px] text-app-muted">
            {report.notesRead} {report.notesRead === 1 ? 'note' : 'notes'} read; {covered} of the{' '}
            {windows.length} listed hold the whole window of their publication.{' '}
            {windowsNote(report)}
          </p>
          <ul className="divide-y divide-app-hairline text-[13px]">
            {windows.map((read) => (
              <li key={read.noteId} className="py-2 [overflow-wrap:anywhere]">
                <Link href={`/who-knew/${read.noteId}`} className="font-semibold underline">
                  {read.symbol}
                </Link>{' '}
                <span className="text-app-muted">
                  published {formatMoment(read.publishedAt)}, window {period(read.window)}:{' '}
                  {windowText(read.covered)}
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>

      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} />
    </>
  );
}
