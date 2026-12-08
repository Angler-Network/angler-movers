import type { WhoKnewNote } from '@angler-movers/core';
import { windowCoverage } from '@/src/who-knew';

/** Says at a glance whether the trade data holds the whole window before the news. */
export function CoverageBadge({ note }: { note: Pick<WhoKnewNote, 'evidence'> }) {
  const complete = windowCoverage(note.evidence) === 'complete';
  return (
    <span
      className={`rounded-full border px-2 py-0.5 text-[11px] ${
        complete
          ? 'border-app-hairline-strong text-app-ink'
          : 'border-app-hairline-strong text-app-muted'
      }`}
    >
      {complete ? 'Whole window covered' : 'Partial data'}
    </span>
  );
}
