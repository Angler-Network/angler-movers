import type { Evidence } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/external-link';
import { formatValue, splitPlaceholders } from '@/src/core';

/** Text with each figure as a link to the source of its evidence. */
export function NoteText({ text, byId }: { text: string; byId: ReadonlyMap<string, Evidence> }) {
  return splitPlaceholders(text, byId).map((segment) =>
    segment.kind === 'text' ? (
      <span key={segment.at}>{segment.text}</span>
    ) : (
      <ExternalAnchor
        key={segment.at}
        href={segment.evidence.source.url}
        className="rounded-sm bg-app-chip px-1 font-semibold tabular-nums underline decoration-app-hairline-strong decoration-2 underline-offset-2 hover:decoration-app-focus"
      >
        {formatValue(segment.evidence)}
      </ExternalAnchor>
    ),
  );
}
