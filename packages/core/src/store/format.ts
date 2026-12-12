import { z } from 'zod';

/**
 * The version of the note text rules, one number per kind of note, so that a wording change in one
 * kind does not hide the stored notes of the other. Bump a number when a change makes the notes of
 * earlier builds of that kind wrong to show (a new wording rule, a new check). Stored notes keep the
 * number of the build that wrote them; views show only the current one.
 *
 * `move`, kept by the move notes and the grades of them: 2 is what `main` wrote from the wording
 * fixes of 8 December 2026 (public feed link, price-after window, receiver, dust buyers). 3 adds the
 * one headline style of a move note (token, signed percent, window). 4 adds the age of a pool younger
 * than its window to the headline of a move note and the reason of a failed Angler read to its news
 * line. 5 is the shared number at the moment the kinds split; it changed only Who knew wording, and
 * the move notes stamped 5 stay shown.
 * 6 gives the change of a pool younger than its window from its own candles, not from CoinGecko's
 * figure for the window, and states the creation of the pool once.
 * 7 names where that change starts (the first candle after the creation, and how long after it) and
 * says the candle that holds the creation is left out, instead of "since its pool opened".
 * 8 starts that change at the open of the candle that holds the creation (the first trade) and says
 * "since its pool opened" again, because leaving the candle out could flip the sign of the change.
 * 9 keeps out of the news of a move the items that only mention the token (the subject rule of a Who
 * knew item), counts them in their own section, and calls a move silent when no item passes the rule.
 * 10 adds the section that states the three calls for the next hour (size, risk, direction) with the
 * signs that drove them, and the evidence items those signs are read from.
 *
 * `whoknew`, kept by the Who knew notes, the "Early buyers are active" notes built from them and the
 * seen store of the news arrival: 5 names a translated title or summary as Angler's English one. 6 says "No data for the window" for a pool whose trade
 * data starts after the window, and stores no figure for it. 7 reads the trades route again when the
 * buffer ends before the publication, and says how long before it the data ends when the window is
 * still not covered.
 * 8 is the first format in which every stored note holds what its views read: the baseline of the
 * period before the news (so the verdict is computed), the trades its figures add up and the flow
 * chart. The start-up backfill writes the notes of earlier formats again with the current rules.
 * 9 finds a coin name written with its parts joined another way ("Pumpfun" for "Pump.fun"), so the
 * news ids skipped as not about the token are decided again.
 */
export const NOTE_FORMATS = { move: 10, whoknew: 9 } as const;

export type NoteKind = keyof typeof NOTE_FORMATS;

/**
 * The first `whoknew` format written after the rules that link a news item to a token reached their
 * current form: Angler's entities, the first primary coin of the title (both in `main` from 9 December
 * 2026, 01:00 to 02:20 UTC+3) and the subject rule. A Who knew note keeps no entities, so the repeat
 * early buyers list, which reads notes of earlier formats, cannot run those rules again on a stored
 * note: it reads one only from this format on. A note of an earlier format may be about another
 * asset ("Manifest says Jupiter stopped routing orders to it" was linked to JUP). Raise it when a
 * change of the linking rules makes the notes written before it wrong.
 */
export const MAPPING_RULES_FORMAT = 4;

/** Absent in a file written before the number existed: that is format 0. */
export const formatSchema = z.number().int().nonnegative().default(0);

export const isCurrent = (kind: NoteKind, format: number): boolean => format === NOTE_FORMATS[kind];

export function olderLine(count: number): string | undefined {
  if (count === 0) return undefined;
  return count === 1
    ? '1 older note written by an earlier version is not shown.'
    : `${count} older notes written by an earlier version are not shown.`;
}

/** The empty list of a page when every stored note is of an earlier format: one thought, not two. */
export function noCurrentNotesLine(count: number): string | undefined {
  const older = olderLine(count);
  return older && `No move note of the current version yet: ${older}`;
}
