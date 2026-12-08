import { describe, expect, it } from 'vitest';
import { gradeReaction, priceAt } from './grade.ts';
import { around, candle, candleSec, expectation, NOTED_SEC, settings } from './testing.ts';

const READY = new Date((NOTED_SEC + settings.delaySec + settings.settleSec) * 1000);

describe('gradeReaction', () => {
  it.each([
    // start, end, expected direction/band, realized direction/band, direction hit, band hit
    ['as expected', 100, 102, 'up', 'small', 'up', 'small', true, true],
    ['the other way', 100, 98, 'up', 'small', 'down', 'small', false, true],
    ['larger than expected', 100, 110, 'up', 'small', 'up', 'large', true, false],
    ['flat edge is small', 100, 100.5, 'flat', 'flat', 'up', 'small', false, false],
    ['just under the flat edge', 100, 100.49, 'flat', 'flat', 'flat', 'flat', true, true],
    ['large edge up', 100, 103, 'up', 'small', 'up', 'large', true, false],
    ['large edge down', 100, 97, 'up', 'small', 'down', 'large', false, false],
  ] as const)(
    'grades a move that is %s',
    (_, start, end, direction, band, realizedDirection, realizedBand, directionHit, bandHit) => {
      const graded = gradeReaction(
        expectation({ direction, band }),
        around(start, end),
        READY,
        settings,
      );
      expect(graded).toMatchObject({
        status: 'graded',
        realizedDirection,
        realizedBand,
        directionHit,
        bandHit,
      });
    },
  );

  it('judges with the edges stored in the expectation, not the current config', () => {
    const wide = expectation({
      thresholds: { ...expectation().thresholds, flatPct: 5, largePct: 9 },
    });
    expect(gradeReaction(wide, around(100, 102), READY, settings)).toMatchObject({
      realizedBand: 'flat',
    });
  });

  it('does not grade a note before its hour and the settle time are over', () => {
    const early = new Date(READY.getTime() - 1000);
    expect(gradeReaction(expectation(), around(100, 102), early, settings)).toMatchObject({
      status: 'too_young',
    });
  });

  it('is ungraded when no candle ended before the note', () => {
    const candles = [candle(settings.delaySec - candleSec, 102)];
    expect(gradeReaction(expectation(), candles, READY, settings)).toEqual({
      status: 'ungraded',
      reason: 'start_missing',
    });
  });

  it('is ungraded when the last candle before the end of the hour is older than the limit', () => {
    const candles = [candle(-candleSec, 100), candle(-candleSec, 100)];
    expect(gradeReaction(expectation(), candles, READY, settings)).toEqual({
      status: 'ungraded',
      reason: 'end_too_old',
    });
  });

  it('never fills a gap: a candle that ends after the hour is not a price for it', () => {
    const candles = [...around(100, 102).slice(0, 1), candle(settings.delaySec, 150)];
    expect(gradeReaction(expectation(), candles, READY, settings)).toMatchObject({
      status: 'ungraded',
    });
  });
});

describe('priceAt', () => {
  it('takes the close of the last candle that ended at or before the time', () => {
    const candles = [candle(-2 * candleSec, 1), candle(-candleSec, 2), candle(0, 3)];
    const found = priceAt(candles, NOTED_SEC, settings);
    expect(found).toMatchObject({ ok: true, price: { usd: 2 } });
  });

  it('accepts a candle that ended exactly the age limit before, and refuses one second older', () => {
    const edge = NOTED_SEC - settings.maxCandleAgeSec - candleSec;
    expect(priceAt([[edge, 1, 1, 1, 1, 1]], NOTED_SEC, settings).ok).toBe(true);
    expect(priceAt([[edge - 1, 1, 1, 1, 1, 1]], NOTED_SEC, settings)).toEqual({
      ok: false,
      reason: 'too_old',
    });
  });

  it('reports missing when there is no usable candle', () => {
    expect(priceAt([], NOTED_SEC, settings)).toEqual({ ok: false, reason: 'missing' });
    expect(priceAt([candle(-candleSec, 0)], NOTED_SEC, settings)).toEqual({
      ok: false,
      reason: 'missing',
    });
  });
});
