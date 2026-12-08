import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ConfigError, loadConfig } from '../config.ts';
import { FixtureMissingError, fixturesRoot, listFixtureIds } from '../fixtures.ts';
import { HttpError } from '../http.ts';
import type { Move } from '../model.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { saveWalletFollow } from '../wallet/store.ts';
import type { Candidate } from './candidates.ts';
import { detectMoves, scanMoves } from './detect.ts';
import type { SeenEntry } from './seen.ts';
import { reportedEntries, selectMoves } from './select.ts';

const NOW = new Date('2026-12-08T12:00:00.000Z');
const THRESHOLD = 15;
const { windowsSec } = loadConfig({}).detector;

function candidate(overrides: Partial<Candidate> & { mint?: string } = {}): Candidate {
  const { mint = '1'.repeat(32), ...rest } = overrides;
  return {
    trigger: 'gainers_losers',
    token: { symbol: 'AAA', name: 'Alpha', mint },
    window: '1h',
    changePct: THRESHOLD,
    ...rest,
  };
}

function select(candidates: Candidate[], seen: SeenEntry[] = []): Move[] {
  return selectMoves(candidates, { thresholdPct: THRESHOLD, windowsSec, seen, now: NOW });
}

describe('selectMoves threshold', () => {
  it.each([
    ['just below', THRESHOLD - 0.01, 0],
    ['at', THRESHOLD, 1],
    ['just above', THRESHOLD + 0.01, 1],
    ['at, falling', -THRESHOLD, 1],
    ['just below, falling', -(THRESHOLD - 0.01), 0],
  ])('%s the threshold', (_name, changePct, count) => {
    expect(select([candidate({ changePct })])).toHaveLength(count);
  });

  it('ranks by the size of the change, rises and falls together', () => {
    const moves = select([
      candidate({ mint: 'a'.repeat(32), changePct: 20 }),
      candidate({ mint: 'b'.repeat(32), changePct: -40 }),
      candidate({ mint: 'c'.repeat(32), changePct: 30 }),
    ]);
    expect(moves.map((m) => m.changePct)).toEqual([-40, 30, 20]);
  });
});

describe('selectMoves dedup', () => {
  it('keeps one move for a token that two triggers found: the larger change', () => {
    const moves = select([
      candidate({ trigger: 'followed', changePct: 20 }),
      candidate({ trigger: 'gainers_losers', changePct: -50 }),
      candidate({ trigger: 'trending_pool', changePct: 30 }),
    ]);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ trigger: 'gainers_losers', changePct: -50 });
  });

  it('prefers the followed trigger when two triggers report the same change', () => {
    const moves = select([
      candidate({ trigger: 'gainers_losers', changePct: 20 }),
      candidate({ trigger: 'followed', changePct: 20 }),
    ]);
    expect(moves.map((m) => m.trigger)).toEqual(['followed']);
  });

  it('keeps one move per token across windows: the largest change', () => {
    const moves = select([
      candidate({ window: '1h', changePct: 20 }),
      candidate({ window: '6h', changePct: 35 }),
      candidate({ window: '24h', changePct: 25 }),
    ]);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ window: '6h', changePct: 35 });
  });
});

describe('reportedEntries', () => {
  it('records every window of a reported token that is over the threshold, and no other', () => {
    const mint = '1'.repeat(32);
    const candidates = [
      candidate({ mint, window: '1h', changePct: 20 }),
      candidate({ mint, window: '6h', changePct: 35 }),
      candidate({ mint, window: '24h', changePct: THRESHOLD - 1 }),
      candidate({ mint: '2'.repeat(32), window: '1h', changePct: THRESHOLD - 1 }),
    ];
    const options = { thresholdPct: THRESHOLD, windowsSec, seen: [], now: NOW };
    const entries = reportedEntries(selectMoves(candidates, options), candidates, options);
    expect(entries.map((e) => [e.mint, e.window]).sort()).toEqual([
      [mint, '1h'],
      [mint, '6h'],
    ]);
  });

  it('keeps a token quiet on the next run, whatever its window', () => {
    const mint = '1'.repeat(32);
    const candidates = [
      candidate({ mint, window: '1h', changePct: 20 }),
      candidate({ mint, window: '24h', changePct: 35 }),
    ];
    const options = { thresholdPct: THRESHOLD, windowsSec, seen: [], now: NOW };
    const seen = reportedEntries(selectMoves(candidates, options), candidates, options);
    expect(selectMoves(candidates, { ...options, seen })).toEqual([]);
  });
});

describe('selectMoves seen-state', () => {
  const mint = '1'.repeat(32);
  const reportedAt = (secondsAgo: number) =>
    new Date(NOW.getTime() - secondsAgo * 1000).toISOString();

  it('skips a token reported inside its window', () => {
    const seen: SeenEntry[] = [
      { mint, window: '1h', reportedAt: reportedAt(windowsSec['1h'] - 1) },
    ];
    expect(select([candidate({ mint })], seen)).toEqual([]);
  });

  it('reports it again once the window has passed', () => {
    const seen: SeenEntry[] = [{ mint, window: '1h', reportedAt: reportedAt(windowsSec['1h']) }];
    expect(select([candidate({ mint })], seen)).toHaveLength(1);
  });

  it('does not mix windows or tokens', () => {
    const seen: SeenEntry[] = [{ mint, window: '1h', reportedAt: reportedAt(1) }];
    const moves = select(
      [
        candidate({ mint, window: '1h', changePct: 90 }),
        candidate({ mint, window: '24h', changePct: 20 }),
        candidate({ mint: '2'.repeat(32), window: '1h', changePct: 40 }),
      ],
      seen,
    );
    expect(moves.map((m) => [m.token.mint, m.window])).toEqual([
      ['2'.repeat(32), '1h'],
      [mint, '24h'],
    ]);
  });
});

/** The recorded set may hold no coin page, so a stub serves the pages these tests read: coin id to mint. */
function coinPages(pages: Record<string, string>): CoingeckoSource['coin'] {
  return async (id) => {
    const mint = pages[id];
    if (!mint) throw new FixtureMissingError(`coins/${id}.json`);
    return {
      data: { platforms: { solana: mint } },
      endpoint: '/coins/x',
      pageUrl: 'https://example.com',
      fixture: `coins/${id}.json`,
    } as unknown as Awaited<ReturnType<CoingeckoSource['coin']>>;
  };
}

describe('detectMoves on the recorded fixtures', () => {
  let dir: string;
  const demo = loadConfig({});
  const root = `${fixturesRoot(demo)}/coingecko`;

  const warn = vi.fn<(message: string) => void>();

  beforeEach(async () => {
    warn.mockClear();
    dir = await mkdtemp(join(tmpdir(), 'movers-detect-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  function configFor(env: Record<string, string> = {}) {
    return loadConfig({ MOVERS_DATA_DIR: dir, MOVE_THRESHOLD_PCT: '10', ...env });
  }

  it('finds one move per token, reports it once, and forgets it after the window', async () => {
    const config = configFor();
    const source = coingeckoSource(config);
    const first = await detectMoves(config, source, { now: NOW, warn });

    expect(first.length).toBeGreaterThan(0);
    const mints = first.map((m) => m.token.mint);
    expect(new Set(mints).size).toBe(mints.length);
    for (const move of first) {
      expect(Math.abs(move.changePct)).toBeGreaterThanOrEqual(config.detector.thresholdPct);
      expect(move.detectedAt).toBe(NOW.toISOString());
    }
    expect(first.map((m) => Math.abs(m.changePct))).toEqual(
      first.map((m) => Math.abs(m.changePct)).sort((a, b) => b - a),
    );

    expect(
      await detectMoves(config, source, { now: new Date(NOW.getTime() + 1000), warn }),
    ).toEqual([]);

    const later = new Date(NOW.getTime() + (windowsSec['24h'] + 1) * 1000);
    expect((await detectMoves(config, source, { now: later, warn })).length).toBe(first.length);
  });

  it('reports a move again until it is committed', async () => {
    const config = configFor();
    const source = coingeckoSource(config);
    const first = await scanMoves(config, source, { now: NOW, warn });
    const [done, ...failed] = first.moves;
    if (!done || failed.length === 0) throw new Error('needs two fixture moves');
    await first.commit(done);

    const again = await scanMoves(config, source, { now: new Date(NOW.getTime() + 1000), warn });
    expect(again.moves.map((m) => m.token.mint)).toEqual(failed.map((m) => m.token.mint));
  });

  it('starts from an empty state when the seen file is broken', async () => {
    const config = configFor();
    const source = coingeckoSource(config);
    await mkdir(dir, { recursive: true });
    const file = join(dir, config.detector.seenFile);
    await writeFile(file, '{"seen": [{"mint": 1}]}');

    const moves = await detectMoves(config, source, { now: NOW, warn });
    expect(moves.length).toBeGreaterThan(0);
    const { seen } = JSON.parse(await readFile(file, 'utf8')) as { seen: SeenEntry[] };
    for (const move of moves) {
      expect(seen.some((e) => e.mint === move.token.mint && e.window === move.window)).toBe(true);
    }
  });

  it('checks followed tokens even when no list contains them', async () => {
    const [mint] = await listFixtureIds(root, 'token_pools');
    if (!mint) throw new Error('fixtures are empty');
    const config = configFor({ FOLLOWED_TOKENS: mint, MOVE_THRESHOLD_PCT: '0.001' });
    const real = coingeckoSource(config);
    const source: CoingeckoSource = {
      ...real,
      markets: async () => ({ ...(await real.markets()), data: [] }),
      trendingPools: async (duration) => {
        const pools = await real.trendingPools(duration);
        return { ...pools, data: { data: [] } };
      },
    };

    const moves = await detectMoves(config, source, { now: NOW, warn });
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => m.trigger === 'followed' && m.token.mint === mint)).toBe(true);
  });

  describe('followed wallets', () => {
    async function followedOnly(extra: Record<string, string>) {
      const [mint] = await listFixtureIds(root, 'token_pools');
      if (!mint) throw new Error('fixtures are empty');
      const config = configFor({ MOVE_THRESHOLD_PCT: '0.001', ...extra });
      const real = coingeckoSource(config);
      const source: CoingeckoSource = {
        ...real,
        markets: async () => ({ ...(await real.markets()), data: [] }),
        trendingPools: async (duration) => ({
          ...(await real.trendingPools(duration)),
          data: { data: [] },
        }),
      };
      return { config, source, mint };
    }

    it('also watches the tokens a followed wallet holds', async () => {
      const { config, source, mint } = await followedOnly({});
      await saveWalletFollow(
        join(dir, config.wallet.followedFile),
        '1'.repeat(32),
        [{ mint, coingeckoId: 'any', symbol: 'ANY', name: 'Any' }],
        NOW,
      );
      const moves = await detectMoves(config, source, { now: NOW, warn });
      expect(moves.length).toBeGreaterThan(0);
      expect(moves.every((m) => m.trigger === 'followed' && m.token.mint === mint)).toBe(true);
    });

    it('keeps FOLLOWED_TOKENS when the followed-wallets file is damaged, and says so', async () => {
      const [mint] = await listFixtureIds(root, 'token_pools');
      const { config, source } = await followedOnly({ FOLLOWED_TOKENS: mint ?? '' });
      await mkdir(dir, { recursive: true });
      await writeFile(join(dir, config.wallet.followedFile), 'not json');
      const moves = await detectMoves(config, source, { now: NOW, warn });
      expect(moves.length).toBeGreaterThan(0);
      expect(warn).toHaveBeenCalledWith('detector: skipped followed wallets: FollowStoreError');
    });
  });

  it('finds a gainer or loser through its coin page, and skips a coin with no fixture', async () => {
    const [mint] = await listFixtureIds(root, 'tokens');
    if (!mint) throw new Error('fixtures are empty');
    const coinId = 'coin-a';
    const config = configFor({ MOVE_THRESHOLD_PCT: '15' });
    const real = coingeckoSource(config);
    const row = (id: string, change1h: number) => ({
      id,
      symbol: id,
      name: id,
      current_price: null,
      market_cap: null,
      total_volume: null,
      price_change_percentage_1h_in_currency: change1h,
      price_change_percentage_24h_in_currency: null,
      last_updated: NOW.toISOString(),
    });
    const source: CoingeckoSource = {
      ...real,
      markets: async () => ({
        ...(await real.markets()),
        data: [row(coinId, -30), row('coin-without-fixture', 40)],
      }),
      trendingPools: async (duration) => ({
        ...(await real.trendingPools(duration)),
        data: { data: [] },
      }),
      coin: coinPages({ [coinId]: mint }),
    };

    const moves = await detectMoves(config, source, { now: NOW, warn });
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      trigger: 'gainers_losers',
      window: '1h',
      changePct: -30,
      token: { mint, coingeckoId: coinId },
    });
  });

  it('skips a followed token that fails and still reports the others', async () => {
    const [mint] = await listFixtureIds(root, 'token_pools');
    if (!mint) throw new Error('fixtures are empty');
    const unknownMint = '1'.repeat(32);
    const config = configFor({
      FOLLOWED_TOKENS: `${unknownMint},${mint}`,
      MOVE_THRESHOLD_PCT: '0.001',
    });
    const real = coingeckoSource(config);
    const source: CoingeckoSource = {
      ...real,
      markets: async () => ({ ...(await real.markets()), data: [] }),
      trendingPools: async (duration) => ({
        ...(await real.trendingPools(duration)),
        data: { data: [] },
      }),
    };

    const moves = await detectMoves(config, source, { now: NOW, warn });
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => m.token.mint === mint)).toBe(true);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn).toHaveBeenCalledWith('detector: skipped followed token: FixtureError');
  });

  it('skips a coin lookup that fails and still reports the other coins', async () => {
    const config = configFor({ MOVE_THRESHOLD_PCT: '15' });
    const real = coingeckoSource(config);
    const [mint] = await listFixtureIds(root, 'tokens');
    if (!mint) throw new Error('fixtures are empty');
    const [goodId, failingId] = ['coin-a', 'coin-b'] as const;
    const pages = coinPages({ [goodId]: mint, [failingId]: mint });
    const row = (id: string, change1h: number) => ({
      id,
      symbol: id,
      name: id,
      current_price: null,
      market_cap: null,
      total_volume: null,
      price_change_percentage_1h_in_currency: change1h,
      price_change_percentage_24h_in_currency: null,
      last_updated: NOW.toISOString(),
    });
    const source: CoingeckoSource = {
      ...real,
      markets: async () => ({
        ...(await real.markets()),
        data: [row(failingId, 60), row(goodId, 30)],
      }),
      trendingPools: async (duration) => ({
        ...(await real.trendingPools(duration)),
        data: { data: [] },
      }),
      coin: async (id) => {
        if (id === failingId) throw new HttpError(429, '/coins/x');
        return pages(id);
      },
    };

    const moves = await detectMoves(config, source, { now: NOW, warn });
    expect(moves.map((m) => m.token.coingeckoId)).toEqual([goodId]);
    expect(warn).toHaveBeenCalledWith('detector: skipped coin lookup: HttpError');
  });

  it('keeps going when a whole trigger fails', async () => {
    const config = configFor();
    const real = coingeckoSource(config);
    const source: CoingeckoSource = {
      ...real,
      markets: async () => {
        throw new HttpError(500, '/coins/markets');
      },
    };

    const moves = await detectMoves(config, source, { now: NOW, warn });
    expect(moves.length).toBeGreaterThan(0);
    expect(warn).toHaveBeenCalledWith('detector: skipped markets: HttpError');
  });

  it('refuses a followed token that is not a Solana mint', () => {
    expect(() => loadConfig({ FOLLOWED_TOKENS: 'not-a-mint' })).toThrow(ConfigError);
  });
});
