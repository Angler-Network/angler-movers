import type { WhoKnewNote } from '@angler-movers/core';
import { Badge } from '@/components/ui/badge/badge.tsx';
import { windowCoverage } from '@/src/who-knew/who-knew.ts';

/**
 * Says at a glance whether the trade data holds the whole window before the news, and whether some
 * of it is large trades only. Two short pills, not one long one: on a phone a long pill wraps into
 * two lines. The full wording is in the title and in the pool cards of the note.
 */
export function CoverageBadge({
  note,
  quiet = false,
}: {
  note: Pick<WhoKnewNote, 'evidence' | 'summary'>;
  /** A card in a list says only what is wrong: a note that holds the whole window shows no pill for it. */
  quiet?: boolean;
}) {
  const complete = windowCoverage(note.evidence) === 'complete';
  const large = note.summary?.filter(({ series }) => series === 'large').length ?? 0;
  const every = large === note.summary?.length;
  const scope = every ? 'Large trades only' : 'Large trades in some pools';
  return (
    <>
      {!(quiet && complete) && (
        <Badge tone={complete ? 'neutral' : 'warn'}>
          {complete ? 'Whole window covered' : 'Partial data'}
        </Badge>
      )}
      {large > 0 && (
        <Badge tone="warn" title={every ? scope : 'Large trades only in some pools'}>
          {scope}
        </Badge>
      )}
    </>
  );
}
