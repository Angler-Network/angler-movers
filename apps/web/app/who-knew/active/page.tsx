import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { BackLink } from '@/components/back-link';
import { Card } from '@/components/card';
import { DemoBadge } from '@/components/demo-badge';
import { OlderNotes } from '@/components/older-notes';
import { SentenceList } from '@/components/sentence-list';
import { TokenAvatar } from '@/components/token-avatar';
import {
  countOlder,
  EARLIER_NOTE,
  EARLY_DEMO_EMPTY,
  EARLY_EMPTY,
  EARLY_INTRO,
  EARLY_LIMITS,
  evidenceById,
  loadConfig,
  toPlainText,
} from '@/src/core';
import { formatMoment } from '@/src/format';
import { earlyActiveReport, listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Early buyers are active' };

export default async function EarlyBuyersActive() {
  const config = loadConfig();
  const [{ notes, watched }, older, whoKnew] = await Promise.all([
    earlyActiveReport(config),
    countOlder(config),
    listWhoKnew(config),
  ]);
  const shownIds = new Set(whoKnew.map((note) => note.id));

  return (
    <>
      <BackLink href="/who-knew">All Who knew notes</BackLink>
      <h1 className="text-xl font-semibold">Early buyers are active</h1>
      <p className="mt-1 text-body text-app-muted">{EARLY_INTRO}</p>
      <p className="mb-4 mt-2 text-body text-app-muted">{EARLY_LIMITS}</p>
      <p className="mb-4 text-body">
        Watched wallets: {watched}{' '}
        <Link href="/who-knew/buyers" className="underline">
          Repeat early buyers
        </Link>
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {notes.length === 0 ? (
          <Card>
            <p className="text-lead">
              {config.demoMode && watched === 0 ? EARLY_DEMO_EMPTY : EARLY_EMPTY}
            </p>
          </Card>
        ) : (
          notes.map((note) => {
            const byId = evidenceById(note.evidence);
            return (
              <Card key={note.id}>
                <div id={note.id} className="mb-3 flex items-center gap-3">
                  <TokenAvatar symbol={note.token.symbol} />
                  <div className="min-w-0 flex-1">
                    <p className="text-lead font-semibold">
                      {toPlainText(note.draft.headline, byId)}
                    </p>
                    <p className="flex flex-wrap items-center gap-2 text-caption text-app-muted">
                      <time dateTime={note.createdAt}>Written {formatMoment(note.createdAt)}</time>
                      {note.demo && <DemoBadge />}
                    </p>
                  </div>
                </div>
                <SentenceList sentences={note.draft.sentences} byId={byId} />
                {note.earlier.length > 0 && (
                  <p className="mt-2 text-small text-app-muted">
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

      <OlderNotes count={older.early} />
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
