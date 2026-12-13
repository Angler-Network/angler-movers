import type { WalletLine } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { botReason, NO_PNL_RECORD, noProfileReason, walletSentence } from './wallet-profile.ts';

const rules = { stableShare: 0.9, pnlOutsizedRatio: 10 };
const source = {
  url: 'https://example.com',
  endpoint: '/pnl',
  fetchedAt: '2026-12-12T00:00:00.000Z',
};
const line = (over: Partial<WalletLine>): WalletLine => ({
  tokens: 145,
  realizedUsd: 3_060_000_000,
  unrealizedUsd: 0,
  stableRealizedUsd: 3_150_000_000,
  source,
  topTraderOf: [],
  ...over,
});

describe('the wallet line of CoinGecko', () => {
  it('is one sentence that names the whole wallet and the stablecoin share', () => {
    expect(walletSentence(line({}), 10_430, rules)).toBe(
      'Whole wallet, read 12 Dec 2026, 00:00 UTC: 145 tokens, realized PnL +$3.06B (103% stablecoin), unrealized PnL $0.00.',
    );
  });

  it('writes a count of tokens with separators, and a zero with no sign', () => {
    expect(walletSentence(line({ tokens: 14_599 }), 10_430, rules)).toMatch(
      /^Whole wallet, read 12 Dec 2026, 00:00 UTC: 14,599 tokens, .* unrealized PnL \$0\.00\.$/,
    );
  });

  it('says why the wallet column shows the em dash, never the words "No record"', () => {
    expect(noProfileReason(undefined)).toBe('CoinGecko line not read');
    expect(noProfileReason(line({ tokens: 0, realizedUsd: 0, unrealizedUsd: 0 }))).toBe(
      NO_PNL_RECORD,
    );
    expect(noProfileReason(line({ unrealizedUsd: null }))).toMatch(/no unrealized/);
  });

  it('gives a reason for a likely bot, and none for a wallet that reads like a trader', () => {
    expect(botReason(line({}), 10_430, rules)).toMatch(/103% of its realized profit is stablecoin/);
    expect(
      botReason(line({ realizedUsd: 1_000, stableRealizedUsd: 0, tokens: 5 }), 10_430, rules),
    ).toBeUndefined();
  });
});
