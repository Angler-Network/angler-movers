import { z } from 'zod';

/**
 * The version of the note text rules. Bump it when a change makes the notes of earlier builds wrong
 * to show (a new wording rule, a new check). Stored notes keep the number of the build that wrote
 * them; views show only the current one. 2 is what `main` wrote from the wording fixes of 8 December 2026
 * (public feed link, price-after window, receiver, dust buyers). 3 adds the one headline style of a
 * move note (token, signed percent, window). 4 adds the age of a pool younger than its window to the
 * headline of a move note and the reason of a failed Angler read to its news line. 5 names a translated
 * title or summary of a Who knew note as Angler's English one.
 */
export const NOTE_FORMAT = 5;

/** Absent in a file written before the number existed: that is format 0. */
export const formatSchema = z.number().int().nonnegative().default(0);

export const isCurrent = (format: number): boolean => format === NOTE_FORMAT;

export function olderLine(count: number): string | undefined {
  if (count === 0) return undefined;
  return count === 1
    ? '1 older note written by an earlier version is not shown.'
    : `${count} older notes written by an earlier version are not shown.`;
}
