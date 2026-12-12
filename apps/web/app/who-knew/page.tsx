import Link from 'next/link';
import { CoingeckoAttribution } from '@/components/attribution';
import { Badge } from '@/components/badge';
import { BuyersBadge } from '@/components/buyers-badge';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { ExternalAnchor } from '@/components/external-link';
import { ListCard, NoteRow } from '@/components/list-card';
import { ListControls } from '@/components/list-controls';
import { NetFlowBar } from '@/components/net-flow-bar';
import { OlderNotes } from '@/components/older-notes';
import { ShowMore } from '@/components/show-more';
import { TokenAvatar } from '@/components/token-avatar';
import { VerdictLine, VerdictPill } from '@/components/verdict';
import {
  countOlder,
  evidenceById,
  formatTime,
  hasFlow,
  loadConfig,
  noFlowLine,
  WHOKNEW_EMPTY,
} from '@/src/core';
import { searchText } from '@/src/format';
import { paged, pageOf } from '@/src/paging';
import { noteVerdict } from '@/src/verdict';
import { listWhoKnew } from '@/src/who-knew';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Who knew?' };

export default async function WhoKnewList({
  searchParams,
}: {
  searchParams: Promise<{ page?: string | string[] }>;
}) {
  const config = loadConfig();
  const page = pageOf((await searchParams).page);
  const [all, older] = await Promise.all([listWhoKnew(config), countOlder(config)]);
  const { rows: notes, remaining } = paged(all, page, config.webPageSize);

  return (
    <>
      <h1 className="text-section font-semibold">Who knew?</h1>
      <p className="mt-1 text-body text-app-muted">
        What traded in a token's top pools before a news item about it was published. Each note
        states the time window its trade data covers and what that data cannot show.
      </p>
      <p className="mb-2 text-body text-app-muted">
        Ordered by publication time, newest first. Notes with no trade in the window come last.
      </p>
      <nav aria-label="More on Who knew" className="mb-4 flex flex-wrap gap-x-4 gap-y-1 text-body">
        <Link href="/who-knew/buyers" className="font-medium underline">
          Repeat early buyers
        </Link>
      </nav>
      <ListControls label="Filter the notes by token" />
      {notes.length === 0 ? (
        <p className="text-app-muted">
          {WHOKNEW_EMPTY}{' '}
          <ExternalAnchor href={config.whoKnewDocsUrl} className="font-medium underline">
            How the notes are written
          </ExternalAnchor>
        </p>
      ) : (
        <ListCard>
          {notes.map((note) => {
            const verdict = noteVerdict(note, config);
            return (
              <NoteRow
                key={note.id}
                href={`/who-knew/${note.id}`}
                mint={note.token.mint}
                search={searchText(note.token)}
                avatar={<TokenAvatar symbol={note.token.symbol} />}
                heading={<span className="text-body font-semibold">{note.token.symbol}</span>}
                badges={
                  <>
                    {hasFlow(note) ? (
                      <>
                        {verdict && <VerdictPill verdict={verdict} />}
                        <BuyersBadge note={note} />
                        <CoverageBadge note={note} />
                      </>
                    ) : (
                      <Badge tone="muted">{noFlowLine(note)}</Badge>
                    )}
                    {note.demo && <DemoBadge />}
                  </>
                }
                time={
                  <time dateTime={note.news.publishedAt}>
                    Published {formatTime(note.news.publishedAt)}
                  </time>
                }
              >
                <p className="mt-0.5 text-title font-semibold leading-snug">{note.news.title}</p>
                {verdict && <VerdictLine verdict={verdict} byId={evidenceById(note.evidence)} />}
                <NetFlowBar note={note} />
              </NoteRow>
            );
          })}
        </ListCard>
      )}
      <ShowMore
        href={`/who-knew?page=${page + 1}`}
        remaining={remaining}
        size={config.webPageSize}
      />
      <OlderNotes count={older.whoKnew} />
      <CoingeckoAttribution notes={notes} url={config.attribution.coingeckoUrl} always />
    </>
  );
}
