import { describe, expect, it } from 'vitest';
import type { Ranked } from '../analysis/rank.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { resultAcross, resultRange, resultText } from './who-knew-result.ts';

type Entry = Ranked<Pick<WhoKnewNote, 'id' | 'news'>>;

const entry = (id: string, publishedAt: string, label: Entry['label'], changePct?: number): Entry =>
  ({
    note: { id, news: { publishedAt } },
    label,
    ...(changePct !== undefined && { changePct }),
    flow: 0,
    score: 0,
    unusual: label === 'unusual-buying' || label === 'unusual-selling',
    priceMove: false,
  }) as Entry;

const fixed: Entry[] = [
  entry('b1', '2026-11-13T10:00:00Z', 'unusual-buying', 5),
  entry('b2', '2026-11-20T10:00:00Z', 'unusual-buying', -1),
  entry('b3', '2026-12-01T10:00:00Z', 'unusual-buying', 2.1),
  entry('b4', '2026-12-02T10:00:00Z', 'unusual-buying'),
  entry('s1', '2026-12-03T10:00:00Z', 'unusual-selling', -3.4),
  entry('s2', '2026-12-04T10:00:00Z', 'unusual-selling', -8),
  entry('n1', '2026-12-05T10:00:00Z', 'nothing-unusual', 0.5),
  entry('t1', '2026-12-06T10:00:00Z', 'not-enough-data', 1),
  entry('t2', '2026-12-12T10:00:00Z', undefined),
];

describe('the result across all Who knew notes', () => {
  it('counts the notes by verdict and takes the median price after as one stored figure', () => {
    const result = resultAcross(fixed);
    expect(result).toEqual({
      from: '2026-11-13T10:00:00Z',
      to: '2026-12-12T10:00:00Z',
      notes: 9,
      buying: { count: 4, median: { changePct: 2.1, noteId: 'b3' } },
      selling: { count: 2, median: { changePct: -8, noteId: 's2' } },
      nothing: 1,
      unrated: 2,
    });
    expect(resultRange(result)).toBe('13 Nov to 12 Dec 2026');
    expect(resultText(result, 3_600)).toBe(
      'News from 13 Nov to 12 Dec 2026: 9 news items with a note. Unusual buying before 4, unusual selling before 2, nothing unusual 1, too little data to rate 2. Median price change in the hour after: +2.10% after unusual buying, −8.00% after unusual selling.',
    );
  });

  it('says so when no note is stored', () => {
    expect(resultText(resultAcross([]), 3_600)).toBe('No Who knew note is stored yet.');
  });
});
