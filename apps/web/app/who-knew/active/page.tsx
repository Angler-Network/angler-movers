import { ArrowLeft } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { Card } from '@/components/card';
import { DemoBadge } from '@/components/demo-badge';
import { SentenceList } from '@/components/sentence-list';
import { TokenAvatar } from '@/components/token-avatar';
import {
  EARLY_DEMO_EMPTY,
  EARLY_EMPTY,
  EARLY_INTRO,
  EARLY_LIMITS,
  evidenceById,
  loadConfig,
  toPlainText,
} from '@/src/core';
import { formatMoment } from '@/src/format';
import { earlyActiveReport } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Early buyers are active' };

export default async function EarlyBuyersActive() {
  const config = loadConfig();
  const { notes, watched } = await earlyActiveReport(config);

  return (
    <>
      <Link
        href="/who-knew"
        className="mb-4 inline-flex items-center gap-1 text-[13px] text-app-muted hover:text-app-ink"
      >
        <ArrowLeft className="size-4" aria-hidden />
        All Who knew notes
      </Link>
      <h1 className="text-xl font-semibold">Early buyers are active</h1>
      <p className="mt-1 text-[14px] text-app-muted">{EARLY_INTRO}</p>
      <p className="mb-4 mt-2 text-[14px] text-app-muted">{EARLY_LIMITS}</p>
      <p className="mb-4 text-[14px]">
        Watched wallets: {watched}{' '}
        <Link href="/who-knew/buyers" className="underline">
          Repeat early buyers
        </Link>
      </p>

      <div className="grid grid-cols-[minmax(0,1fr)] gap-4">
        {notes.length === 0 ? (
          <Card>
            <p className="text-[15px]">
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
                    <p className="text-[15px] font-semibold">
                      {toPlainText(note.draft.headline, byId)}
                    </p>
                    <p className="flex flex-wrap items-center gap-2 text-[12px] text-app-muted">
                      <time dateTime={note.createdAt}>Written {formatMoment(note.createdAt)}</time>
                      {note.demo && <DemoBadge />}
                    </p>
                  </div>
                </div>
                <SentenceList sentences={note.draft.sentences} byId={byId} />
                {note.earlier.length > 0 && (
                  <p className="mt-2 text-[13px] text-app-muted">
                    Earlier events:{' '}
                    {note.earlier.map((earlier, index) => (
                      <span key={earlier.noteId}>
                        {index > 0 && ', '}
                        <Link href={`/who-knew/${earlier.noteId}`} className="underline">
                          {earlier.symbol}, news {earlier.newsId}
                        </Link>
                      </span>
                    ))}
                  </p>
                )}
              </Card>
            );
          })
        )}
      </div>

      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
