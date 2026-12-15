import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { topTradersSchema, walletPnlSchema } from '../../sources/coingecko/schemas.ts';
import { FixtureMissingError } from '../../util/files/fixtures.ts';
import type { RepeatBuyer } from './repeat-schema.ts';
import {
  hasNoPnlRecord,
  isBotLike,
  pnlText,
  splitBotLike,
  type WalletLine,
  walletLines,
} from './wallet-lines.ts';

const NOW = new Date('2026-12-12T12:00:00Z');
const MINT_A = 'A'.repeat(43);
const MINT_B = 'B'.repeat(43);
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const wallet = (letter: string) => letter.repeat(44);

const buyer = (address: string, mints: string[]): RepeatBuyer =>
  ({
    wallet: address,
    walletUrl: `https://solscan.io/account/${address}`,
    totalUsd: 1,
    newsCount: mints.length,
    tokenCount: mints.length,
    events: mints.map((mint) => ({ mint, symbol: mint === MINT_A ? 'AAA' : 'BBB' })),
  }) as unknown as RepeatBuyer;

/** The responses as the live routes send them: amounts are strings, a profit may be negative or null. */
function source(options: { failFor?: string[]; noUnrealized?: boolean } = {}) {
  const calls: string[] = [];
  const read = <T>(data: T, endpoint: string) => ({
    data,
    endpoint,
    pageUrl: 'https://example.test/page',
    fixture: 'x.json',
  });
  const stub = {
    async walletPnl(address: string) {
      calls.push(`pnl:${address}`);
      if (options.failFor?.includes(address)) throw new FixtureMissingError('missing');
      const negative = address === wallet('N');
      return read(
        walletPnlSchema.parse({
          data: {
            attributes: {
              wallet_address: address,
              total_realized_pnl_usd: negative ? '-1250.5' : '431674616.96',
              ...(options.noUnrealized ? {} : { total_unrealized_pnl_usd: '-140916355.94' }),
              total_tokens: 145,
              // The USD Coin row of the real response holds most of the realized figure.
              token_stats: [
                { address: USDC, realized_pnl_usd: '334898405.42' },
                { address: MINT_B, realized_pnl_usd: '96776211.54' },
              ],
            },
          },
        }),
        `/onchain/wallets/${address}/pnl?networks=solana`,
      );
    },
    async topTraders(mint: string) {
      calls.push(`traders:${mint}`);
      return read(
        topTradersSchema.parse({
          data: {
            attributes: {
              traders: [
                { address: wallet('X'), realized_pnl_usd: '10' },
                { address: wallet('T'), realized_pnl_usd: null },
              ],
            },
          },
        }),
        `/onchain/networks/solana/tokens/${mint}/top_traders`,
      );
    },
  };
  return { source: stub as unknown as CoingeckoSource, calls };
}

async function configWith(env: Record<string, string> = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'movers-wallet-lines-'));
  return loadConfig({ DEMO_MODE: 'true', MOVERS_DATA_DIR: dir, ...env });
}

describe('the CoinGecko line of a wallet', () => {
  it('holds the realized profit and the rank where the wallet is a top trader, each with its source', async () => {
    const { source: coingecko } = source();
    const lines = await walletLines(
      await configWith(),
      coingecko,
      [buyer(wallet('T'), [MINT_A]), buyer(wallet('N'), [MINT_A])],
      vi.fn(),
      NOW,
    );
    expect(lines.get(wallet('T'))).toMatchObject({
      tokens: 145,
      realizedUsd: 431674616.96,
      unrealizedUsd: -140916355.94,
      stableRealizedUsd: 334898405.42,
      source: {
        endpoint: `/onchain/wallets/${wallet('T')}/pnl?networks=solana`,
        fetchedAt: NOW.toISOString(),
      },
      topTraderOf: [{ symbol: 'AAA', mint: MINT_A, rank: 2, realizedUsd: null }],
    });
    expect(lines.get(wallet('N'))).toMatchObject({ realizedUsd: -1250.5, topTraderOf: [] });
  });

  it('stops at the call limit, wallets first, and reads a token shared by two wallets once', async () => {
    const { source: coingecko, calls } = source();
    const buyers = [wallet('T'), wallet('N'), wallet('Q')].map((address) =>
      buyer(address, [MINT_A]),
    );
    const lines = await walletLines(
      await configWith({ WHOKNEW_WALLET_LINES_MAX_CALLS: '3' }),
      coingecko,
      buyers,
      vi.fn(),
      NOW,
    );
    expect(calls).toEqual([`pnl:${wallet('T')}`, `traders:${MINT_A}`, `pnl:${wallet('N')}`]);
    expect([...lines.keys()]).toEqual([wallet('T'), wallet('N')]);
  });

  it('reads a stored line again only after its time is up, and leaves out a wallet that cannot be read', async () => {
    const config = await configWith({ WHOKNEW_WALLET_LINE_TTL_SEC: '3600' });
    const first = source();
    await walletLines(config, first.source, [buyer(wallet('T'), [MINT_B])], vi.fn(), NOW);
    expect(first.calls).toHaveLength(2);

    const soon = source();
    const kept = await walletLines(
      config,
      soon.source,
      [buyer(wallet('T'), [MINT_B])],
      vi.fn(),
      new Date(NOW.getTime() + 60_000),
    );
    expect(soon.calls).toEqual([]);
    expect(kept.get(wallet('T'))?.source.fetchedAt).toBe(NOW.toISOString());

    const later = source({ failFor: [wallet('T')] });
    const warn = vi.fn();
    const after = await walletLines(
      config,
      later.source,
      [buyer(wallet('T'), [MINT_B])],
      warn,
      new Date(NOW.getTime() + 2 * 3_600_000),
    );
    expect(after.size).toBe(0);
    expect(warn).not.toHaveBeenCalled();
  });
});

describe('the profit text of a wallet', () => {
  const rules = { stableShare: 0.5, pnlOutsizedRatio: 1_000 };
  const line = (over: Record<string, unknown>) =>
    ({
      tokens: 83,
      realizedUsd: 431674616.96,
      unrealizedUsd: -140916355.94,
      stableRealizedUsd: 334898405.42,
      source: { url: 'https://example.test', endpoint: '/x', fetchedAt: NOW.toISOString() },
      topTraderOf: [],
      ...over,
    }) as never;

  it('gives realized and unrealized together, the stablecoin share and the sign of a router for the real figures of a $6.61K wallet', () => {
    expect(pnlText(line({}), 6_610, rules)).toMatchObject({
      realizedUsd: 431674616.96,
      unrealizedUsd: -140916355.94,
      outsized: true,
    });
    expect(pnlText(line({}), 6_610, rules)?.stableShare).toBeCloseTo(0.776, 2);
  });

  it.each([
    ['no unrealized figure in the line', { unrealizedUsd: null }],
    ['a line stored before the figure was kept', { unrealizedUsd: undefined }],
  ])('shows neither figure for %s', (_name, over) => {
    expect(pnlText(line(over), 6_610, rules)).toBeUndefined();
  });

  it('says nothing of stablecoins or a router for a small, mostly non-stable result', () => {
    expect(
      pnlText(line({ realizedUsd: 900, unrealizedUsd: 50, stableRealizedUsd: 10 }), 6_610, rules),
    ).toMatchObject({ stableShare: undefined, outsized: false });
  });

  it('has no profit text for a wallet CoinGecko holds no record of, and says so', () => {
    const empty = line({
      tokens: 0,
      realizedUsd: 0,
      unrealizedUsd: 0,
      stableRealizedUsd: undefined,
    });
    expect(hasNoPnlRecord(empty)).toBe(true);
    expect(pnlText(empty, 6_610, rules)).toBeUndefined();
    expect(hasNoPnlRecord(line({}))).toBe(false);
  });
});

describe('bot-like wallets', () => {
  const rules = { stableShare: 0.5, pnlOutsizedRatio: 100 };
  const line = (patch: Partial<WalletLine>): WalletLine => ({
    tokens: 12,
    realizedUsd: 500,
    unrealizedUsd: 0,
    source: { url: 'https://example.test/p', endpoint: '/pnl', fetchedAt: NOW.toISOString() },
    topTraderOf: [],
    ...patch,
  });

  it('tags a wallet whose profit is mostly stablecoin or far over what it bought, and no wallet without a line', () => {
    expect(isBotLike(line({ stableRealizedUsd: 400 }), 1_000, rules)).toBe(true);
    expect(isBotLike(line({ realizedUsd: 3_060_000_000 }), 10_430, rules)).toBe(true);
    expect(isBotLike(line({ stableRealizedUsd: 10 }), 1_000, rules)).toBe(false);
    expect(isBotLike(undefined, 1_000, rules)).toBe(false);
  });

  it('puts the bot-like wallets after the others and keeps the order inside each group', () => {
    const lines = new Map([
      ['A', line({ stableRealizedUsd: 400 })],
      ['B', line({})],
      ['D', line({ realizedUsd: 3_060_000_000 })],
    ]);
    const items = ['A', 'B', 'C', 'D'].map((wallet) => ({ wallet }));
    const { traders, bots } = splitBotLike(items, lines, () => 1_000, rules);
    expect(traders.map((item) => item.wallet)).toEqual(['B', 'C']);
    expect(bots.map((item) => item.wallet)).toEqual(['A', 'D']);
  });
});
