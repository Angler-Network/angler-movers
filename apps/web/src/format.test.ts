import { changeDirection, signedPct } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { pctDirection, sentenceCase, signedPctText } from './format.ts';

describe('the signed percent of the browser', () => {
  const CASES = [
    6.574, -6.574, 0, -0.004, 0.004, -0.005, 0.005, 120.5, -99.999, -99.996, -99.99996, -100, 57.5,
    1_468_787.66,
  ];

  it.each(CASES)('is the same text as the core one for %d', (pct) => {
    expect(signedPctText(pct)).toBe(signedPct(pct));
  });

  it.each(CASES)('has the same direction as the core one for %d', (pct) => {
    expect(pctDirection(pct)).toBe(changeDirection(pct));
  });

  it('keeps the trailing zero and groups the thousands', () => {
    expect(signedPctText(57.5)).toBe('+57.50%');
    expect(signedPctText(1_468_787.66)).toBe('+1,468,787.66%');
  });
});

// The sold line of a wallet event put its full stop alone on the next line on a phone.
describe('a sentence that starts with a shared phrase', () => {
  it('gets its first letter in upper case as text, not as a style', () => {
    expect(sentenceCase('the same wallet made no sell in the window')).toBe(
      'The same wallet made no sell in the window',
    );
    expect(sentenceCase('')).toBe('');
  });
});
