import { plural } from './core.ts';

const UNITS = [
  ['day', 'd', 86_400_000],
  ['hour', 'h', 3_600_000],
  ['minute', 'min', 60_000],
] as const;

function split(iso: string, now: number) {
  const elapsed = Math.max(0, now - Date.parse(iso));
  for (const [name, short, size] of UNITS) {
    if (elapsed >= size) return { count: Math.floor(elapsed / size), name, short };
  }
  return undefined;
}

/** "2 minutes ago", "3 hours ago"; under a minute it is "just now". */
export function ageOf(iso: string, now: number = Date.now()): string {
  const age = split(iso, now);
  return age ? `${age.count} ${plural(age.count, age.name)} ago` : 'just now';
}

/** The short form for a place with little room: "17 h ago", "5 min ago". */
export function shortAgeOf(iso: string, now: number = Date.now()): string {
  const age = split(iso, now);
  return age ? `${age.count} ${age.short} ago` : 'just now';
}

/** How long ago, with no "ago": "6 h", "45 min". For "3 moves in 6 h". */
export function spanOf(iso: string, now: number = Date.now()): string {
  const age = split(iso, now);
  return age ? `${age.count} ${age.short}` : 'under a minute';
}
