import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { TokenAvatar } from '@/components/token-avatar';
import { loadConfig } from '@/src/core';
import { formatMoment } from '@/src/format';
import { listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Who knew?' };

export default async function WhoKnewList() {
  const config = loadConfig();
  const notes = await listWhoKnew(config);

  return (
    <>
      <h1 className="text-xl font-semibold">Who knew?</h1>
      <p className="mb-4 mt-1 text-[14px] text-app-muted">
        What traded in a token's top pools before a news item about it was published. Each note
        states the time window its trade data covers and what that data cannot show.{' '}
        <Link href="/who-knew/buyers" className="underline">
          Repeat early buyers
        </Link>{' '}
        <Link href="/who-knew/active" className="underline">
          Early buyers are active
        </Link>
      </p>
      {notes.length === 0 ? (
        <p className="text-app-muted">No notes yet. Run: movers whoknew watch</p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-app-hairline bg-app-card shadow-sm">
          {notes.map((note) => (
            <li key={note.id} className="border-b border-app-hairline last:border-b-0">
              <Link
                href={`/who-knew/${note.id}`}
                className="flex items-center gap-3 px-4 py-(--news-padding) hover:bg-app-chip"
              >
                <TokenAvatar symbol={note.token.symbol} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold">{note.token.symbol}</span>
                    <CoverageBadge note={note} />
                    {note.demo && <DemoBadge />}
                    <time
                      dateTime={note.news.publishedAt}
                      className="ml-auto shrink-0 text-[12px] tabular-nums text-app-muted"
                    >
                      Published {formatMoment(note.news.publishedAt)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-[15px] font-semibold leading-snug">{note.news.title}</p>
                </div>
                <ChevronRight className="size-4 shrink-0 text-app-faint" aria-hidden />
              </Link>
            </li>
          ))}
        </ul>
      )}
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} />
    </>
  );
}
