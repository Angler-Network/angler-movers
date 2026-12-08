import { describe, expect, it } from 'vitest';
import type { BufferState } from '../prenews/index.ts';
import { SEC, T } from '../prenews/testing.ts';
import { isSignal, watchedBuys } from './signal.ts';

const settings = { lookbackMs: 600 * SEC, minBuyUsd: 100 };
const NOW = T;
const WATCHED = new Set(['Watched']);

const buy = (at: number, over: Record<string, unknown> = {}) => ({
  id: `id${at}`,
  txHash: `tx${at}`,
  at,
  kind: 'buy' as const,
  usd: 500,
  wallet: 'Watched',
  anomalous: false,
  ...over,
});

const buffer = (
  trades: ReturnType<typeof buy>[],
  { from = NOW - 3_600 * SEC, to = NOW, large = false } = {},
): BufferState => {
  const series = { trades, from, to, endpoint: '/trades' };
  return { pools: { P: { mint: 'M', ...(large ? { large: series } : { all: series }) } } };
};

const bought = (state: BufferState) => watchedBuys(state, WATCHED, NOW, settings);

describe('watchedBuys', () => {
  const start = NOW - 600 * SEC;
  it.each([
    ['at the start of the window', buy(start), 1],
    ['a moment before the window', buy(start - 1), 0],
    ['at the end of the buffered range', buy(NOW), 1],
    ['after the buffered range', buy(NOW + 1), 0],
    ['a sell', buy(NOW - SEC, { kind: 'sell' }), 0],
    ['below the minimum', buy(NOW - SEC, { usd: 99.99 }), 0],
    ['an anomalous trade', buy(NOW - SEC, { anomalous: true }), 0],
    ['a trade with no wallet', buy(NOW - SEC, { wallet: null }), 0],
    ['a wallet that is not watched', buy(NOW - SEC, { wallet: 'Other' }), 0],
  ])('%s', (_name, trade, expected) => {
    expect(bought(buffer([trade])).flatMap((c) => c.buys)).toHaveLength(expected);
  });

  it('reads nothing of a pool the buffer does not hold', () => {
    expect(bought({ pools: {} })).toEqual([]);
  });

  it('reads nothing of a pool whose buffered range ended before the window', () => {
    const old = buffer([buy(start - 5 * SEC)], { to: start - SEC });
    expect(bought(old)).toEqual([]);
  });

  it('says whether the buffer reaches the start of the window, and when it holds only large trades', () => {
    const [short] = bought(buffer([buy(NOW - SEC)], { from: NOW - 60 * SEC }));
    expect(short?.reads[0]).toMatchObject({
      covered: false,
      from: NOW - 60 * SEC,
      largeOnly: false,
    });
    const [whole] = bought(buffer([buy(NOW - SEC)], { large: true }));
    expect(whole?.reads[0]).toMatchObject({ covered: true, from: start, largeOnly: true });
  });
});

describe('isSignal', () => {
  const [candidate] = bought(buffer([buy(NOW - SEC)]));
  it.each([
    ['the feed was read and holds no item', { read: true, items: 0 } as const, true],
    ['the feed holds an item', { read: true, items: 1 } as const, false],
    ['the feed was not read', { read: false } as const, false],
  ])('%s', (_name, check, expected) => {
    expect(candidate && isSignal(candidate, check)).toBe(expected);
  });
});
