import type { WhoKnewNote } from '@angler-movers/core';
import { Badge } from '@/components/badge';
import { windowCoverage } from '@/src/who-knew';

/** Says at a glance whether the trade data holds the whole window before the news. */
export function CoverageBadge({ note }: { note: Pick<WhoKnewNote, 'evidence' | 'summary'> }) {
  const complete = windowCoverage(note.evidence) === 'complete';
  const large = note.summary?.filter(({ series }) => series === 'large').length ?? 0;
  const scope =
    large === 0
      ? ''
      : large === note.summary?.length
        ? ', large trades only'
        : ', large trades only in some pools';
  return (
    <Badge tone={complete ? 'neutral' : 'muted'}>
      {complete ? 'Whole window covered' : 'Partial data'}
      {scope}
    </Badge>
  );
}
