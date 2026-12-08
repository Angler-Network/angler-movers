import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot, listFixtureIds } from '../fixtures.ts';
import type { Move } from '../model.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import type { Candidate } from './candidates.ts';
import { detectMoves } from './detect.ts';
import type { SeenEntry } from './seen.ts';
import { selectMoves } from './select.ts';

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
  it('keeps one move for a token that two triggers found, and prefers the followed trigger', () => {
    const moves = select([
      candidate({ trigger: 'gainers_losers', changePct: 50 }),
      candidate({ trigger: 'trending_pool', changePct: 30 }),
      candidate({ trigger: 'followed', changePct: 20 }),
    ]);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({ trigger: 'followed', changePct: 20 });
  });

  it('keeps the same token once per window', () => {
    const moves = select([candidate({ window: '1h' }), candidate({ window: '24h' })]);
    expect(moves.map((m) => m.window).sort()).toEqual(['1h', '24h']);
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
    const moves = select([
      candidate({ mint, window: '24h' }),
      candidate({ mint: '2'.repeat(32), window: '1h' }),
    ]);
    expect(moves).toHaveLength(2);
    expect(select([candidate({ mint, window: '24h' })], seen)).toHaveLength(1);
  });
});

describe('detectMoves on the recorded fixtures', () => {
  let dir: string;
  const demo = loadConfig({});
  const root = `${fixturesRoot(demo)}/coingecko`;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), 'movers-detect-'));
  });
  afterEach(() => rm(dir, { recursive: true, force: true }));

  function configFor(env: Record<string, string> = {}) {
    return loadConfig({ MOVERS_DATA_DIR: dir, MOVE_THRESHOLD_PCT: '10', ...env });
  }

  it('finds moves over the threshold, one per token and window, and reports each once', async () => {
    const config = configFor();
    const source = coingeckoSource(config);
    const first = await detectMoves(config, source, NOW);

    expect(first.length).toBeGreaterThan(0);
    const keys = first.map((m) => `${m.token.mint}:${m.window}`);
    expect(new Set(keys).size).toBe(keys.length);
    for (const move of first) {
      expect(Math.abs(move.changePct)).toBeGreaterThanOrEqual(config.detector.thresholdPct);
      expect(move.detectedAt).toBe(NOW.toISOString());
    }
    expect(first.map((m) => Math.abs(m.changePct))).toEqual(
      first.map((m) => Math.abs(m.changePct)).sort((a, b) => b - a),
    );

    expect(await detectMoves(config, source, new Date(NOW.getTime() + 1000))).toEqual([]);
    const later = new Date(NOW.getTime() + (windowsSec['24h'] + 1) * 1000);
    expect((await detectMoves(config, source, later)).length).toBe(first.length);
  });

  it('starts from an empty state when the seen file is broken', async () => {
    const config = configFor();
    const source = coingeckoSource(config);
    await mkdir(dir, { recursive: true });
    const file = join(dir, config.detector.seenFile);
    await writeFile(file, '{"seen": [{"mint": 1}]}');

    const moves = await detectMoves(config, source, NOW);
    expect(moves.length).toBeGreaterThan(0);
    expect(JSON.parse(await readFile(file, 'utf8')).seen.length).toBe(moves.length);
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

    const moves = await detectMoves(config, source, NOW);
    expect(moves.length).toBeGreaterThan(0);
    expect(moves.every((m) => m.trigger === 'followed' && m.token.mint === mint)).toBe(true);
  });

  it('finds a gainer or loser through its coin page, and skips a coin with no fixture', async () => {
    const [coinId] = await listFixtureIds(root, 'coins');
    if (!coinId) throw new Error('fixtures are empty');
    const config = configFor({ MOVE_THRESHOLD_PCT: '15' });
    const real = coingeckoSource(config);
    const coin = await real.coin(coinId);
    const mint = coin.data.platforms[config.coingecko.network];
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
    };

    const moves = await detectMoves(config, source, NOW);
    expect(moves).toHaveLength(1);
    expect(moves[0]).toMatchObject({
      trigger: 'gainers_losers',
      window: '1h',
      changePct: -30,
      token: { mint, coingeckoId: coinId },
    });
  });
});
