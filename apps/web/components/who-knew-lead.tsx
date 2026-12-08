import type { WhoKnewNote } from '@angler-movers/core';
import Link from 'next/link';
import { CoverageBadge } from '@/components/coverage-badge';
import { DemoBadge } from '@/components/demo-badge';
import { ListCard, NoteRow } from '@/components/list-card';
import { TokenAvatar } from '@/components/token-avatar';
import { formatMoment } from '@/src/format';

/** The headline feature on the first screen: the latest Who knew note, and the way to the rest. */
export function WhoKnewLead({ note, total }: { note: WhoKnewNote; total: number }) {
  return (
    <section aria-labelledby="whoknew-lead" className="mb-8">
      <h2 id="whoknew-lead" className="text-xl font-semibold">
        Who knew?
      </h2>
      <p className="mb-3 mt-1 text-body text-app-muted">
        What traded in a token's pools before a news item about it came out.
      </p>
      <ListCard>
        <NoteRow
          href={`/who-knew/${note.id}`}
          avatar={<TokenAvatar symbol={note.token.symbol} />}
          top={
            <>
              <span className="text-small font-semibold">{note.token.symbol}</span>
              <CoverageBadge note={note} />
              {note.demo && <DemoBadge />}
              <time
                dateTime={note.news.publishedAt}
                className="ml-auto shrink-0 text-caption tabular-nums text-app-muted"
              >
                Published {formatMoment(note.news.publishedAt)}
              </time>
            </>
          }
        >
          <p className="mt-0.5 text-lead font-semibold leading-snug">{note.news.title}</p>
        </NoteRow>
      </ListCard>
      <Link href="/who-knew" className="mt-2 inline-block text-body font-medium underline">
        All {total} Who knew {total === 1 ? 'note' : 'notes'}
      </Link>
    </section>
  );
}
