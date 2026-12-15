import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { numberEvidence } from '../../evidence/collect/draft.ts';
import { NO_BOT_RULES, series, T, trade, WINDOW_SEC } from '../../testing/prenews.ts';
import { poolFlowItems } from './evidence.ts';

const config = loadConfig({});
const ctx = {
  poolPageUrl: 'https://www.geckoterminal.com/solana/pools/pool',
  explorer: {
    url: config.solana.explorerUrl,
    accountPath: config.solana.explorerAccountPath,
    txPath: config.solana.explorerTxPath,
  },
  analysis: { windowSec: WINDOW_SEC, topBuyers: 1, minBuyUsd: 0, ...NO_BOT_RULES },
  againstMinUsd: 1_000,
  fetchedAt: new Date(T + 60_000).toISOString(),
};
const strict = (message: string) => {
  throw new Error(message);
};
const build = (s: Parameters<typeof poolFlowItems>[0]) =>
  numberEvidence(poolFlowItems(s, T, ctx), strict);

const SCOPE = 'all trades of the pool';

describe('poolFlowItems', () => {
  const complete = series(
    [trade(30, { wallet: 'BuyerWallet', usd: 77, txHash: 'BuyerTx' })],
    2 * WINDOW_SEC,
  );
  const items = build(complete);

  it('links each wallet and transaction to the explorer as a Solana source, and the figures to the pool page', () => {
    const wallet = items.find((i) => i.value === 'BuyerWallet');
    const tx = items.find((i) => i.value === 'BuyerTx');
    const amount = items.find((i) => i.label.includes('amount bought'));
    expect(wallet?.source).toMatchObject({
      provider: 'solana',
      url: 'https://solscan.io/account/BuyerWallet',
    });
    expect(tx?.source).toMatchObject({ provider: 'solana', url: 'https://solscan.io/tx/BuyerTx' });
    expect(amount).toMatchObject({ value: 77, unit: 'usd' });
    expect(amount?.source).toMatchObject({
      provider: 'coingecko',
      url: ctx.poolPageUrl,
      endpoint: complete.endpoint,
      fetchedAt: ctx.fetchedAt,
    });
  });

  it('states the covered range and whether the data reaches the window and the baseline', () => {
    const value = (label: string) => items.find((i) => i.label === `${label} (${SCOPE})`)?.value;
    expect(value('Data covers the whole window')).toBe('yes');
    expect(value('Data covers the whole baseline')).toBe('yes');
    expect(value('First trade used')).toBe(new Date(T - 30_000).toISOString());
  });

  it('leaves the label plain when the data covers the period', () => {
    const figures = items.filter((i) => /volume|buyer/.test(i.label));
    expect(figures.length).toBeGreaterThan(0);
    expect(figures.some((i) => i.label.includes('partial'))).toBe(false);
  });

  it('marks every figure and buyer of a period the data does not cover as partial, with the range', () => {
    const cut = build(series([trade(40, { usd: 5000 })], 100));
    const range = `${new Date(T - 100_000).toISOString()} to ${new Date(T).toISOString()}`;
    const figures = cut.filter((i) =>
      /^(Buy volume|Sell volume|Number of|Largest buyer)/.test(i.label),
    );
    expect(figures.length).toBeGreaterThan(0);
    for (const item of figures) {
      expect(item.label, item.label).toContain(`partial: data from ${range}`);
    }
  });
});
