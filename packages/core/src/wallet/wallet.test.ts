import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { FixtureError, FixtureMissingError } from '../fixtures.ts';
import { HttpError } from '../http.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import type { Rpc } from '../sources/solana/index.ts';
import { balancesByMint, recordWalletAccounts } from './accounts.ts';
import { followWallet, InvalidWalletError, previewWallet } from './follow.ts';
import { createWalletPreview } from './preview.ts';
import { createWalletReader, demoWallets } from './reader.ts';
import { resolveMints } from './resolve.ts';
import type { WalletReader } from './schema.ts';
import { FollowStoreError, followedMints, readFollowStore } from './store.ts';

const WALLET = 'AFwjsnQbacHEETvhqYuESR9GhGsgcUaWK55po5d9m9Y1';
const WIF = 'EKpQGSJtjMFqKZ9KQanSqYXRcF8fBopzLHYxdM65zcjm';
const JUP = 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN';
const TRUMP = '6p6xgHyF7AeE6TZkSmFsko444wqoP15icUSqi2jfGiPN';
const USDC = 'EPjFWdd5AufqSSqeM2qN1xzybapC8G4wEGGkZwyTDt1v';
const NOW = new Date('2026-12-08T12:00:00.000Z');

describe('balancesByMint', () => {
  it('sums one mint over several accounts, Token and Token-2022 alike', () => {
    const balances = balancesByMint([
      { mint: WIF, amount: '5' },
      { mint: JUP, amount: '7' },
      { mint: WIF, amount: '10' },
    ]);
    expect(balances.get(WIF)).toBe(15n);
    expect(balances.get(JUP)).toBe(7n);
  });

  it('drops a mint whose accounts are all empty, and keeps one that has a balance elsewhere', () => {
    const balances = balancesByMint([
      { mint: WIF, amount: '0' },
      { mint: JUP, amount: '0' },
      { mint: JUP, amount: '3' },
    ]);
    expect([...balances.keys()]).toEqual([JUP]);
  });

  it('adds up amounts that exceed a double', () => {
    const big = '18446744073709551615';
    expect(
      balancesByMint([
        { mint: WIF, amount: big },
        { mint: WIF, amount: '1' },
      ]).get(WIF),
    ).toBe(18446744073709551616n);
  });
});

describe('recordWalletAccounts', () => {
  const entry = (mint: string, amount: string) => ({
    account: { data: { parsed: { info: { mint, tokenAmount: { amount } } } } },
  });

  it('asks each token program in turn, so Token-2022 accounts are read too', async () => {
    const asked: unknown[] = [];
    const rpc: Rpc = async (method, params, schema) => {
      asked.push([method, params]);
      const programId = (params[1] as { programId: string }).programId;
      return schema.parse({ value: [entry(programId === 'prog2022' ? JUP : WIF, '4')] });
    };
    const result = await recordWalletAccounts(rpc, WALLET, ['progToken', 'prog2022'], NOW);
    expect(asked).toEqual([
      ['getTokenAccountsByOwner', [WALLET, { programId: 'progToken' }, { encoding: 'jsonParsed' }]],
      ['getTokenAccountsByOwner', [WALLET, { programId: 'prog2022' }, { encoding: 'jsonParsed' }]],
    ]);
    expect(result.accounts).toEqual([
      { mint: WIF, amount: '4' },
      { mint: JUP, amount: '4' },
    ]);
  });

  it('rejects an address that is not base58 before any call', async () => {
    const rpc: Rpc = async () => {
      throw new Error('must not be called');
    };
    await expect(recordWalletAccounts(rpc, 'not an address', ['p'], NOW)).rejects.toThrow();
  });
});

describe('resolveMints', () => {
  const STABLE = 'Stablecoins';
  type Page = { id: string | null; symbol: string; categories?: string[] };

  function sourceOf(pages: Record<string, Page | Error>, coinErrors: Record<string, Error> = {}) {
    return {
      token: async (mint: string) => {
        const page = pages[mint];
        if (page instanceof Error) throw page;
        if (!page) throw new FixtureMissingError('none');
        return {
          data: {
            data: {
              attributes: {
                coingecko_coin_id: page.id,
                symbol: page.symbol,
                name: `${page.symbol} token`,
              },
            },
          },
        };
      },
      coin: async (id: string) => {
        const error = coinErrors[id];
        if (error) throw error;
        const page = Object.values(pages).find((p) => !(p instanceof Error) && p.id === id) as Page;
        return { data: { categories: page.categories ?? ['Solana Ecosystem'] } };
      },
    } as unknown as CoingeckoSource;
  }

  it('follows a mint by its Coingecko coin id, never by its symbol', async () => {
    const source = sourceOf({
      [WIF]: { id: 'dogwifcoin', symbol: 'WIF' },
      [JUP]: { id: null, symbol: 'WIF' },
    });
    const result = await resolveMints(source, STABLE, [WIF, JUP], 2);
    expect(result.followed.map((t) => t.mint)).toEqual([WIF]);
    expect(result.uncovered).toEqual([JUP]);
  });

  it('decides the stablecoin rule on the coin page, so a small stablecoin is left out too', async () => {
    const source = sourceOf({
      [USDC]: { id: 'usd-coin', symbol: 'USDC', categories: ['Stablecoins', 'USD Stablecoin'] },
      [JUP]: { id: 'tiny-dollar', symbol: 'TUSD', categories: ['Solana Ecosystem', STABLE] },
      [WIF]: { id: 'dogwifcoin', symbol: 'WIF' },
    });
    const result = await resolveMints(source, STABLE, [USDC, JUP, WIF], 2);
    expect(result.followed.map((t) => t.coingeckoId)).toEqual(['dogwifcoin']);
    expect(result.uncovered).toEqual([]);
  });

  it('keeps a coin outside the stablecoin category, whatever its symbol says', async () => {
    const source = sourceOf({ [WIF]: { id: 'usd-lookalike', symbol: 'USDC' } });
    expect((await resolveMints(source, STABLE, [WIF], 1)).followed).toHaveLength(1);
  });

  it('names the stablecoin category the config holds, and the recorded coin pages do not list it for a meme coin', async () => {
    const demo = loadConfig({});
    const coin = await coingeckoSource(demo).coin('dogwifcoin');
    expect(coin.data.categories).not.toContain(demo.coingecko.stablecoinCategoryName);
  });

  it('lists a mint with no token page, or a coin with no coin page, as uncovered', async () => {
    const source = sourceOf(
      { [JUP]: new HttpError(404, 'tokens'), [WIF]: { id: 'gone', symbol: 'GONE' } },
      { gone: new HttpError(404, 'coins') },
    );
    expect((await resolveMints(source, STABLE, [JUP, WIF, USDC], 1)).uncovered).toEqual([
      JUP,
      WIF,
      USDC,
    ]);
  });

  it('counts a rate-limited mint and goes on with the others', async () => {
    const source = sourceOf({
      [JUP]: new HttpError(429, 'tokens'),
      [WIF]: { id: 'dogwifcoin', symbol: 'WIF' },
    });
    const result = await resolveMints(source, STABLE, [JUP, WIF], 1);
    expect(result.rateLimited).toBe(1);
    expect(result.followed.map((t) => t.mint)).toEqual([WIF]);
  });

  it('fails on any other error, so an outage never reads as an empty wallet', async () => {
    const source = sourceOf({ [JUP]: new HttpError(500, 'tokens') });
    await expect(resolveMints(source, STABLE, [JUP], 1)).rejects.toThrow(HttpError);
  });
});

describe('followWallet', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'movers-wallet-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  const config = () => loadConfig({ MOVERS_DATA_DIR: dir });
  const storePath = () => join(dir, config().wallet.followedFile);

  it('follows the recorded demo wallet; mints with no recorded token page are not followed, and the empty account is not looked up', async () => {
    const result = await followWallet(config(), WALLET, { now: NOW });
    const ids = result.followed.map((t) => t.coingeckoId).sort();
    expect(ids).toEqual(['dogwifcoin', 'jupiter-exchange-solana']);
    expect(result.uncovered.sort()).toEqual([TRUMP, USDC].sort());
    expect(followedMints(await readFollowStore(storePath())).sort()).toEqual(
      result.followed.map((t) => t.mint).sort(),
    );
  });

  it('refuses an address that is not base58 and writes nothing', async () => {
    for (const bad of ['', 'hello', `${WALLET}0`, 'a'.repeat(31), '0'.repeat(40)]) {
      await expect(followWallet(config(), bad)).rejects.toThrow(InvalidWalletError);
    }
    await expect(readFile(storePath())).rejects.toThrow();
  });

  it('replaces what was stored for the wallet when it is followed again', async () => {
    const reader = (accounts: { mint: string; amount: string }[]): WalletReader => ({
      tokenAccounts: async () => ({ fetchedAt: NOW.toISOString(), accounts }),
    });
    const coingecko = coingeckoSource(config());
    await followWallet(config(), WALLET, { coingecko, now: NOW });
    await followWallet(config(), WALLET, {
      coingecko,
      now: NOW,
      reader: reader([{ mint: JUP, amount: '1' }]),
    });
    expect(followedMints(await readFollowStore(storePath()))).toEqual([JUP]);
  });

  it('looks up the largest holdings first when the limit cuts the list', async () => {
    const asked: string[] = [];
    const coingecko = {
      token: async (mint: string) => {
        asked.push(mint);
        throw new FixtureMissingError('none');
      },
    } as unknown as CoingeckoSource;
    const reader: WalletReader = {
      tokenAccounts: async () => ({
        fetchedAt: NOW.toISOString(),
        accounts: [
          { mint: WIF, amount: '5' },
          { mint: JUP, amount: '900' },
          { mint: USDC, amount: '40' },
        ],
      }),
    };
    const result = await previewWallet(config(), WALLET, { reader, coingecko, maxMints: 2 });
    expect(asked.sort()).toEqual([JUP, USDC].sort());
    expect(result.skipped).toBe(1);
  });

  it('shows a preview without writing the store', async () => {
    const result = await previewWallet(config(), WALLET);
    expect(result.followed).toHaveLength(2);
    await expect(readFile(storePath())).rejects.toThrow();
  });

  it('keeps every wallet when two follows run at once', async () => {
    const other = 'B'.repeat(44);
    const reader: WalletReader = {
      tokenAccounts: async () => ({ fetchedAt: NOW.toISOString(), accounts: [] }),
    };
    await Promise.all([
      followWallet(config(), WALLET, { now: NOW }),
      followWallet(config(), other, { reader, now: NOW }),
    ]);
    expect(Object.keys((await readFollowStore(storePath())).wallets).sort()).toEqual(
      [WALLET, other].sort(),
    );
  });

  it('leaves the store as it was when a step fails', async () => {
    const reader: WalletReader = {
      tokenAccounts: async () => {
        throw new Error('rpc down');
      },
    };
    await expect(followWallet(config(), WALLET, { reader })).rejects.toThrow('rpc down');
    await expect(readFile(storePath())).rejects.toThrow();
  });
});

describe('readFollowStore', () => {
  let dir: string;
  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'movers-store-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  it('reads a missing file as empty', async () => {
    expect(await readFollowStore(join(dir, 'none.json'))).toEqual({ wallets: {} });
  });

  it('names an error for a file that is damaged, instead of emptying the follows', async () => {
    const path = join(dir, 'store.json');
    await writeFile(path, '{"wallets":{"x":1}}');
    await expect(readFollowStore(path)).rejects.toThrow(FollowStoreError);
    await writeFile(path, 'not json');
    await expect(readFollowStore(path)).rejects.toThrow(FollowStoreError);
  });
});

describe('demo wallet reader', () => {
  const demo = loadConfig({});

  it('reads the programs of both token standards by default', () => {
    expect(demo.solana.tokenProgramIds).toEqual([
      'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA',
      'TokenzQdBNbLqP5VEhdkAS6EPFLC1PHnBqCXEpPxuEb',
    ]);
  });

  it('lists the recorded wallet, and replays only a recorded one', async () => {
    expect(await demoWallets(demo)).toEqual([WALLET]);
    await expect(createWalletReader(demo).tokenAccounts('2'.repeat(44))).rejects.toThrow(
      FixtureError,
    );
  });

  it('checks the address before it builds a fixture path', async () => {
    await expect(createWalletReader(demo).tokenAccounts('../../config')).rejects.toThrow();
  });
});

describe('createWalletPreview', () => {
  const reader = (calls: string[]): WalletReader => ({
    tokenAccounts: async (owner) => {
      calls.push(owner);
      return { fetchedAt: NOW.toISOString(), accounts: [] };
    },
  });

  it('answers a repeated address from its cache, and a visitor at once with the others', async () => {
    const calls: string[] = [];
    const preview = createWalletPreview(loadConfig({}), { reader: reader(calls) });
    await Promise.all([preview(WALLET), preview(` ${WALLET} `)]);
    await preview(WALLET);
    expect(calls).toEqual([WALLET]);
  });

  it('does not keep a failure, and uses the lower mint limit', async () => {
    const calls: string[] = [];
    let fail = true;
    const failing: WalletReader = {
      tokenAccounts: async () => {
        calls.push('read');
        if (fail) throw new Error('rpc down');
        return { fetchedAt: NOW.toISOString(), accounts: [] };
      },
    };
    const preview = createWalletPreview(loadConfig({}), { reader: failing });
    await expect(preview(WALLET)).rejects.toThrow('rpc down');
    fail = false;
    await preview(WALLET);
    expect(calls).toHaveLength(2);
    const config = loadConfig({ WALLET_MAX_MINTS: '200', WALLET_PREVIEW_MAX_MINTS: '3' });
    expect(config.wallet.previewMaxMints).toBeLessThan(config.wallet.maxMints);
  });
});
