import { describe, expect, it } from 'vitest';
import { bandLine, populationLine } from './grade-card.ts';

describe('the first card of the track record', () => {
  it.each([
    [
      'a store with earlier versions',
      62,
      15,
      51,
      '15 notes of this version graded, 62 including earlier versions.',
    ],
    [
      'one note of this version',
      3,
      1,
      4,
      '1 note of this version graded, 3 including earlier versions.',
    ],
    ['no earlier version', 15, 15, 51, '15 graded notes.'],
    ['one graded note', 1, 1, 2, '1 graded note.'],
    ['no note of this version (a clean demo store)', 5, 0, 0, '5 graded notes.'],
  ])('counts %s', (_, all, ofVersion, notes, line) => {
    expect(populationLine({ graded: all }, { graded: ofVersion, notes })).toBe(line);
  });

  it('shows the size band only from the number of graded notes that the hit rate needs', () => {
    expect(bandLine({ graded: 1, bandRate: 1 }, 10)).toBeUndefined();
    expect(bandLine({ graded: 0, bandRate: null }, 10)).toBeUndefined();
    expect(bandLine({ graded: 62, bandRate: 0.48 }, 10)).toBe('The size band was right in 48%.');
  });
});
