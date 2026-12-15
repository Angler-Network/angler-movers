import { Eye } from 'lucide-react';
import Link from 'next/link';
import { BackLink } from '@/components/layout/back-link.tsx';
import { DemoBadge } from '@/components/layout/demo-badge.tsx';
import { ShowMore } from '@/components/layout/show-more.tsx';
import { StateFrame } from '@/components/layout/state-frame.tsx';
import { CoingeckoAttribution } from '@/components/note/sources/attribution.tsx';
import { SentenceList } from '@/components/note/text/sentence-list.tsx';
import { Card } from '@/components/ui/card.tsx';
import { TokenAvatar } from '@/components/ui/token/token-avatar.tsx';
import {
  EARLIER_NOTE,
  EARLY_INTRO,
  EARLY_LIMITS,
  earlyEmpty,
  evidenceById,
  foldEarlier,
  formatTime,
  loadConfig,
  toPlainText,
} from '@/src/core.ts';
import { paged, pageOf } from '@/src/lib/format/paging.ts';
import { earlyActiveReport } from '@/src/who-knew/who-knew.ts';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Early buyers are active' };

export default async function EarlyBuyersActive({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const { notes: all, watched, shownIds } = await earlyActiveReport(config);
  const size = config.webWhoKnewPageSize;
  const { rows: notes, remaining } = paged(all, page, size);

  return (
    <>
      <BackLink href="/who-knew">All Who knew notes</BackLink>
      <h1 className="text-section font-semibold">Early buyers are active</h1>
      <p className="mt-1 text-body text-app-muted">{EARLY_INTRO}</p>
      <p className="mb-4 mt-2 text-body text-app-muted">{EARLY_LIMITS}</p>
      <p className="mb-4 text-body">
        Watched wallets: {watched}.{' '}
        <Link href="/who-knew/buyers" className="underline">
          See repeat early buyers
        </Link>
        .
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {notes.length === 0 ? (
          <StateFrame icon={Eye} title={earlyEmpty({ watched, demo: config.demoMode })} />
        ) : (
          notes.map((note) => {
            const byId = evidenceById(note.evidence);
            const { shown, folded } = foldEarlier(
              note.draft.sentences,
              config.webEarlyEarlierShown,
            );
            return (
              <Card key={note.id}>
                <div id={note.id} className="mb-3 flex items-center gap-3">
                  <TokenAvatar symbol={note.token.symbol} />
                  <div className="min-w-0 flex-1">
                    <p className="text-title font-semibold">
                      {toPlainText(note.draft.headline, byId)}
                    </p>
                    <p className="flex flex-wrap items-center gap-2 text-label text-app-muted">
                      <time dateTime={note.createdAt}>Written {formatTime(note.createdAt)}</time>
                      {note.demo && <DemoBadge />}
                    </p>
                  </div>
                </div>
                <SentenceList sentences={shown} byId={byId} />
                {folded > 0 && (
                  <p className="mt-2 text-body text-app-muted">
                    {folded} more earlier {folded === 1 ? 'buy' : 'buys'} of these wallets are not
                    listed here.{' '}
                    <Link href="/who-knew/buyers" className="underline">
                      See each wallet's events
                    </Link>
                    .
                  </p>
                )}
                {note.earlier.length > 0 && (
                  <p className="mt-2 text-body text-app-muted">
                    Earlier events:{' '}
                    {note.earlier.map((earlier, index) => (
                      <span key={earlier.noteId}>
                        {index > 0 && ', '}
                        {shownIds.has(earlier.noteId) ? (
                          <Link href={`/who-knew/${earlier.noteId}`} className="underline">
                            {earlier.symbol}, news {earlier.newsId}
                          </Link>
                        ) : (
                          <span>
                            {earlier.symbol}, news {earlier.newsId} ({EARLIER_NOTE})
                          </span>
                        )}
                      </span>
                    ))}
                  </p>
                )}
              </Card>
            );
          })
        )}
      </div>
      <ShowMore href={`/who-knew/active?page=${page + 1}`} remaining={remaining} size={size} />

      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
