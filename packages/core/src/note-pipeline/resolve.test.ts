import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import { detectMoves } from '../detect/index.ts';
import {
  coingeckoSource,
  createCoingeckoSource,
  type Transport,
} from '../sources/coingecko/index.ts';
import { tempDir } from '../testing/temp-dir.ts';
import { fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';
import { HttpError } from '../util/net/http.ts';
import { AmbiguousTokenError, resolveMove, UnknownTokenError } from './resolve.ts';
import { wrappedForm } from './wrapped-form.ts';

const config = loadConfig({});
const MINT_A = 'A'.repeat(32);
const MINT_B = 'B'.repeat(32);

type Coin = { id: string; name: string; rank: number | null; mint?: string; symbol?: string };

function coinPage({ id, name, rank, mint, symbol = 'dup' }: Coin) {
  return {
    id,
    symbol: symbol.toLowerCase(),
    name,
    market_cap_rank: rank,
    asset_platform_id: mint ? 'solana' : 'ethereum',
    categories: [],
    platforms: mint ? { solana: mint } : { ethereum: '0x1' },
    links: { homepage: [], twitter_screen_name: null },
  };
}

/** A CoinGecko source whose search result and coin pages are the given coins. */
function sourceOf(coins: Coin[]) {
  const transport: Transport = async (request) => {
    const body = request.path.startsWith('/coins/markets')
      ? []
      : request.path === '/search'
        ? {
            coins: coins.map((c) => ({
              id: c.id,
              symbol: c.symbol ?? 'DUP',
              name: c.name,
              market_cap_rank: c.rank,
            })),
          }
        : coinPage(coins.find((c) => request.path === `/coins/${c.id}`) ?? coins[0] ?? fail());
    return request.schema.parse(body);
  };
  return createCoingeckoSource(config, transport);
}

function fail(): never {
  throw new Error('no coin');
}

describe('resolveMove by symbol', () => {
  it('refuses a symbol that matches two ranked Solana tokens and lists both mints', async () => {
    const source = sourceOf([
      { id: 'dup-one', name: 'Dup One', rank: 10, mint: MINT_A },
      { id: 'dup-two', name: 'Dup Two', rank: 20, mint: MINT_B },
    ]);
    const error = await resolveMove(config, source, 'DUP').catch((e: unknown) => e);
    expect(error).toBeInstanceOf(AmbiguousTokenError);
    const { message } = error as Error;
    expect(message).toContain(`Dup One (${MINT_A})`);
    expect(message).toContain(`Dup Two (${MINT_B})`);
    expect(message).not.toContain('\n');
  });

  it.each([
    [
      'a ranked coin has no Solana mint of its own',
      [
        { id: 'dup-eth', name: 'Dup Eth', rank: 10 },
        { id: 'dup-unranked', name: 'Dup Unranked', rank: null, mint: MINT_A },
      ],
      'DUP',
      /^CoinGecko ranks DUP, but not as a token with a Solana mint of its own .* wrapped form/,
    ],
    [
      'no coin is ranked',
      [{ id: 'dup-unranked', name: 'Dup Unranked', rank: null, mint: MINT_A }],
      'DUP',
      /^CoinGecko has no ranked Solana token with symbol DUP\. Pass its mint address \(base58, 32 to 44 characters\)\.$/,
    ],
    [
      'the input is neither a symbol nor a mint',
      [],
      'not-a-mint-0OIl',
      /^"not-a-mint-0OIl" is not a token symbol \(letters and digits\) or a Solana mint \(base58, 32 to 44 characters\)\.$/,
    ],
  ] as const)('says what is accepted when %s', async (_name, coins, query, message) => {
    const error = await resolveMove(config, sourceOf([...coins]), query).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnknownTokenError);
    expect((error as Error).message).toMatch(message);
  });
});

describe('the wrapped form of a native coin', () => {
  const wsol = { id: 'wrapped-sol', name: 'Wrapped SOL', symbol: 'WSOL', rank: null, mint: MINT_A };
  const form = (coins: Coin[]) => wrappedForm(sourceOf(coins), 'SOL', 'solana', 1);

  it('is the coin that wraps it on Solana, with the mint of its coin page', async () => {
    expect(await form([wsol])).toEqual({
      symbol: 'WSOL',
      name: 'Wrapped SOL',
      mint: MINT_A,
      coingeckoId: 'wrapped-sol',
    });
  });

  it.each([
    ['a bridged copy that is not named wrapped', [{ ...wsol, name: 'Wormhole Bridged WSOL' }]],
    ['a wrapped coin with no Solana mint', [{ ...wsol, mint: undefined }]],
    ['two wrapped coins on Solana', [wsol, { ...wsol, id: 'wrapped-sol-2', mint: MINT_B }]],
  ] as [string, Coin[]][])(
    'is none for %s: the coin is not replaced by a guess',
    async (_name, coins) => {
      expect(await form(coins)).toBeUndefined();
    },
  );
});

describe('resolveMove by mint', () => {
  it('says an address is not a token when CoinGecko has no token page for it', async () => {
    const transport: Transport = async (request) => {
      if (request.path.startsWith('/coins/markets')) return request.schema.parse([]);
      throw new HttpError(404, request.path, 'coingecko');
    };
    const error = await resolveMove(
      config,
      createCoingeckoSource(config, transport),
      '11111111111111111111111111111111',
    ).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(UnknownTokenError);
    expect((error as Error).message).toBe(
      '11111111111111111111111111111111 is not a Solana token that CoinGecko lists. Check the address.',
    );
  });
});

describe('resolveMove in a window', () => {
  it.each(['1h', '6h', '24h'] as const)(
    'reports the change over %s when that window is asked for',
    async (window) => {
      const { tokens } = await readManifest(fixturesRoot(config));
      const [recorded] = tokens;
      if (!recorded) throw new Error('the fixture manifest lists no token');
      const move = await resolveMove(
        config,
        coingeckoSource(config),
        recorded.mint,
        new Date(),
        window,
      );
      expect(move.window).toBe(window);
    },
  );
});

describe('resolveMove and the detector', () => {
  it('chooses the window the detector reports for the same token', async () => {
    const dataDir = await tempDir('movers-resolve-');
    const demo = loadConfig({ MOVERS_DATA_DIR: dataDir });
    const source = coingeckoSource(demo);
    const { tokens } = await readManifest(fixturesRoot(demo));
    const recorded = new Set(tokens.map((token) => token.mint));
    // Demo mode can only explain a token with a recorded token page.
    const detected = (await detectMoves(demo, source, { warn: () => {} })).filter((move) =>
      recorded.has(move.token.mint),
    );
    expect(detected.length).toBeGreaterThan(0);
    for (const move of detected) {
      const explained = await resolveMove(demo, source, move.token.mint);
      expect([explained.window, explained.changePct, explained.trigger]).toEqual([
        move.window,
        move.changePct,
        move.trigger,
      ]);
    }
  });
});
