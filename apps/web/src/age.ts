import { plural } from './core.ts';

const UNITS = [
  ['day', 86_400_000],
  ['hour', 3_600_000],
  ['minute', 60_000],
] as const;

/** "2 minutes ago", "3 hours ago"; under a minute it is "just now". */
export function ageOf(iso: string, now: number = Date.now()): string {
  const elapsed = Math.max(0, now - Date.parse(iso));
  for (const [name, size] of UNITS) {
    if (elapsed >= size) {
      const count = Math.floor(elapsed / size);
      return `${count} ${plural(count, name)} ago`;
    }
  }
  return 'just now';
}
