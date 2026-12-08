import type { WhoKnewNote } from '@angler-movers/core';
import { Badge } from '@/components/badge';
import { windowCoverage } from '@/src/who-knew';

/** Says at a glance whether the trade data holds the whole window before the news. */
export function CoverageBadge({ note }: { note: Pick<WhoKnewNote, 'evidence'> }) {
  const complete = windowCoverage(note.evidence) === 'complete';
  return (
    <Badge tone={complete ? 'neutral' : 'muted'}>
      {complete ? 'Whole window covered' : 'Partial data'}
    </Badge>
  );
}
