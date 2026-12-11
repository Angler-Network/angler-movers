import type { StoredTrade, WhoKnewNote } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { figureDetails } from './figure-details.ts';

const T0 = Date.UTC(2026, 11, 11, 12, 55);
const trade = (
  min: number,
  kind: StoredTrade['kind'],
  usd: number,
  wallet: string,
  tx: string,
) => ({
  at: T0 + min * 60_000,
  kind,
  usd,
  wallet,
  tx,
});
const trades = [
  trade(1, 'buy', 100, 'WalletA', 'tx1'),
  trade(2, 'buy', 50, 'WalletA', 'tx2'),
  trade(3, 'sell', 30, 'WalletA', 'tx3'),
  trade(4, 'buy', 70, 'WalletB', 'tx4'),
  trade(20, 'sell', 999, 'WalletC', 'late'),
];
const item = (id: string, value: string | number, unit = 'usd') => ({
  id,
  kind: 'trades',
  label: `label ${id}`,
  value,
  unit,
  source: {
    provider: 'coingecko',
    url: 'https://example.com/page',
    endpoint: '/onchain/trades',
    fetchedAt: '2026-12-11T13:00:00.000Z',
  },
});
const note = {
  evidence: [
    item(
      'e1',
      `${new Date(T0).toISOString()} to ${new Date(T0 + 15 * 60_000).toISOString()}`,
      'period',
    ),
    item('e2', 220),
    item('e3', 3, 'count'),
    item('e4', 30),
    item('e5', 'WalletA', 'address'),
    item('e6', 150),
    item('e7', 'tx1', 'address'),
    item('e8', 100),
    item('e9', 30),
    item('e10', 1, 'count'),
  ],
  summary: [
    {
      pool: 'e0',
      series: 'all',
      empty: false,
      window: 'e1',
      buyUsd: 'e2',
      buyCount: 'e3',
      sellUsd: 'e4',
      buyers: [{ wallet: 'e5', usd: 'e6', tx: 'e7', txUsd: 'e8', soldUsd: 'e9', soldCount: 'e10' }],
    },
  ],
  trades: [{ pool: 'e0', trades }],
} as unknown as WhoKnewNote;
const config = {
  solana: {
    explorerUrl: 'https://solscan.io',
    explorerTxPath: '/tx/',
    explorerAccountPath: '/account/',
  },
};

const sum = (set: string | undefined, details: ReturnType<typeof figureDetails>) =>
  (details.sets[set ?? ''] ?? []).reduce((total, t) => total + t.usd, 0);

describe('figureDetails', () => {
  const details = figureDetails(note, config as never);

  it('lists, for each sum of the window, the transactions that add up to its value, and none from outside the window', () => {
    for (const [id, value] of [
      ['e2', 220],
      ['e4', 30],
      ['e6', 150],
      ['e9', 30],
    ] as const) {
      expect(sum(details.figures[id]?.set, details), id).toBe(value);
    }
    expect(details.sets[details.figures.e3?.set ?? '']).toHaveLength(3);
    expect(
      Object.values(details.sets)
        .flat()
        .some((t) => t.tx === 'late'),
    ).toBe(false);
  });

  it('ties a largest transaction to that one transaction', () => {
    expect(details.sets[details.figures.e8?.set ?? '']?.map((t) => t.tx)).toEqual(['tx1']);
  });

  it('keeps the value and the API call of a figure that is not a sum of trades', () => {
    expect(details.figures.e5).toMatchObject({
      endpoint: '/onchain/trades',
      value: expect.any(String),
    });
    expect(details.figures.e5?.set).toBeUndefined();
    expect(details.explorer.tx).toBe('https://solscan.io/tx/');
  });
});
