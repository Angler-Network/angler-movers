import type { Evidence, Verdict } from '@angler-movers/core';
import { Badge } from '@/components/badge';
import { Card } from '@/components/card';
import { FigureLink } from '@/components/figure-link';
import { NoteText } from '@/components/note-text';
import { SourceLinks } from '@/components/source-links';
import { toPlainText, VERDICT_TEXT } from '@/src/core';
import { VERDICT_TONE } from '@/src/verdict';

type ById = ReadonlyMap<string, Evidence>;

/** The finding, first on the note: the label, one sentence, and the figures it rests on. */
export function VerdictBlock({ verdict, byId }: { verdict: Verdict; byId: ById }) {
  return (
    <Card>
      <Badge tone={VERDICT_TONE[verdict.label]}>{VERDICT_TEXT[verdict.label]}</Badge>
      <p className="mt-2 text-section leading-snug [overflow-wrap:anywhere]">
        <NoteText text={verdict.text} byId={byId} />
      </p>
      <p className="mt-2 text-label text-app-muted">
        Sources
        <SourceLinks ids={verdict.evidence} byId={byId} />
      </p>
      <dl className="mt-4 grid grid-cols-2 gap-x-6 gap-y-3 sm:grid-cols-3">
        {verdict.tiles.map((tile) => (
          // The price after is the figure a link from the result across all notes opens.
          <div key={tile.label} id={tile.label === 'Price after' ? 'price-after' : undefined}>
            <dt className="text-label uppercase tracking-wide text-app-faint">{tile.label}</dt>
            <dd className="mt-0.5 text-body">
              {tile.none ? 'None' : <FigureLink id={tile.id} byId={byId} />}
            </dd>
          </div>
        ))}
      </dl>
    </Card>
  );
}

/** The short form for a list card: the label as a pill and one line of figures, in plain text because the card is a link. */
export function VerdictPill({ verdict }: { verdict: Verdict }) {
  return <Badge tone={VERDICT_TONE[verdict.label]}>{VERDICT_TEXT[verdict.label]}</Badge>;
}

export function VerdictLine({ verdict, byId }: { verdict: Verdict; byId: ById }) {
  return <p className="mt-0.5 text-body text-app-muted">{toPlainText(verdict.short, byId)}</p>;
}
