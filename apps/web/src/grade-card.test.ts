import { describe, expect, it } from 'vitest';
import {
  bandLine,
  baselineLine,
  beatText,
  callCount,
  callText,
  directionNeverLine,
  directionRule,
  directionWithheldLine,
  dropLine,
  gradesTableLine,
  headlineLine,
  hiddenLine,
  liveWindowLine,
  populationLine,
  sampleText,
  shareText,
} from './grade-card.ts';

describe('the first card of the track record', () => {
  it.each([
    [
      'a store with earlier versions',
      62,
      15,
      51,
      '15 notes graded under the current rules, 62 including notes under older rules.',
    ],
    [
      'one note of this version',
      3,
      1,
      4,
      '1 note graded under the current rules, 3 including notes under older rules.',
    ],
    ['no earlier version', 15, 15, 51, '15 graded notes.'],
    ['one graded note', 1, 1, 2, '1 graded note.'],
    ['no note of this version (a clean demo store)', 5, 0, 0, '5 graded notes.'],
  ])('counts %s', (_, all, ofVersion, notes, line) => {
    expect(populationLine({ graded: all }, { graded: ofVersion, notes })).toBe(line);
  });

  it.each([
    [
      'every graded note',
      64,
      64,
      'All 64 graded notes were written under older rules. Their text is hidden and their grades still count in the hit rate. A note under the current rules counts once it is graded.',
    ],
    [
      'some graded notes',
      20,
      12,
      '12 of the 20 graded notes were written under older rules. Their text is hidden and their grades still count in the hit rate.',
    ],
    [
      'one of several',
      5,
      1,
      '1 of the 5 graded notes was written under older rules. Their text is hidden and their grades still count in the hit rate.',
    ],
    ['none', 15, 0, undefined],
  ])('says up front how many graded notes are hidden: %s', (_, graded, hidden, line) => {
    expect(hiddenLine(graded, hidden)).toBe(line);
  });

  it('shows the size band only from the number of graded notes that the hit rate needs', () => {
    expect(bandLine({ graded: 1, bandRate: 1 }, 10)).toBeUndefined();
    expect(bandLine({ graded: 0, bandRate: null }, 10)).toBeUndefined();
    expect(bandLine({ graded: 62, bandRate: 0.48 }, 10)).toBe('The size band was right in 48.00%.');
  });
});

describe('the held-out headline', () => {
  it.each([
    ['no call tested', undefined, 'No call has been tested on moves the model had not seen yet.'],
    [
      'a call above its baselines',
      { kind: 'size', rate: 0.66, gain: 0.18 },
      'The call that gains most over the best simple guess is size: right in 66.00% of its calls, 18.00 points above the best simple guess.',
    ],
    [
      'a best call that still does not beat its baselines',
      { kind: 'risk', rate: 0.9, gain: -0.04 },
      'No call beats the best simple guess. The best is risk: right in 90.00% of its calls, 4.00 points below the best simple guess.',
    ],
  ] as const)('says %s plainly', (_, report, line) => {
    expect(headlineLine(report)).toBe(line);
  });
});

describe('what the page says of the direction', () => {
  it('follows the threshold of the model file: never stated with none, the probability with one', () => {
    expect(directionRule(null)).toMatch(
      /so no direction is stated and every note says it is unclear/,
    );
    expect(directionNeverLine(null)).toMatch(/^Never stated\./);
    expect(directionRule(0.8)).toBe(
      'The direction is stated when the model gives continuing or turning a probability of at least 80%.',
    );
    expect(directionNeverLine(0.8)).toBeUndefined();
  });
});

describe('the live record of the calls', () => {
  it.each([
    ['size', 570, '570 calls'],
    ['risk', 1, '1 call'],
    ['direction', 0, '0 stated calls'],
    ['direction', 3, '3 stated calls'],
  ] as const)('says "stated" for the direction alone: %s %i', (kind, count, line) => {
    expect(callCount(kind, count)).toBe(line);
  });

  it.each([
    [
      2,
      'The simple guesses are not shown: 2 moves counted is too small a sample for them to mean anything.',
    ],
    [
      989,
      'Simple guesses to beat: always the most common answer of the earlier moves, 29.90%; always the most common answer of these moves, 46.30%; a coin flip, 33.33%. The gain is measured against the best of them. Moves counted: 989.',
    ],
  ])('shows the baselines only from the moves a rate needs: %i moves', (n, line) => {
    const shares = { trainMajority: 0.299, heldOutMajority: 0.463, coinFlip: 1 / 3 };
    expect(baselineLine({ n, ...shares }, 10)).toBe(line);
  });
});

describe('the tiles of the track record', () => {
  it('says plainly that the direction is not published, with the held-out count', () => {
    expect(directionWithheldLine({ moves: 989, stated: 0 })).toBe(
      'Direction is not published. In the held-out backtest no confidence chosen on the earlier moves made it beat the simple guesses, so the model stated a direction on 0 of 989 moves, and every note says the direction is unclear.',
    );
  });

  it('gives a share with two decimals and the gap to the best simple guess with the true minus', () => {
    expect(shareText(0.5763397)).toBe('57.63%');
    expect(beatText(0.1132457)).toBe('beats it, +11.32\u00a0pts');
    expect(beatText(-0.25)).toBe('does not beat it, \u221225.00\u00a0pts');
    expect(beatText(0.00001)).toBe('level with it, 0.00\u00a0pts');
  });

  it('counts held-out moves, live graded notes and stated directions', () => {
    expect(sampleText('size', false, 989)).toBe('989 moves');
    expect(sampleText('risk', true, 1)).toBe('1 graded note');
    expect(sampleText('direction', true, 4)).toBe('4 stated calls');
  });
});

describe('the threshold of a sharp drop', () => {
  it('names the fall a risk call is judged by, from the edge it is given', () => {
    expect(callText('risk', 'no_crash', 28.79)).toBe('no drop of 28.79% or more');
    expect(callText('risk', 'crash', 28.79)).toBe('a drop of 28.79% or more');
    expect(callText('size', 'large', 28.79)).toBe('large move');
    expect(dropLine(28.79)).toBe(
      'A sharp drop is a lowest price of the hour 28.79% or more under the price of the note.',
    );
  });
});

describe('the sample and the window of the graded notes', () => {
  const graded = (notedAt: string) => ({ notedAt, outcome: { status: 'graded' } }) as const;
  const ungraded = (notedAt: string) =>
    ({ notedAt, outcome: { status: 'ungraded', reason: 'end_too_old' } }) as const;

  it('counts the notes that could not be graded apart from the graded ones', () => {
    const grades = [graded('2026-12-13T22:10:00Z'), ungraded('2026-12-13T21:00:00Z')];
    expect(gradesTableLine(grades)).toBe('2 notes, 1 graded, newest first');
  });

  it('gives the window the live graded notes were written in, and nothing with none', () => {
    const grades = [
      graded('2026-12-13T22:10:00Z'),
      ungraded('2026-12-01T09:00:00Z'),
      graded('2026-12-09T08:00:00Z'),
    ];
    expect(liveWindowLine(grades)).toBe(
      'The live graded notes were written from 9 Dec 2026, 08:00 UTC to 13 Dec 2026, 22:10 UTC.',
    );
    expect(liveWindowLine([ungraded('2026-12-01T09:00:00Z')])).toBeUndefined();
  });
});
