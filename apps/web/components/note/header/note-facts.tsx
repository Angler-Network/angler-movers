import type { Evidence, PoolSummary, WhoKnewNote } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';
import { LeadLine } from '@/components/note/text/lead-line.tsx';
import { Card } from '@/components/ui/card.tsx';
import { CopyButton } from '@/components/ui/copy-button.tsx';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { AddressLine } from '@/components/ui/token/address-line.tsx';
import { formatTime } from '@/src/core.ts';
import { hostOf } from '@/src/lib/format/format.ts';
import { newsSeenToNote } from '@/src/notes/view/note-lead.ts';

const PUBLISHED_LABEL = 'Time the news was published';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-label font-medium text-app-muted">{label}</dt>
      <dd className="mt-0.5 text-body">{children}</dd>
    </div>
  );
}

/**
 * What identifies the note and is not said elsewhere on the page: the pool it leads with, where the
 * news came from and when, how long after Angler ingested it the note was published, and the id of
 * the note. The window and the price after are in the verdict.
 */
export function NoteFacts({
  note,
  lead,
  byId,
}: {
  note: WhoKnewNote;
  lead: PoolSummary | undefined;
  byId: ReadonlyMap<string, Evidence>;
}) {
  const published = note.evidence.find((item) => item.label.startsWith(PUBLISHED_LABEL));
  const seen = newsSeenToNote(note);
  return (
    <Card title="This note">
      <dl className="mt-2 space-y-3">
        {lead && (
          <Fact label="Pool">
            <AddressLine id={lead.pool} byId={byId} where="GeckoTerminal" />
          </Fact>
        )}
        <Fact label="News source">
          <ExternalAnchor
            href={note.news.url}
            className="inline-flex items-center gap-1 font-medium underline"
          >
            {hostOf(note.news.url)}
            <ExternalLink className="size-3" aria-hidden />
          </ExternalAnchor>
          <span className="block text-app-muted">
            Published{' '}
            {published ? (
              <FigureLink id={published.id} byId={byId} />
            ) : (
              formatTime(note.news.publishedAt)
            )}
          </span>
        </Fact>
        {seen && (
          <Fact label="News seen to note">
            <LeadLine lead={seen} from="Angler ingested the news" to="note published" />
          </Fact>
        )}
        <Fact label="Note id">
          <span className="flex items-center">
            <code className="min-w-0 break-all font-mono">{note.id}</code>
            <CopyButton value={note.id} label="Copy the note id" />
          </span>
        </Fact>
      </dl>
    </Card>
  );
}
