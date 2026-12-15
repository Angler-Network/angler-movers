import { formatTime } from '@/src/core.ts';
import { ageOf } from '@/src/lib/format/age.ts';

/** A time as its age, with the UTC time on hover and for a screen reader. */
export function RelativeTime({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={formatTime(iso)}>
      {ageOf(iso)}
    </time>
  );
}
