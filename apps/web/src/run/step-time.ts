import { span } from '../lib/format/span.ts';

const clock = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  hour: '2-digit',
  minute: '2-digit',
});
const day = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

const sameUtcDay = (a: Date, b: Date) => day.format(a) === day.format(b);

/**
 * A step time as the agent panel shows it: the clock alone on the day of the visit, the date too on
 * another day, so a recorded run of an earlier day never reads as one of today.
 */
export function stepTime(iso: string, now: number): string {
  const at = new Date(iso);
  const time = `${clock.format(at)} UTC`;
  return sameUtcDay(at, new Date(now)) ? time : `${day.format(at)}, ${time}`;
}

/** When a grade is due: with the time left, or, once past, where the grade is. */
export function dueText(iso: string, now: number): string {
  const left = Date.parse(iso) - now;
  return left > 0
    ? `due at ${stepTime(iso, now)}, in ${span(left)}`
    : `was due at ${stepTime(iso, now)}: see the track record`;
}
