import { describe, expect, it } from 'vitest';
import type { Trade } from '../../trades-before-news/index.ts';
import { storedTrades } from './stored-trades.ts';

const trade = (at: number, usd: number, anomalous = false): Trade => ({
  id: `${at}`,
  txHash: `tx${at}`,
  at,
  kind: 'buy',
  usd,
  wallet: 'w',
  anomalous,
});

describe('storedTrades', () => {
  const trades = [
    trade(1, 5),
    trade(2, 50),
    trade(3, 1),
    trade(4, 20),
    trade(5, 99, true),
    trade(9, 7),
  ];

  it('keeps the trades of the range, without the anomalous ones', () => {
    const kept = storedTrades(trades, 1, 6, 10);
    expect(kept.trades.map((t) => t.at)).toEqual([1, 2, 3, 4]);
    expect(kept.cut).toBeUndefined();
  });

  it('keeps the largest trades in time order and says it cut the rest', () => {
    const kept = storedTrades(trades, 1, 6, 2);
    expect(kept.trades.map((t) => t.usd)).toEqual([50, 20]);
    expect(kept.cut).toBe(true);
  });
});
