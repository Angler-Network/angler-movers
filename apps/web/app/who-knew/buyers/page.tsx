import { ArrowLeft, ExternalLink } from 'lucide-react';
import Link from 'next/link';
import { Card } from '@/components/card';
import {
  ATTRIBUTION_TEXT,
  formatValue,
  loadConfig,
  REPEAT_EMPTY,
  REPEAT_INTRO,
  REPEAT_LIMITS,
  windowText,
} from '@/src/core';
import { formatMoment } from '@/src/format';
import { repeatBuyersReport } from '@/src/who-knew';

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
  const { buyers, windows } = await repeatBuyersReport(config);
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
      <h1 className="text-xl font-semibold">Repeat early buyers</h1>
      <p className="mt-1 text-[14px] text-app-muted">{REPEAT_INTRO}</p>
      <p className="mb-4 mt-2 text-[14px] text-app-muted">{REPEAT_LIMITS}</p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {buyers.length === 0 ? (
          <Card>
            <p className="text-[15px]">{REPEAT_EMPTY}</p>
          </Card>
        ) : (
          buyers.map((buyer) => (
            <Card key={buyer.wallet}>
              <div className="flex flex-wrap items-baseline gap-x-3 text-[14px]">
                <External href={buyer.walletUrl}>{address(buyer.wallet)}</External>
                <span className="text-app-muted">
                  {usd(buyer.totalUsd)} before {buyer.events.length} publications
                </span>
              </div>
              <ul className="mt-3 divide-y divide-app-hairline">
                {buyer.events.map((event) => (
                  <li key={event.noteId} className="py-2.5 text-[14px] [overflow-wrap:anywhere]">
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold">{event.symbol}</span>
                      <Link href={`/who-knew/${event.noteId}`} className="underline">
                        {event.newsTitle}
                      </Link>
                    </div>
                    <p className="mt-0.5 text-app-muted">
                      Published {formatMoment(event.publishedAt)}. Bought {usd(event.usd)}, largest
                      purchase <External href={event.txUrl}>{address(event.tx)}</External>.
                    </p>
                    <p className="text-app-muted">
                      Window {period(event.window)}: {windowText(event.covered)}.
                    </p>
                  </li>
                ))}
              </ul>
            </Card>
          ))
        )}

        <Card title="Notes read">
          <p className="mb-2 text-[14px] text-app-muted">
            {windows.length} {windows.length === 1 ? 'note' : 'notes'} read; {covered} hold the
            whole window of their publication.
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

      <p className="mt-8 text-center text-[12px] text-app-muted">
        <a
          href={config.attribution.coingeckoUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="underline"
        >
          {ATTRIBUTION_TEXT}
        </a>
      </p>
    </>
  );
}
