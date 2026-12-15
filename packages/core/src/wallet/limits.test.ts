import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { ResponseTooLargeError } from '../util/net/http.ts';
import { planLookups } from './budget.ts';
import { InvalidWalletError, previewWallet, WalletTooLargeError } from './follow.ts';
import { createPreviewGate, PreviewBusyError } from './gate.ts';
import { createWalletPreview } from './preview.ts';
import type { WalletReader } from './schema.ts';

const WALLET = '2'.repeat(44);
const OTHER_WALLET = '3'.repeat(44);
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz123456789';
const NOW = '2026-12-09T12:00:00.000Z';

const mint = (i: number) => `${'A'.repeat(43)}${ALPHABET[i]}`;
const accounts = (count: number) =>
  Array.from({ length: count }, (_, i) => ({
    mint: mint(i),
    amount: String(count - i),
    decimals: 6,
  }));
const readerOf = (count: number): WalletReader => ({
  tokenAccounts: async () => ({ fetchedAt: NOW, accounts: accounts(count) }),
});

/** Counts every CoinGecko call. Each mint is a coin of no known id, so it costs one call. */
function countingSource() {
  const calls = { n: 0 };
  const source = {
    tokenPrices: async () => {
      calls.n += 1;
      return { data: { data: { attributes: { token_prices: {} } } } };
    },
    token: async () => {
      calls.n += 1;
      return {
        data: { data: { attributes: { coingecko_coin_id: null, symbol: 'X', name: 'X' } } },
      };
    },
  } as unknown as CoingeckoSource;
  return { source, calls };
}

describe('planLookups', () => {
  const limits = { maxMints: 200, priceBatch: 10 };
  it.each([
    ['no call limit, within the mint limit', 50, undefined, { count: 50, price: false }],
    ['no call limit, over the mint limit', 300, undefined, { count: 200, price: true }],
    ['every mint fits the calls', 30, 80, { count: 30, price: false }],
    ['pricing first, then as many mints as the rest allows', 100, 80, { count: 35, price: true }],
    [
      'pricing alone spends the calls: order by token amount',
      1000,
      80,
      { count: 40, price: false },
    ],
  ])('%s', (_name, held, maxLookups, plan) => {
    expect(planLookups(held, { ...limits, maxLookups })).toEqual(plan);
  });
});

describe('previewWallet limits', () => {
  it('spends no more CoinGecko calls than the budget, and counts the mints it left out', async () => {
    const { source, calls } = countingSource();
    const result = await previewWallet(loadConfig({}), WALLET, {
      reader: readerOf(50),
      coingecko: source,
      maxLookups: 40,
    });
    expect(calls.n).toBeLessThanOrEqual(40);
    expect(result.held).toBe(50);
    expect(result.uncovered.length + result.skipped).toBe(50);
    expect(result.skipped).toBeGreaterThan(0);
  });

  it('refuses a wallet with more token accounts than the limit, before any CoinGecko call', async () => {
    const { source, calls } = countingSource();
    await expect(
      previewWallet(loadConfig({}), WALLET, {
        reader: readerOf(11),
        coingecko: source,
        maxAccounts: 10,
      }),
    ).rejects.toThrow(WalletTooLargeError);
    expect(calls.n).toBe(0);
  });

  it('says the same when the read stopped at its byte limit, and passes any other failure on', async () => {
    const stopped: WalletReader = {
      tokenAccounts: async () => {
        throw new ResponseTooLargeError('solana');
      },
    };
    const coingecko = countingSource().source;
    await expect(
      previewWallet(loadConfig({}), WALLET, { coingecko, reader: stopped, maxAccounts: 10 }),
    ).rejects.toThrow(WalletTooLargeError);
    await expect(
      previewWallet(loadConfig({}), WALLET, { coingecko, reader: stopped }),
    ).rejects.toThrow(ResponseTooLargeError);
  });
});

describe('createPreviewGate', () => {
  it('lets one preview run, refuses the next while it runs and for the cooldown after it', () => {
    let now = 0;
    const gate = createPreviewGate(20, () => now);
    const leave = gate.enter();
    expect(() => gate.enter()).toThrow(PreviewBusyError);
    now = 5_000;
    leave();
    now = 6_000;
    expect(() => gate.enter()).toThrow(expect.objectContaining({ retryInSec: 19 }));
    now = 25_000;
    expect(() => gate.enter()()).not.toThrow();
  });
});

describe('createWalletPreview in live mode', () => {
  const live = loadConfig({
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'cg-test',
    LLM_BASE_URL: 'https://llm.example.com/v1',
    LLM_API_KEY: 'llm-test',
    LLM_MODEL: 'test-model',
  });

  it('answers a second address with busy, but a repeated address from its cache', async () => {
    const preview = createWalletPreview(live, {
      reader: readerOf(2),
      coingecko: countingSource().source,
    });
    await preview(WALLET);
    await preview(WALLET);
    expect(() => preview(OTHER_WALLET)).toThrow(PreviewBusyError);
  });

  it('does not use up the pause on an address that is not a wallet', async () => {
    const preview = createWalletPreview(live, {
      reader: readerOf(2),
      coingecko: countingSource().source,
    });
    expect(() => preview('hello')).toThrow(InvalidWalletError);
    await expect(preview(WALLET)).resolves.toMatchObject({ held: 2 });
  });

  it('frees the gate after a failed read, and keeps no answer for it', async () => {
    const failing: WalletReader = {
      tokenAccounts: async () => {
        throw new Error('rpc down');
      },
    };
    const preview = createWalletPreview(
      { ...live, wallet: { ...live.wallet, web: { ...live.wallet.web, cooldownSec: 0 } } },
      { reader: failing, coingecko: countingSource().source },
    );
    await expect(preview(WALLET)).rejects.toThrow('rpc down');
    await expect(preview(WALLET)).rejects.toThrow('rpc down');
  });
});
