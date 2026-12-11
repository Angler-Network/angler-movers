import { ageOf } from '@/src/age';
import { formatTime } from '@/src/core';

/** A time as its age, with the UTC time on hover and for a screen reader. */
export function RelativeTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatTime(iso)}>
      {ageOf(iso)}
    </time>
  );
}
