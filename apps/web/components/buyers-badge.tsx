import type { WhoKnewNote } from '@angler-movers/core';
import { Badge } from '@/components/badge';
import { buyersLine } from '@/src/core';

/** How many buyers before publication the note lists, so a visitor sees which note shows the feature without opening it. */
export function BuyersBadge({ note }: { note: Pick<WhoKnewNote, 'evidence' | 'summary'> }) {
  const line = buyersLine(note);
  if (!line) return null;
  return <Badge tone={line.startsWith('No') ? 'muted' : 'neutral'}>{line}</Badge>;
}
