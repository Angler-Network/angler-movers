import type { Evidence } from '@angler-movers/core';
import { formatValue, splitPlaceholders } from '@/src/core';

/** Text with each figure as a link to the source of its evidence. */
export function NoteText({ text, byId }: { text: string; byId: ReadonlyMap<string, Evidence> }) {
  return splitPlaceholders(text, byId).map((segment) =>
    segment.kind === 'text' ? (
      <span key={segment.at}>{segment.text}</span>
    ) : (
      <a
        key={segment.at}
        href={segment.evidence.source.url}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm bg-app-chip px-1 font-semibold tabular-nums underline decoration-app-hairline-strong decoration-2 underline-offset-2 hover:decoration-app-focus"
      >
        {formatValue(segment.evidence)}
      </a>
    ),
  );
}
