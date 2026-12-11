import type { Evidence } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/external-link';
import { FIGURE_CLASS } from '@/components/figure-link';
import { splitPlaceholders } from '@/src/core';

/** Text with each figure as a link to the source of its evidence. */
export function NoteText({ text, byId }: { text: string; byId: ReadonlyMap<string, Evidence> }) {
  return splitPlaceholders(text, byId).map((segment) =>
    segment.kind === 'text' ? (
      <span key={segment.at}>{segment.text}</span>
    ) : (
      <ExternalAnchor
        key={segment.at}
        href={segment.evidence.source.url}
        data-figure={segment.evidence.id}
        className={FIGURE_CLASS}
      >
        {segment.shown}
      </ExternalAnchor>
    ),
  );
}
