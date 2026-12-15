import { describe, expect, it } from 'vitest';
import { priceAt } from '../../grade/grading/grade.ts';
import { candlesFrom, STEP_SEC } from '../../testing/backtest.ts';
import { buildSeries } from '../replay/series.ts';
import { gradedPrice } from './label.ts';

/** A fixed pseudo-random run, so the test is the same on every machine. */
function lcg(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

describe('the price of the label', () => {
  it('is the price the grader reads, gaps and stale candles included', () => {
    const random = lcg(7);
    const closes = Array.from({ length: 400 }, () => (random() < 0.3 ? null : 1 + random()));
    const candles = candlesFrom(1_800_000_000, closes);
    const series = buildSeries(candles, STEP_SEC, false);
    if (!series) throw new Error('no series');
    const maxCandleAgeSec = 900;
    for (let at = 1_800_000_000 - 600; at < 1_800_000_000 + 400 * STEP_SEC + 1_200; at += 97) {
      const expected = priceAt(candles, at, { candleSec: STEP_SEC, maxCandleAgeSec });
      const got = gradedPrice(series, at, maxCandleAgeSec);
      if (expected.ok) expect(got).toEqual({ usd: expected.price.usd });
      else expect(got).toEqual({ reason: expected.reason });
    }
  });
});
