import { describe, expect, it } from 'vitest';
import { gradeReaction, priceAt } from './grade.ts';
import { around, candle, candleSec, expectation, NOTED_SEC, settings } from './testing.ts';

const READY = new Date((NOTED_SEC + settings.delaySec + settings.settleSec) * 1000);

describe('gradeReaction', () => {
  it('hits the direction and the band when the price moves as expected', () => {
    const graded = gradeReaction(expectation(), around(100, 102), READY, settings);
    expect(graded).toMatchObject({
      status: 'graded',
      directionHit: true,
      bandHit: true,
      realizedDirection: 'up',
      realizedBand: 'small',
    });
    if (graded.status === 'graded') expect(graded.returnPct).toBeCloseTo(2);
  });

  it('misses the direction when the price goes the other way', () => {
    const graded = gradeReaction(expectation(), around(100, 98), READY, settings);
    expect(graded).toMatchObject({ directionHit: false, realizedDirection: 'down' });
  });

  it('hits the direction and misses the band when the move is larger than expected', () => {
    const graded = gradeReaction(expectation(), around(100, 110), READY, settings);
    expect(graded).toMatchObject({ directionHit: true, bandHit: false, realizedBand: 'large' });
  });

  it('puts a move of exactly the flat edge in the small band and just under it in the flat band', () => {
    const flat = expectation({ direction: 'flat', band: 'flat' });
    const atEdge = gradeReaction(flat, around(100, 100.5), READY, settings);
    const below = gradeReaction(flat, around(100, 100.49), READY, settings);
    expect(atEdge).toMatchObject({ realizedBand: 'small', directionHit: false });
    expect(below).toMatchObject({
      realizedBand: 'flat',
      realizedDirection: 'flat',
      directionHit: true,
    });
  });

  it('puts a move of exactly the large edge in the large band, in either direction', () => {
    expect(gradeReaction(expectation(), around(100, 103), READY, settings)).toMatchObject({
      realizedBand: 'large',
    });
    expect(gradeReaction(expectation(), around(100, 97), READY, settings)).toMatchObject({
      realizedBand: 'large',
      realizedDirection: 'down',
    });
  });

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
