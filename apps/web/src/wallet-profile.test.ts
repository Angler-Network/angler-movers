import type { WalletLine } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import {
  botReason,
  boughtShort,
  NO_PNL_RECORD,
  noProfileReason,
  sharedBoxId,
  sharedHref,
  walletCounts,
  walletSentence,
} from './wallet-profile.ts';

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

// A wallet of one token read "52 news · 1 tokens" on a phone.
describe('the phone line of a repeat buyer', () => {
  it('says one token in the singular, and the net only where sales are stored', () => {
    const buyer = { newsCount: 52, tokenCount: 1, totalUsd: 292_567.41, folded: 0 };
    expect(walletCounts(buyer, undefined)).toBe('52 news · 1 token · Bought $292.57K');
    expect(walletCounts({ ...buyer, tokenCount: 4 }, '+$480.75K')).toBe(
      '52 news · 4 tokens · Bought $292.57K · Net +$480.75K',
    );
  });
});

// A total that folds events with overlapping windows read as an exact sum.
describe('the total of a repeat buyer', () => {
  it('is marked as a lower bound only when events were folded', () => {
    expect(boughtShort({ totalUsd: 323_780, folded: 0 })).toBe('$323.78K');
    expect(boughtShort({ totalUsd: 323_780, folded: 4 })).toBe('≥ $323.78K');
    const buyer = { newsCount: 63, tokenCount: 1, totalUsd: 323_780, folded: 4 };
    expect(walletCounts(buyer, undefined)).toBe('63 news · 1 token · Bought ≥ $323.78K');
  });
});

// The shared transactions flag opened the first shared transaction, whose page shows fewer headlines than the flag.
describe('the shared transactions flag of a repeat buyer', () => {
  it("leads to the wallet's own box of shared transactions, not to one transaction", () => {
    const wallet = '8FnXwallet';
    expect(sharedHref(wallet)).toBe(`#${sharedBoxId(wallet)}`);
    expect(sharedHref(wallet)).not.toContain('/who-knew/tx/');
    expect(sharedBoxId(wallet)).not.toBe(sharedBoxId('OtherWallet'));
  });
});
