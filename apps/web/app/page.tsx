import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { ChangeBadge } from '@/components/change-badge';
import { DemoBadge } from '@/components/demo-badge';
import { FollowWallet } from '@/components/follow-wallet';
import { TokenAvatar } from '@/components/token-avatar';
import { ATTRIBUTION_TEXT, demoWallets, evidenceById, loadConfig, toPlainText } from '@/src/core';
import { formatMoment } from '@/src/format';
import { listNotes } from '@/src/notes';

export const dynamic = 'force-dynamic';

export default async function NoteList() {
  const config = loadConfig();
  const notes = await listNotes(config);
  const [example] = config.demoMode ? await demoWallets(config) : [];

  return (
    <>
      <FollowWallet
        example={example}
        attribution={{ text: ATTRIBUTION_TEXT, url: config.attribution.coingeckoUrl }}
      />
      <h1 className="mb-4 mt-8 text-xl font-semibold">Latest moves</h1>
      {notes.length === 0 ? (
        <p className="text-app-muted">No notes yet.</p>
      ) : (
        <ul className="overflow-hidden rounded-2xl border border-app-hairline bg-app-card shadow-sm">
          {notes.map((note) => (
            <li key={note.id} className="border-b border-app-hairline last:border-b-0">
              <Link
                href={`/notes/${note.id}`}
                className="flex items-center gap-3 px-4 py-(--news-padding) hover:bg-app-chip"
              >
                <TokenAvatar symbol={note.move.token.symbol} />
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] font-semibold">{note.move.token.symbol}</span>
                    <span className="truncate text-[12px] text-app-muted">
                      {note.move.token.name}
                    </span>
                    {note.demo && <DemoBadge />}
                    <time
                      dateTime={note.createdAt}
                      className="ml-auto shrink-0 text-[12px] tabular-nums text-app-muted"
                    >
                      {formatMoment(note.createdAt)}
                    </time>
                  </div>
                  <p className="mt-0.5 text-[15px] font-semibold leading-snug">
                    {toPlainText(note.draft.headline, evidenceById(note.evidence))}
                  </p>
                  <div className="mt-1">
                    <ChangeBadge move={note.move} />
                  </div>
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
