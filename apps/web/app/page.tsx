import { CoingeckoAttribution } from '@/components/attribution';
import { ChangeBadge } from '@/components/change-badge';
import { DemoBadge } from '@/components/demo-badge';
import { FollowWallet } from '@/components/follow-wallet';
import { ListCard, NoteRow } from '@/components/list-card';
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
        <ListCard>
          {notes.map((note) => (
            <NoteRow
              key={note.id}
              href={`/notes/${note.id}`}
              avatar={<TokenAvatar symbol={note.move.token.symbol} />}
              top={
                <>
                  <span className="text-small font-semibold">{note.move.token.symbol}</span>
                  <span className="truncate text-caption text-app-muted">
                    {note.move.token.name}
                  </span>
                  {note.demo && <DemoBadge />}
                  <time
                    dateTime={note.createdAt}
                    className="ml-auto shrink-0 text-caption tabular-nums text-app-muted"
                  >
                    {formatMoment(note.createdAt)}
                  </time>
                </>
              }
            >
              <p className="mt-0.5 text-lead font-semibold leading-snug">
                {toPlainText(note.draft.headline, evidenceById(note.evidence))}
              </p>
              <div className="mt-1">
                <ChangeBadge move={note.move} />
              </div>
            </NoteRow>
          ))}
        </ListCard>
      )}
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} />
    </>
  );
}
