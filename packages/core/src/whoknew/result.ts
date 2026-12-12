import { formatDuration, plural } from '../note/format.ts';
import { SEC_PER_MIN } from '../time.ts';
import type { WhoKnewNote } from './model.ts';
import type { Ranked } from './rank.ts';

/** The notes of one verdict, and the median price change after them, which is one stored figure. */
export interface ResultGroup {
  count: number;
  /**
   * The lower median of the price changes after the news: with an even count, the lower of the two
   * middle figures. It is the stored figure of one note, never an average, so it links to that note.
   * Absent when no note of the group holds a price after.
   */
  median?: { changePct: number; noteId: string };
}

/** What the stored Who knew notes show together: counts of notes and stored figures only. */
export interface WhoKnewResult {
  /** The first and the last publication the notes cover; absent with no note. */
  from?: string;
  to?: string;
  notes: number;
  buying: ResultGroup;
  selling: ResultGroup;
  nothing: number;
  /** Notes the verdict cannot rate: no trade, or data that does not hold the window and the period before it. */
  unrated: number;
}

function group(ranked: readonly Ranked<Pick<WhoKnewNote, 'id'>>[]): ResultGroup {
  const priced = ranked
    .filter((entry) => entry.changePct !== undefined)
    .sort((a, b) => (a.changePct ?? 0) - (b.changePct ?? 0));
  const middle = priced[Math.floor((priced.length - 1) / 2)];
  return {
    count: ranked.length,
    ...(middle?.changePct !== undefined && {
      median: { changePct: middle.changePct, noteId: middle.note.id },
    }),
  };
}

/** The result across all notes, from the verdict and the price after each note stores. */
export function resultAcross(
  ranked: readonly Ranked<Pick<WhoKnewNote, 'id' | 'news'>>[],
): WhoKnewResult {
  const times = ranked.map(({ note }) => note.news.publishedAt).sort();
  const [from] = times;
  const to = times.at(-1);
  const of = (label: string) => ranked.filter((entry) => entry.label === label);
  return {
    ...(from && to && { from, to }),
    notes: ranked.length,
    buying: group(of('unusual-buying')),
    selling: group(of('unusual-selling')),
    nothing: of('nothing-unusual').length,
    unrated: ranked.filter(({ label }) => label === undefined || label === 'not-enough-data')
      .length,
  };
}

const day = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'UTC',
  day: 'numeric',
  month: 'short',
  year: 'numeric',
});

/** "13 Nov to 12 Dec 2026"; one day is named once. */
export function resultRange(result: Pick<WhoKnewResult, 'from' | 'to'>): string | undefined {
  if (!result.from || !result.to) return undefined;
  const [from, to] = [day.format(new Date(result.from)), day.format(new Date(result.to))];
  if (from === to) return from;
  const [fromDay, fromMonth, fromYear] = from.split(' ');
  return fromYear === to.split(' ')[2] ? `${fromDay} ${fromMonth} to ${to}` : `${from} to ${to}`;
}

/** "the hour", "the 4 hours": the horizon of the price after, as the sentence says it. */
export const horizonWords = (afterHorizonSec: number): string => {
  const words = formatDuration(afterHorizonSec / SEC_PER_MIN);
  return words === '1 hour' ? 'the hour' : `the ${words}`;
};

export const signedPct = (pct: number): string =>
  `${pct > 0 ? '+' : pct < 0 ? '-' : ''}${Math.abs(pct).toFixed(2)}%`;

/**
 * The result as plain text for a terminal and an MCP client: the range, the counts, and the middle
 * price change after each unusual group. Every figure is a count of stored notes or a stored figure.
 */
export function resultText(result: WhoKnewResult, afterHorizonSec: number): string {
  const range = resultRange(result);
  if (!range || result.notes === 0) return 'No Who knew note is stored yet.';
  const after = (name: string, { median }: ResultGroup) =>
    median ? [`${signedPct(median.changePct)} after ${name}`] : [];
  const medians = [
    ...after('unusual buying', result.buying),
    ...after('unusual selling', result.selling),
  ];
  return [
    `News from ${range}: ${result.notes} ${plural(result.notes, 'news item')} with a note.`,
    `Unusual buying before ${result.buying.count}, unusual selling before ${result.selling.count}, nothing unusual ${result.nothing}, too little data to rate ${result.unrated}.`,
    ...(medians.length > 0
      ? [`Median price change in ${horizonWords(afterHorizonSec)} after: ${medians.join(', ')}.`]
      : []),
  ].join(' ');
}
