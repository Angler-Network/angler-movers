import { describe, expect, it } from 'vitest';
import { type Candle, priceAt, splitMove } from './split.ts';

const MIN = 60_000;
const T0 = Date.parse('2026-12-12T12:00:00Z');
/** One-minute candles from T0 with these closes. */
const minutes = (...closes: number[]): Candle[] =>
  closes.map((close, i) => ({ at: T0 + i * MIN, close }));
const at = (minute: number) => T0 + minute * MIN;
const base = { candleMs: MIN, flatPct: 1 };

describe('the price at an instant', () => {
  it('is the close of the last candle that had ended by then, never one still open', () => {
    const candles = minutes(10, 11, 12);
    expect(priceAt(candles, MIN, at(2))).toEqual({ usd: 11, at: at(2) });
    // 30 s into the third minute: that candle is still open.
    expect(priceAt(candles, MIN, at(2) + 30_000)).toEqual({ usd: 11, at: at(2) });
    expect(priceAt(candles, MIN, at(0))).toBeUndefined();
  });

  it('skips a minute with no candle and keeps the last close before it', () => {
    const candles = [
      { at: at(0), close: 10 },
      { at: at(3), close: 14 },
    ];
    expect(priceAt(candles, MIN, at(3))).toEqual({ usd: 10, at: at(1) });
  });
});

describe('the share of a move before and after the news', () => {
  it('splits a rise at the close before the publication', () => {
    // From 10 at the start to 20 at the end; 16.2 when the news came out: 62% before, 38% after.
    const split = splitMove({
      ...base,
      candles: minutes(10, 12, 14, 16.2, 18, 20),
      from: at(1),
      to: at(6),
      publishedAt: at(4) + 20_000,
    });
    expect(split).toMatchObject({
      kind: 'split',
      start: { usd: 10, at: at(1) },
      published: { usd: 16.2, at: at(4) },
      end: { usd: 20, at: at(6) },
      changePct: 100,
    });
    if (split.kind !== 'split') throw new Error('expected a split');
    expect(split.before).toBeCloseTo(0.62, 10);
    expect(split.after).toBeCloseTo(0.38, 10);
  });

  it('splits a drop the same way', () => {
    const split = splitMove({
      ...base,
      candles: minutes(100, 90, 70, 60),
      from: at(1),
      to: at(4),
      publishedAt: at(3),
    });
    if (split.kind !== 'split') throw new Error('expected a split');
    expect(split.changePct).toBe(-40);
    expect(split.before).toBeCloseTo(0.75, 10);
  });

  it('gives a share above 100% when the price went past the end before the news, then turned back', () => {
    const split = splitMove({
      ...base,
      candles: minutes(10, 25, 20),
      from: at(1),
      to: at(3),
      publishedAt: at(2),
    });
    if (split.kind !== 'split') throw new Error('expected a split');
    expect(split.before).toBeCloseTo(1.5, 10);
    expect(split.after).toBeCloseTo(-0.5, 10);
  });

  it('puts the whole move after news published before it started, and before news published after it ended', () => {
    const input = { ...base, candles: minutes(10, 12, 15), from: at(1), to: at(3) };
    expect(splitMove({ ...input, publishedAt: at(0) })).toMatchObject({
      kind: 'split',
      before: 0,
      after: 1,
      outside: 'before-start',
    });
    expect(splitMove({ ...input, publishedAt: at(9) })).toMatchObject({
      kind: 'split',
      before: 1,
      after: 0,
      outside: 'after-end',
    });
  });

  it('calls a move under the flat rule flat and does not split it', () => {
    const split = splitMove({
      ...base,
      candles: minutes(100, 100.4, 100.5),
      from: at(1),
      to: at(3),
      publishedAt: at(2),
    });
    expect(split).toMatchObject({ kind: 'flat' });
  });

  it('starts at the first close inside the move when the pool had no trade before it', () => {
    const split = splitMove({
      ...base,
      candles: [
        { at: at(2), close: 10 },
        { at: at(3), close: 15 },
        { at: at(5), close: 20 },
      ],
      from: at(1) + 14_000,
      to: at(7),
      publishedAt: at(4),
    });
    expect(split).toMatchObject({
      kind: 'split',
      start: { usd: 10, at: at(3) },
      published: { usd: 15, at: at(4) },
      end: { usd: 20, at: at(6) },
    });
    if (split.kind !== 'split') throw new Error('expected a split');
    expect(split.before).toBeCloseTo(0.5, 10);
  });

  it('says why when the candles do not hold the move', () => {
    expect(
      splitMove({ ...base, candles: [], from: at(1), to: at(3), publishedAt: at(2) }).kind,
    ).toBe('none');
    expect(
      splitMove({ ...base, candles: minutes(10), from: at(1), to: at(1), publishedAt: at(1) }).kind,
    ).toBe('none');
  });
});
