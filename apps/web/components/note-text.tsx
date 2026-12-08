import type { Segment } from '@/src/segments';

/** Text with each figure as a link to the source of its evidence. */
export function NoteText({ segments }: { segments: readonly Segment[] }) {
  return segments.map((segment) =>
    segment.kind === 'text' ? (
      <span key={segment.at}>{segment.text}</span>
    ) : (
      <a
        key={segment.at}
        href={segment.url}
        target="_blank"
        rel="noopener noreferrer"
        className="rounded-sm bg-app-chip px-1 font-semibold tabular-nums underline decoration-app-hairline-strong decoration-2 underline-offset-2 hover:decoration-app-focus"
      >
        {segment.text}
      </a>
    ),
  );
}
