import type { Evidence, Verdict } from '@angler-movers/core';
import { FigureLink } from '@/components/note/figures/figure-link.tsx';
import { SourceLinks } from '@/components/note/sources/source-links.tsx';
import { NoteText } from '@/components/note/text/note-text.tsx';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { Card } from '@/components/ui/card.tsx';
import { VERDICT_TEXT } from '@/src/core.ts';
import { VERDICT_TONE } from '@/src/notes/view/verdict.ts';

type ById = ReadonlyMap<string, Evidence>;

/** The finding, first on the note: the label, one sentence, and the figures it rests on. */
export function VerdictBlock({ verdict, byId }: { verdict: Verdict; byId: ById }) {
  return (
    <Card>
      <Badge tone={VERDICT_TONE[verdict.label]}>{VERDICT_TEXT[verdict.label]}</Badge>
      <p className="mt-2 text-section font-normal leading-snug [overflow-wrap:anywhere]">
        <NoteText text={verdict.text} byId={byId} />
      </p>
      <p className="mt-2 text-label text-app-muted">
        Sources
        <SourceLinks ids={verdict.evidence} byId={byId} />
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:auto-cols-fr sm:grid-flow-col">
        {verdict.tiles.map((tile) => (
          // The price after is the figure a link from the result across all notes opens.
          <div key={tile.label} id={tile.label === 'Price after' ? 'price-after' : undefined}>
            <dt className="text-label font-medium text-app-muted">{tile.label}</dt>
            <dd className="mt-0.5 text-section font-semibold">
              {tile.none ? 'None' : <FigureLink id={tile.id} byId={byId} />}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** The short form for a list card: the label as a pill. */
export function VerdictPill({ verdict }: { verdict: Verdict }) {
  return <Badge tone={VERDICT_TONE[verdict.label]}>{VERDICT_TEXT[verdict.label]}</Badge>;
}
