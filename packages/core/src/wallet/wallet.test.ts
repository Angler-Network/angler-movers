import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import type { Rpc } from '../sources/solana/index.ts';
import {
  FixtureError,
  FixtureMissingError,
  fixturesRoot,
  readFixture,
} from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';
import { HttpError, SchemaError } from '../util/net/http.ts';
import { balancesByMint, recordWalletAccounts } from './accounts.ts';
import {
  couldNotLookUpLine,
  followWallet,
  InvalidWalletError,
  nothingToFollowLine,
  previewWallet,
} from './follow.ts';
import { createWalletPreview } from './preview.ts';
import { createWalletReader, demoWallets } from './reader.ts';
import { resolveMints } from './resolve.ts';
import { type WalletReader, walletAccountsSchema } from './schema.ts';
import { FollowStoreError, followedMints, readFollowStore } from './store.ts';

const demo = loadConfig({});
const recorded = await readManifest(fixturesRoot(demo));
const DEMO_WALLET = recorded.wallet ?? '';
const demoAccounts = (
  await readFixture(fixturesRoot(demo), `solana/wallets/${DEMO_WALLET}.json`, walletAccountsSchema)
).accounts;
const WALLET = '2'.repeat(44);
const MINT_A = 'A'.repeat(44);
const MINT_B = 'B'.repeat(44);
const MINT_C = 'C'.repeat(44);
const MINT_D = 'D'.repeat(44);
const NOW = new Date('2026-12-08T12:00:00.000Z');

describe('balancesByMint', () => {
  it('sums one mint over several accounts, Token and Token-2022 alike', () => {
    const balances = balancesByMint([
      { mint: MINT_A, amount: '5', decimals: 6 },
      { mint: MINT_B, amount: '7', decimals: 6 },
      { mint: MINT_A, amount: '10', decimals: 6 },
    ]);
    expect(balances.get(MINT_A)?.amount).toBe(15n);
    expect(balances.get(MINT_B)?.amount).toBe(7n);
  });

  it('drops a mint whose accounts are all empty, and keeps one that has a balance elsewhere', () => {
    const balances = balancesByMint([
      { mint: MINT_A, amount: '0', decimals: 6 },
      { mint: MINT_B, amount: '0', decimals: 6 },
      { mint: MINT_B, amount: '3', decimals: 6 },
    ]);
    expect([...balances.keys()]).toEqual([MINT_B]);
  });

  it('adds up amounts that exceed a double', () => {
    const big = '18446744073709551615';
    expect(
      balancesByMint([
        { mint: MINT_A, amount: big, decimals: 6 },
        { mint: MINT_A, amount: '1', decimals: 6 },
      ]).get(MINT_A)?.amount,
    ).toBe(18446744073709551616n);
  });
});

describe('recordWalletAccounts', () => {
  const entry = (mint: string, amount: string) => ({
    account: { data: { parsed: { info: { mint, tokenAmount: { amount, decimals: 6 } } } } },
  });

  it('asks each token program in turn, so Token-2022 accounts are read too', async () => {
    const asked: unknown[] = [];
    const rpc: Rpc = async (method, params, schema) => {
      asked.push([method, params]);
      const programId = (params[1] as { programId: string }).programId;
      return schema.parse({ value: [entry(programId === 'prog2022' ? MINT_B : MINT_A, '4')] });
    };
    const result = await recordWalletAccounts(rpc, WALLET, ['progToken', 'prog2022'], NOW);
    expect(asked).toEqual([
      ['getTokenAccountsByOwner', [WALLET, { programId: 'progToken' }, { encoding: 'jsonParsed' }]],
      ['getTokenAccountsByOwner', [WALLET, { programId: 'prog2022' }, { encoding: 'jsonParsed' }]],
    ]);
    expect(result.accounts).toEqual([
      { mint: MINT_A, amount: '4', decimals: 6 },
      { mint: MINT_B, amount: '4', decimals: 6 },
    ]);
  });
});

const STABLE = 'stablecoin';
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

describe('resolveMints', () => {
  it('follows a mint by its CoinGecko coin id, never by its symbol', async () => {
    const source = sourceOf({
      [MINT_A]: { id: 'coin-a', symbol: 'AAA' },
      [MINT_B]: { id: null, symbol: 'AAA' },
    });
    const result = await resolveMints(source, STABLE, [MINT_A, MINT_B], 2);
    expect(result.followed.map((t) => t.mint)).toEqual([MINT_A]);
    expect(result.uncovered).toEqual([MINT_B]);
  });

  it('leaves out a stablecoin by any of its categories, so a bridged or small one goes too', async () => {
    const source = sourceOf({
      [MINT_D]: { id: 'usd-coin', symbol: 'USD', categories: ['Stablecoins', 'USD Stablecoin'] },
      [MINT_B]: {
        id: 'tether-wormhole',
        symbol: 'USDT',
        categories: ['Solana Ecosystem', 'Bridged USDT', 'Bridged Stablecoin'],
      },
      [MINT_C]: { id: 'issuer', symbol: 'ISS', categories: ['Stablecoin Issuer'] },
      [MINT_A]: { id: 'coin-a', symbol: 'AAA' },
    });
    const result = await resolveMints(source, STABLE, [MINT_D, MINT_B, MINT_C, MINT_A], 2);
    expect(result.followed.map((t) => t.coingeckoId)).toEqual(['issuer', 'coin-a']);
    expect(result.uncovered).toEqual([]);
  });

  it('keeps a coin outside the stablecoin category, whatever its symbol says', async () => {
    const source = sourceOf({ [MINT_A]: { id: 'usd-lookalike', symbol: 'USD' } });
    expect((await resolveMints(source, STABLE, [MINT_A], 1)).followed).toHaveLength(1);
  });

  it('lists a mint with no token page, or a coin with no coin page, as uncovered', async () => {
    const source = sourceOf(
      {
        [MINT_B]: new HttpError(404, 'tokens', 'coingecko'),
        [MINT_A]: { id: 'gone', symbol: 'GONE' },
      },
      { gone: new HttpError(404, 'coins', 'coingecko') },
    );
    expect((await resolveMints(source, STABLE, [MINT_B, MINT_A, MINT_D], 1)).uncovered).toEqual([
      MINT_B,
      MINT_A,
      MINT_D,
    ]);
  });

  it('counts a rate-limited mint and goes on with the others', async () => {
    const source = sourceOf({
      [MINT_B]: new HttpError(429, 'tokens', 'coingecko'),
      [MINT_A]: { id: 'coin-a', symbol: 'AAA' },
    });
    const result = await resolveMints(source, STABLE, [MINT_B, MINT_A], 1);
    expect(result.rateLimited).toBe(1);
    expect(result.followed.map((t) => t.mint)).toEqual([MINT_A]);
  });

  it('counts a mint whose answer cannot be read and goes on with the others', async () => {
    const source = sourceOf({
      [MINT_B]: new SchemaError('Unexpected response from tokens: data.attributes.decimals'),
      [MINT_A]: { id: 'coin-a', symbol: 'AAA' },
    });
    const result = await resolveMints(source, STABLE, [MINT_B, MINT_A], 1);
    expect(result.unreadable).toBe(1);
    expect(result.uncovered).toEqual([]);
    expect(result.followed.map((t) => t.mint)).toEqual([MINT_A]);
  });

  it('fails on any other error, so an outage never reads as an empty wallet', async () => {
    const source = sourceOf({ [MINT_B]: new HttpError(500, 'tokens', 'coingecko') });
    await expect(resolveMints(source, STABLE, [MINT_B], 1)).rejects.toThrow(HttpError);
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

  it('follows the recorded demo wallet: every held mint is followed or listed, and an empty account is not looked up', async () => {
    const result = await followWallet(config(), DEMO_WALLET, { now: NOW });
    const held = balancesByMint(demoAccounts);
    const followed = result.followed.map((t) => t.mint);
    for (const mint of [...followed, ...result.uncovered]) expect(held.has(mint)).toBe(true);
    expect(result.followed.length + result.uncovered.length).toBe(held.size);
    expect(followedMints(await readFollowStore(storePath())).sort()).toEqual(followed.sort());
  });

  it('tells a wallet that holds nothing from a wallet that holds no coin to follow', async () => {
    const reader = (amount: string): WalletReader => ({
      tokenAccounts: async () => ({
        fetchedAt: NOW.toISOString(),
        accounts: [{ mint: MINT_A, amount, decimals: 6 }],
      }),
    });
    const coingecko = sourceOf({ [MINT_A]: { id: null, symbol: 'AAA' } });
    const empty = await previewWallet(config(), WALLET, { coingecko, reader: reader('0') });
    const unknown = await previewWallet(config(), WALLET, { coingecko, reader: reader('5') });
    expect(nothingToFollowLine(empty.held)).toBe('This wallet holds no tokens. Nothing to follow.');
    expect(nothingToFollowLine(unknown.held)).toContain('among the 1 token this wallet holds');
  });

  it('refuses an address that is not 32 bytes of base58, before any RPC call, and writes nothing', async () => {
    const reader: WalletReader = {
      tokenAccounts: async () => {
        throw new Error('the RPC was called');
      },
    };
    const wrongSize = [DEMO_WALLET.slice(0, -1), 'z'.repeat(44)];
    for (const bad of ['', 'hello', `${WALLET}0`, 'a'.repeat(31), '0'.repeat(40), ...wrongSize]) {
      await expect(followWallet(config(), bad, { reader })).rejects.toThrow(InvalidWalletError);
    }
    await expect(followWallet(config(), 'hello')).rejects.toThrow(
      'hello is not a Solana wallet address',
    );
    await expect(readFile(storePath())).rejects.toThrow();
  });

  it('replaces what was stored for the wallet when it is followed again', async () => {
    const reader = (
      accounts: { mint: string; amount: string; decimals: number }[],
    ): WalletReader => ({
      tokenAccounts: async () => ({ fetchedAt: NOW.toISOString(), accounts }),
    });
    const coingecko = sourceOf({
      [MINT_A]: { id: 'coin-a', symbol: 'AAA' },
      [MINT_B]: { id: 'coin-b', symbol: 'BBB' },
    });
    const both = reader([
      { mint: MINT_A, amount: '1', decimals: 6 },
      { mint: MINT_B, amount: '1', decimals: 6 },
    ]);
    await followWallet(config(), WALLET, { coingecko, now: NOW, reader: both });
    expect(followedMints(await readFollowStore(storePath())).sort()).toEqual([MINT_A, MINT_B]);
    await followWallet(config(), WALLET, {
      coingecko,
      now: NOW,
      reader: reader([{ mint: MINT_B, amount: '1', decimals: 6 }]),
    });
    expect(followedMints(await readFollowStore(storePath()))).toEqual([MINT_B]);
  });

  it('keeps a stored token that a rate-limited run could not look up, and drops one it checked', async () => {
    const held = (...mints: string[]): WalletReader => ({
      tokenAccounts: async () => ({
        fetchedAt: NOW.toISOString(),
        accounts: mints.map((mint) => ({ mint, amount: '1', decimals: 6 })),
      }),
    });
    const pages = {
      [MINT_A]: { id: 'coin-a', symbol: 'AAA' },
      [MINT_B]: { id: 'coin-b', symbol: 'BBB' },
      [MINT_C]: { id: 'coin-c', symbol: 'CCC' },
    };
    await followWallet(config(), WALLET, {
      coingecko: sourceOf(pages),
      now: NOW,
      reader: held(MINT_A, MINT_B, MINT_C),
    });
    // MINT_A is rate limited, MINT_B is no longer held, MINT_C is checked and found.
    const limited = sourceOf({ ...pages, [MINT_A]: new HttpError(429, 'tokens', 'coingecko') });
    const result = await followWallet(config(), WALLET, {
      coingecko: limited,
      now: NOW,
      reader: held(MINT_A, MINT_C),
    });
    expect(result.followed.map((token) => token.mint)).toEqual([MINT_C]);
    expect(result.kept.map((token) => token.mint)).toEqual([MINT_A]);
    expect(followedMints(await readFollowStore(storePath())).sort()).toEqual([MINT_A, MINT_C]);
  });

  describe('when the limit cuts the list', () => {
    const MINT_E = 'E'.repeat(44);
    // Raw base units say A, then D. Whole tokens say A, E, D. Value says B, C, A, then E, D.
    const accounts = [
      { mint: MINT_A, amount: '20000000000', decimals: 9 },
      { mint: MINT_B, amount: '2000000', decimals: 6 },
      { mint: MINT_C, amount: '1000000', decimals: 6 },
      { mint: MINT_D, amount: '3000000000', decimals: 9 },
      { mint: MINT_E, amount: '5000000', decimals: 6 },
    ];
    const reader: WalletReader = {
      tokenAccounts: async () => ({ fetchedAt: NOW.toISOString(), accounts }),
    };
    const batched = () => loadConfig({ COINGECKO_PRICE_BATCH: '2' });
    const run = async (prices: Record<string, string | null> | Error, maxMints: number) => {
      const asked: string[] = [];
      const priced: string[][] = [];
      const coingecko = {
        token: async (mint: string) => {
          asked.push(mint);
          throw new FixtureMissingError('none');
        },
        tokenPrices: async (mints: string[]) => {
          priced.push(mints);
          if (prices instanceof Error) throw prices;
          return { data: { data: { attributes: { token_prices: prices } } } };
        },
      } as unknown as CoingeckoSource;
      const result = await previewWallet(batched(), WALLET, { reader, coingecko, maxMints });
      return { asked: asked.sort(), priced, result };
    };

    it.each([
      {
        name: 'by value when CoinGecko prices the mints, unpriced ones last',
        prices: { [MINT_A]: '0.001', [MINT_B]: '100', [MINT_C]: '50', [MINT_E]: null },
        kept: [MINT_B, MINT_C],
      },
      {
        name: 'by token amount, not base units, when no price comes',
        prices: new HttpError(429, '/token_price', 'coingecko'),
        kept: [MINT_A, MINT_E],
      },
    ])('keeps $name', async ({ prices, kept }) => {
      const { asked, priced, result } = await run(prices, 2);
      expect(asked).toEqual([...kept].sort());
      expect(result.skipped).toBe(3);
      expect(priced.map((batch) => batch.length)).toEqual([2, 2, 1]);
    });

    it('asks for no price when every held mint is looked up anyway', async () => {
      const { priced, asked } = await run({}, 5);
      expect(priced).toEqual([]);
      expect(asked).toHaveLength(5);
    });
  });

  it('shows a preview without writing the store', async () => {
    const result = await previewWallet(config(), DEMO_WALLET);
    expect(result.wallet).toBe(DEMO_WALLET);
    await expect(readFile(storePath())).rejects.toThrow();
  });

  it('keeps every wallet when two follows run at once', async () => {
    const other = 'E'.repeat(44);
    const reader: WalletReader = {
      tokenAccounts: async () => ({ fetchedAt: NOW.toISOString(), accounts: [] }),
    };
    await Promise.all([
      followWallet(config(), DEMO_WALLET, { now: NOW }),
      followWallet(config(), other, { reader, now: NOW }),
    ]);
    expect(Object.keys((await readFollowStore(storePath())).wallets).sort()).toEqual(
      [DEMO_WALLET, other].sort(),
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
  it('lists the recorded wallet, and replays only a recorded one', async () => {
    expect(await demoWallets(demo)).toEqual([DEMO_WALLET]);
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

  it('does not keep a failure', async () => {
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
  });
});

describe('couldNotLookUpLine', () => {
  it.each([
    [
      'every mint rate limited',
      { held: 6, rateLimited: 6, unreadable: 0 },
      'Could not look up the 6 tokens this wallet holds: CoinGecko limited the calls. Nothing was followed. Run again later.',
    ],
    [
      'some mints rate limited',
      { held: 6, rateLimited: 4, unreadable: 0 },
      'Could not look up 4 of the 6 tokens this wallet holds: CoinGecko limited the calls. Nothing was followed. Run again later.',
    ],
    [
      'both causes',
      { held: 3, rateLimited: 2, unreadable: 1 },
      'Could not look up the 3 tokens this wallet holds: 2 because CoinGecko limited the calls, 1 because CoinGecko sent an answer the agent could not read. Nothing was followed. Run again later.',
    ],
    ['every lookup answered', { held: 6, rateLimited: 0, unreadable: 0 }, undefined],
  ])('says what was not looked up: %s', (_name, result, line) => {
    expect(couldNotLookUpLine(result)).toBe(line);
  });
});
