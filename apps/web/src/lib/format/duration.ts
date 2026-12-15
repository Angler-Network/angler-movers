import { plural } from '../../core.ts';

const UNITS = [
  ['day', 86_400],
  ['hour', 3_600],
  ['minute', 60],
] as const;

/** `3600` is "1 hour"; a length that is not a whole number of any unit is shown in seconds. */
export function formatDuration(seconds: number): string {
  for (const [name, size] of UNITS) {
    if (seconds % size === 0) {
      const count = seconds / size;
      return `${count} ${plural(count, name)}`;
    }
  }
  return `${seconds} seconds`;
}
