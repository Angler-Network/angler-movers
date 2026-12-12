import type { Config, WhoKnewNote } from '@angler-movers/core';
import Link from 'next/link';
import { BuyersBadge } from '@/components/buyers-badge';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { ListCard, NoteRow } from '@/components/list-card';
import { NetFlowBar } from '@/components/net-flow-bar';
import { TokenAvatar } from '@/components/token-avatar';
import { VerdictLine, VerdictPill } from '@/components/verdict';
import { evidenceById, formatTime } from '@/src/core';
import { noteVerdict } from '@/src/verdict';

/** The headline feature on the first screen: one Who knew note, and the way to the rest. */
export function WhoKnewLead({
  note,
  total,
  config,
}: {
  note: WhoKnewNote;
  total: number;
  config: Config;
}) {
  const verdict = noteVerdict(note, config);
  return (
    <section aria-labelledby="whoknew-lead" className="mb-8">
      <h2 id="whoknew-lead" className="text-section font-semibold">
        Before the news
      </h2>
      <p className="mb-3 mt-1 text-body text-app-muted">
        The latest note: what traded in a token's pools before a news item about it came out.
      </p>
      <ListCard>
        <NoteRow
          href={`/who-knew/${note.id}`}
          avatar={<TokenAvatar symbol={note.token.symbol} image={note.token.image} />}
          heading={<span className="text-body font-semibold">{note.token.symbol}</span>}
          badges={
            <>
              {verdict && <VerdictPill verdict={verdict} />}
              <BuyersBadge note={note} />
              <CoverageBadge note={note} />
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
      </ListCard>
      <Link href="/who-knew" className="mt-2 inline-block text-body font-medium underline">
        All {total} Who knew {total === 1 ? 'note' : 'notes'}
      </Link>
    </section>
  );
}
