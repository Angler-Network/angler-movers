import { Badge } from '@/components/badge.tsx';

/** Marks a note that comes from the recorded fixtures, not from live data. */
export function DemoBadge() {
  return (
    <Badge title="Recorded fixture, not live data" className="shrink-0 font-medium">
      Demo data
    </Badge>
  );
}
