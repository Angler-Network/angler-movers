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

const listed = (set: string | undefined, details: ReturnType<typeof figureDetails>) =>
  (details.sets[set ?? ''] ?? []).flatMap((index) => details.trades[index] ?? []);
const sum = (set: string | undefined, details: ReturnType<typeof figureDetails>) =>
  listed(set, details).reduce((total, t) => total + t.usd, 0);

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
    expect(listed(details.figures.e3?.set, details)).toHaveLength(3);
    const used = Object.values(details.sets)
      .flat()
      .map((index) => details.trades[index]?.tx);
    expect(used).not.toContain('late');
  });

  it('heads a sum with what it is and the period it covers, and says when the route was read in the site format', () => {
    expect(details.figures.e2?.heading).toMatch(
      /^Bought, \d+ \w+ 2026, \d\d:\d\d to \d\d:\d\d UTC$/,
    );
    expect(details.figures.e2?.read).toMatch(/^11 Dec 2026, \d\d:\d\d UTC$/);
    expect(details.figures.e5?.heading).toBeUndefined();
    expect(details.figures.e5?.what).toMatch(/keeps no list of the transactions/);
  });

  it('ties a largest transaction to that one transaction', () => {
    expect(listed(details.figures.e8?.set, details).map((t) => t.tx)).toEqual(['tx1']);
  });

  it('sends each trade once, and none for a pool whose trades were cut', () => {
    expect(details.trades).toHaveLength(trades.length);
    const cut = figureDetails(
      { ...note, trades: [{ pool: 'e0', trades, cut: true }] } as unknown as WhoKnewNote,
      config as never,
    );
    expect(cut.trades).toEqual([]);
    expect(cut.figures.e2?.set).toBeUndefined();
    expect(cut.figures.e2?.endpoint).toBe('/onchain/trades');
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
