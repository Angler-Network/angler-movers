import type { Evidence, PoolSummary, WhoKnewNote } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { AddressLine } from '@/components/address-line';
import { Card } from '@/components/card';
import { CopyButton } from '@/components/copy-button';
import { ExternalAnchor } from '@/components/external-link';
import { FigureLink } from '@/components/figure-link';
import { formatTime } from '@/src/core';
import { hostOf } from '@/src/format';

const PUBLISHED_LABEL = 'Time the news was published';

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-label font-medium uppercase tracking-wide text-app-faint">{label}</dt>
      <dd className="mt-0.5 text-body">{children}</dd>
    </div>
  );
}

/**
 * What identifies the note and is not said elsewhere on the page: the pool it leads with, where the
 * news came from and when, and the id of the note. The window and the price after are in the verdict.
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
