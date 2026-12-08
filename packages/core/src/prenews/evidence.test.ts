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

describe('poolFlowItems', () => {
  const buffer = {
    mint: 'mint',
    all: series([trade(30, { wallet: 'BuyerWallet', usd: 77, txHash: 'BuyerTx' })], 2 * WINDOW_SEC),
    large: series([], 100),
  };
  const items = numberEvidence(poolFlowItems(buffer, T, ctx), (m) => {
    throw new Error(m);
  });

  it('gives every item a valid source, so no figure is unsourced', () => {
    expect(items.length).toBeGreaterThan(0);
    for (const item of items) expect(evidenceSchema.safeParse(item).success).toBe(true);
  });

  it('links each wallet and each transaction to the explorer, and the figures to the pool page', () => {
    const wallet = items.find((i) => i.value === 'BuyerWallet');
    const tx = items.find((i) => i.value === 'BuyerTx');
    const amount = items.find((i) => i.label.includes('amount bought'));
    expect(wallet?.source.url).toBe('https://solscan.io/account/BuyerWallet');
    expect(tx?.source.url).toBe('https://solscan.io/tx/BuyerTx');
    expect(amount).toMatchObject({ value: 77, unit: 'usd' });
    expect(amount?.source.url).toBe(ctx.poolPageUrl);
    expect(amount?.source.endpoint).toBe(buffer.all.endpoint);
  });

  it('states the covered range and whether the data reaches the window and the baseline', () => {
    const text = (label: string, scope = 'all trades') =>
      items.find((i) => i.label === `${label} (${scope})`)?.value;
    expect(text('Data covers the whole window')).toBe('yes');
    expect(text('Data covers the whole baseline')).toBe('yes');
    expect(text('Data covers the whole window', 'trades above 1000 USD')).toBe('no');
    expect(text('First trade used')).toBe(new Date(T - 30_000).toISOString());
  });

  it('gives no item for a series the buffer lacks', () => {
    expect(poolFlowItems({ mint: 'mint' }, T, ctx)).toEqual([]);
  });
});
