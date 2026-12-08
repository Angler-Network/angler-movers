import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { numberEvidence } from '../evidence/draft.ts';
import { evidenceSchema } from '../model.ts';
import { poolFlowItems } from './evidence.ts';
import { series, T, trade, WINDOW_SEC } from './testing.ts';

const config = loadConfig({});
const ctx = {
  poolPageUrl: 'https://www.geckoterminal.com/solana/pools/pool',
  explorer: {
    url: config.solana.explorerUrl,
    accountPath: config.solana.explorerAccountPath,
    txPath: config.solana.explorerTxPath,
  },
  analysis: { windowSec: WINDOW_SEC, topBuyers: 1 },
  largeTradeUsd: 1000,
};
const strict = (message: string) => {
  throw new Error(message);
};
const build = (buffer: Parameters<typeof poolFlowItems>[0]) =>
  numberEvidence(poolFlowItems(buffer, T, ctx), strict);

const ALL = 'all-trades series';
const LARGE = 'large-trades series, only trades above 1000 USD';

describe('poolFlowItems', () => {
  const buffer = {
    mint: 'mint',
    all: series([trade(30, { wallet: 'BuyerWallet', usd: 77, txHash: 'BuyerTx' })], 2 * WINDOW_SEC),
    large: series([trade(40, { usd: 5000 })], 100),
  };
  const items = build(buffer);

  it('gives every item a valid source, so no figure is unsourced', () => {
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(evidenceSchema.safeParse(item).success).toBe(true);
  });

  it('links each wallet and transaction to the explorer as a Solana source, and the figures to the pool page', () => {
    const wallet = items.find((i) => i.value === 'BuyerWallet');
    const tx = items.find((i) => i.value === 'BuyerTx');
    const amount = items.find((i) => i.label.includes('amount bought') && i.label.includes(ALL));
    expect(wallet?.source).toMatchObject({
      provider: 'solana',
      url: 'https://solscan.io/account/BuyerWallet',
    });
    expect(tx?.source).toMatchObject({ provider: 'solana', url: 'https://solscan.io/tx/BuyerTx' });
    expect(amount).toMatchObject({ value: 77, unit: 'usd' });
    expect(amount?.source).toMatchObject({
      provider: 'coingecko',
      url: ctx.poolPageUrl,
      endpoint: buffer.all.endpoint,
    });
  });

  it('states the covered range and whether the data reaches the window and the baseline', () => {
    const value = (label: string, scope: string) =>
      items.find((i) => i.label === `${label} (${scope})`)?.value;
    expect(value('Data covers the whole window', ALL)).toBe('yes');
    expect(value('Data covers the whole baseline', ALL)).toBe('yes');
    expect(value('Data covers the whole window', LARGE)).toBe('no');
    expect(value('First trade used', ALL)).toBe(new Date(T - 30_000).toISOString());
  });

  it('names the series in every label, so no two items of the two series look alike', () => {
    const labels = items.map((i) => i.label);
    expect(new Set(labels).size).toBe(labels.length);
    expect(labels.every((l) => l.includes(ALL) || l.includes(LARGE))).toBe(true);
  });

  it('marks every figure and buyer of a period the data does not cover as partial, with the range', () => {
    const range = `${new Date(T - 100_000).toISOString()} to ${new Date(T).toISOString()}`;
    const figures = items.filter(
      (i) =>
        i.label.includes(LARGE) &&
        /^(Buy volume|Sell volume|Number of|Largest buyer)/.test(i.label),
    );
    expect(figures.length).toBeGreaterThan(0);
    for (const item of figures) {
      expect(item.label, item.label).toContain(`partial: data from ${range}`);
    }
  });

  it('leaves the label plain when the data covers the period', () => {
    const covered = items.filter((i) => i.label.includes(ALL) && /volume|buyer/.test(i.label));
    expect(covered.length).toBeGreaterThan(0);
    expect(covered.some((i) => i.label.includes('partial'))).toBe(false);
  });

  it('gives no item for a series the buffer lacks', () => {
    expect(poolFlowItems({ mint: 'mint' }, T, ctx)).toEqual([]);
  });
});
