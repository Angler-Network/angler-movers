import { ageOf, shortAgeOf } from '@/src/age';
import { formatTime } from '@/src/core';

/** A time as its age, with the UTC time on hover and for a screen reader. `short` is "17 h ago" for a place with little room. */
export function RelativeTime({ iso, short = false }: { iso: string; short?: boolean }) {
  return (
    <time dateTime={iso} title={formatTime(iso)}>
      {short ? shortAgeOf(iso) : ageOf(iso)}
    </time>
  );
}
