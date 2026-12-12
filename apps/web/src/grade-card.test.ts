import { describe, expect, it } from 'vitest';
import {
  bandLine,
  baselineLine,
  callCount,
  callText,
  directionLine,
  directionNeverLine,
  directionRule,
  dropLine,
  headlineLine,
  hiddenLine,
  populationLine,
} from './grade-card.ts';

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

  it.each([
    [
      'every graded note',
      64,
      64,
      'All 64 graded notes come from an earlier version of the agent. Their text is hidden and their grades still count in the hit rate. A note of the current version counts once it is graded.',
    ],
    [
      'some graded notes',
      20,
      12,
      '12 of the 20 graded notes come from an earlier version of the agent. Their text is hidden and their grades still count in the hit rate.',
    ],
    [
      'one of several',
      5,
      1,
      '1 of the 5 graded notes comes from an earlier version of the agent. Their text is hidden and their grades still count in the hit rate.',
    ],
    ['none', 15, 0, undefined],
  ])('says up front how many graded notes are hidden: %s', (_, graded, hidden, line) => {
    expect(hiddenLine(graded, hidden)).toBe(line);
  });

  it('shows the size band only from the number of graded notes that the hit rate needs', () => {
    expect(bandLine({ graded: 1, bandRate: 1 }, 10)).toBeUndefined();
    expect(bandLine({ graded: 0, bandRate: null }, 10)).toBeUndefined();
    expect(bandLine({ graded: 62, bandRate: 0.48 }, 10)).toBe('The size band was right in 48%.');
  });
});

describe('the held-out headline', () => {
  it.each([
    ['no call tested', undefined, 'No call has been tested on moves the model had not seen yet.'],
    [
      'a call above its baselines',
      { kind: 'size', rate: 0.66, gain: 0.18 },
      'The call that gains most over the best simple guess is size: right in 66% of its calls, 18 points above the best simple guess.',
    ],
    [
      'a best call that still does not beat its baselines',
      { kind: 'risk', rate: 0.9, gain: -0.04 },
      'No call beats the best simple guess. The best is risk: right in 90% of its calls, 4 points below the best simple guess.',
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
      'Simple guesses to beat: always the most common answer of the earlier moves, 30%; always the most common answer of these moves, 46%; a coin flip, 33%. The gain is measured against the best of them. Moves counted: 989.',
    ],
  ])('shows the baselines only from the moves a rate needs: %i moves', (n, line) => {
    const shares = { trainMajority: 0.299, heldOutMajority: 0.463, coinFlip: 1 / 3 };
    expect(baselineLine({ n, ...shares }, 10)).toBe(line);
  });
});

describe('the direction line of the track record', () => {
  it.each([
    [
      'no threshold beat the baselines',
      { rate: null, gain: null },
      null,
      'Direction: not stated. It did not beat chance.',
    ],
    [
      'a stated direction that beats its baseline',
      { rate: 0.62, gain: 0.07 },
      0.7,
      'Direction: right in 62% of the calls it stated, 7 points above the best simple guess.',
    ],
  ])('says it for %s', (_, report, threshold, line) => {
    expect(directionLine(report, threshold)).toBe(line);
  });
});

describe('the threshold of a sharp drop', () => {
  it('names the fall a risk call is judged by, from the edge it is given', () => {
    expect(callText('risk', 'no_crash', 28.79)).toBe('no drop of 28.8% or more');
    expect(callText('risk', 'crash', 28.79)).toBe('a drop of 28.8% or more');
    expect(callText('size', 'large', 28.79)).toBe('large move');
    expect(dropLine(28.79)).toBe(
      'A sharp drop is a lowest price of the hour 28.8% or more under the price of the note.',
    );
  });
});
