import { describe, expect, it } from 'vitest';
import { earlyEmpty } from './text.ts';

describe('the reason the Early buyers are active page holds no note', () => {
  it.each([
    [{ watched: 0, demo: false }, /A wallet is watched after it is among the largest buyers/],
    [{ watched: 0, demo: true }, /Demo mode reads recorded data/],
    [{ watched: 2, demo: false }, /No watched wallet bought/],
  ])('says it for %j', (state, reason) => {
    expect(earlyEmpty(state)).toMatch(reason);
  });
});
