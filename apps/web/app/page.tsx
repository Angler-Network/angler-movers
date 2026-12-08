import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { Badge } from '@/components/badge';
import { ChangeBadge } from '@/components/change-badge';
import { DemoBadge } from '@/components/demo-badge';
import { FollowWallet } from '@/components/follow-wallet';
import { ListCard, NoteRow } from '@/components/list-card';
import { OlderNotes } from '@/components/older-notes';
import { ShowMore } from '@/components/show-more';
import { TokenAvatar } from '@/components/token-avatar';
import {
  ATTRIBUTION_TEXT,
  countOlder,
  demoWallets,
  evidenceById,
  loadConfig,
  toPlainText,
} from '@/src/core';
import { formatMoment, shortMint } from '@/src/format';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';

export const dynamic = 'force-dynamic';

export default async function NoteList({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const [all, older] = await Promise.all([listNotes(config), countOlder(config)]);
  const { rows: notes, remaining } = paged(all, page, config.webPageSize);
  const [example] = config.demoMode ? await demoWallets(config) : [];

  return (
    <>
      <section className="mb-6">
        <h1 className="text-xl font-semibold">Why a Solana token moved</h1>
        <p className="mt-1 text-body text-app-muted">
          Angler Movers reads the price, the liquidity and the news behind a sharp move and writes a
          short note. Every figure in it links to its source.
        </p>
        <p className="mt-2 text-body">
          <Link href="/who-knew" className="font-medium underline">
            Who knew?
          </Link>{' '}
          shows what traded in a token's pools before a news item about it came out.
        </p>
      </section>
      <FollowWallet
        example={example}
        attribution={{ text: ATTRIBUTION_TEXT, url: config.attribution.coingeckoUrl }}
      />
      <h2 className="mb-4 mt-8 text-xl font-semibold">Latest moves</h2>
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
                  <span
                    title={note.move.token.mint}
                    className="font-mono text-caption text-app-muted"
                  >
                    {shortMint(note.move.token.mint)}
                  </span>
                  <Badge>{note.move.window}</Badge>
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
                <ChangeBadge move={note.move} withWindow={false} />
              </div>
              <p className="mt-1 break-all font-mono text-caption text-app-muted">
                Mint {note.move.token.mint}
              </p>
            </NoteRow>
          ))}
        </ListCard>
      )}
      <ShowMore href={`/?page=${page + 1}`} remaining={remaining} size={config.webPageSize} />
      <OlderNotes count={older.notes} />
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} />
    </>
  );
}
