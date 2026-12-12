import { describe, expect, it } from 'vitest';
import { usualChangePct } from './usual-range.ts';

const HOUR = 3600;
/** Hour candles from a list of closes: each opens where the one before closed. */
function candles(closes: number[], start = 100) {
  let open = start;
  return closes.map((close, index) => {
    const candle = [index * HOUR, open, Math.max(open, close), Math.min(open, close), close, 1];
    open = close;
    return candle;
  });
}

describe('usualChangePct', () => {
  it('is the median absolute change over the window, taken at every hour, whatever the order of the candles', () => {
    // Alternating +2% and -2%: every 1 hour change is about 2%, every 2 hour change about 0.
    const closes = Array.from({ length: 48 }, (_, i) => (i % 2 === 0 ? 102 : 100));
    const list = candles(closes);
    expect(usualChangePct(list, 1)).toBeCloseTo(1.96, 1);
    expect(usualChangePct([...list].reverse(), 1)).toBeCloseTo(1.96, 1);
    expect(usualChangePct(list, 2)).toBeLessThan(0.1);
  });

  it('says nothing for a pool too young to have a usual range', () => {
    expect(usualChangePct(candles([101, 102, 103]), 1)).toBeUndefined();
  });
});
