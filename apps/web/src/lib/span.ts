import { MS_PER_SEC } from './time.ts';

const SEC_PER_MIN = 60;
const MIN_PER_HOUR = 60;

/** "45 s", "1 min 40 s", "52 min", "2 h 5 min". */
export function span(ms: number): string {
  const sec = Math.max(0, Math.round(ms / MS_PER_SEC));
  if (sec < SEC_PER_MIN) return `${sec} s`;
  const min = Math.floor(sec / SEC_PER_MIN);
  if (min < MIN_PER_HOUR) {
    const rest = sec % SEC_PER_MIN;
    return min < 10 && rest > 0 ? `${min} min ${rest} s` : `${min} min`;
  }
  const rest = min % MIN_PER_HOUR;
  return `${Math.floor(min / MIN_PER_HOUR)} h${rest > 0 ? ` ${rest} min` : ''}`;
}
