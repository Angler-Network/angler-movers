import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { Badge } from '@/components/badge';
import { ChangeBadge } from '@/components/change-badge';
import { DemoBadge } from '@/components/demo-badge';
import { FollowWallet } from '@/components/follow-wallet';
import { ListCard, NoteRow } from '@/components/list-card';
import { MintLine } from '@/components/mint-line';
import { OlderNotes } from '@/components/older-notes';
import { ShowMore } from '@/components/show-more';
import { TokenAvatar } from '@/components/token-avatar';
import { WhoKnewLead } from '@/components/who-knew-lead';
import {
  ATTRIBUTION_TEXT,
  countOlder,
  demoWallets,
  evidenceById,
  formatTime,
  leadNote,
  loadConfig,
  moveSpan,
  showsCoingecko,
  toPlainText,
} from '@/src/core';
import { shortMint } from '@/src/format';
import { listNotes } from '@/src/notes';
import { paged, pageOf } from '@/src/paging';
import { listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';

export default async function NoteList({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const [all, older, whoKnew] = await Promise.all([
    listNotes(config),
    countOlder(config),
    listWhoKnew(config),
  ]);
  const { rows: notes, remaining } = paged(all, page, config.webPageSize);
  const leadWhoKnew = leadNote(whoKnew);
  const [example] = config.demoMode ? await demoWallets(config) : [];
  const shown = leadWhoKnew ? [leadWhoKnew, ...notes] : notes;
  const footAttributes = shown.some(showsCoingecko);

  return (
    <>
      <section className="mb-6">
        <h1 className="text-2xl font-semibold">Why a Solana token moved</h1>
        <p className="mt-1 text-body text-app-muted">
          Angler Movers reads the price, the liquidity and the news behind a sharp move and writes a
          short note. Every figure in it links to its source.
        </p>
      </section>
      {leadWhoKnew ? (
        <WhoKnewLead note={leadWhoKnew} total={whoKnew.length} />
      ) : (
        <p className="mb-6 text-body">
          <Link href="/who-knew" className="font-medium underline">
            Who knew?
          </Link>{' '}
          shows what traded in a token's pools before a news item about it came out.
        </p>
      )}
      <h2 className="mb-4 text-section font-semibold">Latest moves</h2>
      {notes.length === 0 ? (
        <p className="text-body text-app-muted">
          No move notes yet. The agent writes one when a token it watches moves sharply.
        </p>
      ) : (
        <ListCard>
          {notes.map((note) => (
            <NoteRow
              key={note.id}
              href={`/notes/${note.id}`}
              avatar={<TokenAvatar symbol={note.move.token.symbol} />}
              heading={
                <>
                  <span className="text-small font-semibold">{note.move.token.symbol}</span>
                  <span
                    title={note.move.token.mint}
                    className="font-mono text-caption text-app-muted"
                  >
                    {shortMint(note.move.token.mint)}
                  </span>
                  <span className="truncate text-caption text-app-muted">
                    {note.move.token.name}
                  </span>
                </>
              }
              badges={
                <>
                  <Badge>{moveSpan(note.move)}</Badge>
                  {note.demo && <DemoBadge />}
                </>
              }
              time={<time dateTime={note.createdAt}>{formatTime(note.createdAt)}</time>}
            >
              <p className="mt-0.5 text-lead font-semibold leading-snug">
                {toPlainText(note.draft.headline, evidenceById(note.evidence))}
              </p>
              <div className="mt-1">
                <ChangeBadge move={note.move} withWindow={false} />
              </div>
              <MintLine mint={note.move.token.mint} className="mt-1" />
            </NoteRow>
          ))}
        </ListCard>
      )}
      <ShowMore href={`/?page=${page + 1}`} remaining={remaining} size={config.webPageSize} />
      <OlderNotes count={older.notes} />
      <details className="mt-8">
        <summary className="cursor-pointer text-body font-medium">Follow a wallet: preview</summary>
        <div className="mt-3">
          <FollowWallet
            example={example}
            attribution={
              footAttributes
                ? undefined
                : { text: ATTRIBUTION_TEXT, url: config.attribution.coingeckoUrl }
            }
          />
        </div>
      </details>
      <CoingeckoAttribution notes={shown} url={config.attribution.coingeckoUrl} />
    </>
  );
}
