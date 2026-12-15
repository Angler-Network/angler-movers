import { describe, expect, it } from 'vitest';
import {
  around,
  callsExpectation,
  candle,
  candleSec,
  expectation,
  NOTED_SEC,
  settings,
} from '../../testing/grade.ts';
import { gradeReaction, priceAt, withoutPriceJump } from './grade.ts';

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

describe('gradeReaction of the three calls', () => {
  const driver = { feature: 'f', contribution: 1, evidence: ['e4'], phrase: '{e4}' };
  const calls = (overrides = {}) =>
    callsExpectation({
      size: { predicted: 'large', confidence: 0.7, drivers: [driver] },
      risk: { predicted: 'no_crash', confidence: 0.9, drivers: [] },
      direction: { call: 'continued', confidence: 0.8, drivers: [driver] },
      ...overrides,
    });

  it.each([
    // end price, extra candle inside the hour, realized size / risk / direction, hits of size / risk / direction
    ['a large rise that goes on', 105, [], 'large', 'no_crash', 'continued', true, true, true],
    ['a large fall against a rise', 96, [], 'large', 'no_crash', 'reversed', true, true, false],
    [
      'a dip past the crash size that recovers',
      101,
      [candle(600, 85)],
      'small',
      'crash',
      'continued',
      false,
      false,
      true,
    ],
    ['a flat hour', 100.2, [], 'flat', 'no_crash', 'flat', false, true, false],
  ] as const)(
    'judges each call on its own class: %s',
    (_, end, inside, size, risk, direction, sizeHit, riskHit, directionHit) => {
      const graded = gradeReaction(calls(), [...around(100, end), ...inside], READY, settings);
      expect(graded).toMatchObject({
        status: 'graded',
        calls: {
          size: { realized: size, hit: sizeHit },
          risk: { realized: risk, hit: riskHit },
          direction: { realized: direction, hit: directionHit },
        },
      });
    },
  );

  it('claims nothing for an unclear direction: no hit, no miss', () => {
    const unclear = calls({ direction: { call: 'unclear', confidence: 0.55, drivers: [] } });
    const graded = gradeReaction(unclear, around(100, 105), READY, settings);
    expect(graded).toMatchObject({ calls: { direction: { realized: 'continued' } } });
    expect(graded).not.toHaveProperty('calls.direction.hit');
  });

  it('grades a fall that goes on for a note that moved down, with the crash read from the lowest low', () => {
    const fell = calls({ moveDirection: 'down' });
    const graded = gradeReaction(fell, around(100, 85), READY, settings);
    expect(graded).toMatchObject({
      maxDropPct: -15,
      calls: { risk: { realized: 'crash' }, direction: { realized: 'continued' } },
    });
  });

  it('judges with the edges stored in the expectation, not the current config', () => {
    const wide = calls({ edges: { flatPct: 5, largePct: 9, crashPct: 10 } });
    expect(gradeReaction(wide, around(100, 105), READY, settings)).toMatchObject({
      calls: { size: { realized: 'small' } },
    });
  });
});

// A pool of a token that took the name Starknet: its price rose slowly for three hours, then one
// trade after its liquidity was pulled closed a candle at 799 times the price of the note.
const JUMP_START = 0.000001291;
const JUMP_END = 0.00103186;

describe('the price jump check', () => {
  const calls = () =>
    callsExpectation({ risk: { predicted: 'no_crash', confidence: 0.9, drivers: [] } });

  it('does not grade an hour that ends at 799 times its start, and keeps both prices', () => {
    const graded = gradeReaction(calls(), around(JUMP_START, JUMP_END), READY, settings);
    expect(graded).toMatchObject({
      status: 'ungraded',
      reason: 'price_jump',
      start: { usd: JUMP_START },
      end: { usd: JUMP_END },
    });
  });

  it('grades a fall of the same size: a token that loses its value is a real hour', () => {
    const graded = gradeReaction(calls(), around(JUMP_END, JUMP_START), READY, settings);
    expect(graded).toMatchObject({ status: 'graded', calls: { risk: { realized: 'crash' } } });
  });

  it('grades a rise just under the limit', () => {
    const graded = gradeReaction(calls(), around(1, settings.maxRiseTimes - 0.01), READY, settings);
    expect(graded).toMatchObject({ status: 'graded' });
  });

  it('marks a grade stored before the check when it is read', () => {
    const stored = gradeReaction(calls(), around(JUMP_START, JUMP_END), READY, {
      ...settings,
      maxRiseTimes: Number.POSITIVE_INFINITY,
    });
    expect(stored).toMatchObject({ status: 'graded' });
    if (stored.status === 'too_young') throw new Error('graded too early');
    expect(withoutPriceJump(stored, settings.maxRiseTimes)).toEqual({
      status: 'ungraded',
      reason: 'price_jump',
      start: expect.objectContaining({ usd: JUMP_START }),
      end: expect.objectContaining({ usd: JUMP_END }),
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
