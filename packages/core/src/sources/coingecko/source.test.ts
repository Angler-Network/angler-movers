import { readdir, readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigError, loadConfig } from '../../config.ts';
import { FixtureError, fixturesRoot, listFixtureIds } from '../../fixtures.ts';
import { SchemaError } from '../../http.ts';
import {
  coingeckoSource,
  createCoingeckoSource,
  fixtureDirs,
  InvalidIdError,
  liveTransport,
} from './index.ts';
import { marketsSchema, ohlcvTimeframeSchema, trendingDurationSchema } from './schemas.ts';

const demo = loadConfig({});
const root = `${fixturesRoot(demo)}/coingecko`;

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('recorded fixtures', () => {
  it('every fixture file still parses with the schema of its route', async () => {
    const dirs = await readdir(root);
    expect(dirs.sort()).toEqual(Object.keys(fixtureDirs).sort());
    for (const [dir, schema] of Object.entries(fixtureDirs)) {
      const names = await readdir(`${root}/${dir}`);
      expect(names.length, `no fixture in ${dir}`).toBeGreaterThan(0);
      for (const name of names) {
        const json = JSON.parse(await readFile(`${root}/${dir}/${name}`, 'utf8'));
        const result = schema.safeParse(json);
        expect(result.success, `${dir}/${name}`).toBe(true);
      }
    }
  });

  it('the fixture source answers every route with a source to cite', async () => {
    const source = coingeckoSource(demo);
    const [mint] = await listFixtureIds(root, 'tokens');
    const [poolAndTimeframe] = await listFixtureIds(root, 'ohlcv');
    const [duration] = await listFixtureIds(root, 'trending_pools');
    const [coinId] = await listFixtureIds(root, 'coins');
    const [pool, timeframeName] = (poolAndTimeframe ?? '').split('.');
    if (!mint || !pool || !timeframeName || !duration || !coinId) {
      throw new Error('fixtures are empty');
    }
    const timeframe = ohlcvTimeframeSchema.parse(timeframeName);

    const results = await Promise.all([
      source.markets(),
      source.trendingPools(trendingDurationSchema.parse(duration)),
      source.token(mint),
      source.tokenInfo(mint),
      source.tokenPools(mint),
      source.ohlcv(pool, { timeframe, aggregate: 1, limit: 24 }),
      source.trades(pool),
      source.coin(coinId),
    ]);
    for (const result of results) {
      expect(result.pageUrl).toMatch(/^https:\/\//);
      expect(result.endpoint).toMatch(/^\//);
    }
  });
});

describe('markets', () => {
  it('leaves out stablecoins and ranks by the largest change', async () => {
    const source = coingeckoSource(demo);
    const [movers, category, stablecoins] = await Promise.all([
      source.markets(),
      source.categoryMarkets(),
      source.stablecoins(),
    ]);
    const stable = new Set(stablecoins.data.map((coin) => coin.id));
    expect(category.data.some((coin) => stable.has(coin.id))).toBe(true);
    expect(movers.data.some((coin) => stable.has(coin.id))).toBe(false);

    const size = (coin: (typeof movers.data)[number]) =>
      Math.max(
        Math.abs(coin.price_change_percentage_1h_in_currency ?? 0),
        Math.abs(coin.price_change_percentage_24h_in_currency ?? 0),
      );
    const sizes = movers.data.map(size);
    expect(sizes).toEqual([...sizes].sort((a, b) => b - a));
    expect(movers.endpoint).toBe(category.endpoint);
  });
});

describe('ids at the source boundary', () => {
  it('rejects an id that would change the route or leave the fixtures directory', async () => {
    const source = coingeckoSource(demo);
    const ohlcv = { timeframe: 'hour', aggregate: 1, limit: 24 } as const;
    await expect(source.token('../../config')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(source.tokenInfo('abc/info?x=1')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(source.tokenPools('')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(source.trades('../trades')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(source.ohlcv('a/b', ohlcv)).rejects.toBeInstanceOf(InvalidIdError);
    await expect(source.coin('../coins/x')).rejects.toBeInstanceOf(InvalidIdError);
    await expect(source.coin('Bad_Id')).rejects.toBeInstanceOf(InvalidIdError);
  });

  it('names the fixture that is missing in demo mode', async () => {
    const source = coingeckoSource(demo);
    const mint = '1'.repeat(32);
    const error = await source.token(mint).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(FixtureError);
    expect((error as Error).message).toContain(`tokens/${mint}.json`);
  });
});

describe('live transport', () => {
  const live = loadConfig({
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'key-that-must-not-leak',
    LLM_BASE_URL: 'https://llm.example.com/v1',
    LLM_API_KEY: 'x',
    LLM_MODEL: 'x',
  });

  it('rejects a payload that does not match the schema', async () => {
    vi.stubGlobal('fetch', async () => Response.json([{ id: 7 }]));
    const source = createCoingeckoSource(live, liveTransport(live));
    await expect(source.markets()).rejects.toBeInstanceOf(SchemaError);
  });

  it('sends the key in a header only, caches, and reports a key-free endpoint', async () => {
    const fetchMock = vi.fn(async () => Response.json([]));
    vi.stubGlobal('fetch', fetchMock);
    const source = createCoingeckoSource(live, liveTransport(live));

    const first = await source.categoryMarkets();
    await source.categoryMarkets();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('key-that-must-not-leak');
    expect(init.headers).toMatchObject({ 'x-cg-pro-api-key': 'key-that-must-not-leak' });
    expect(first.endpoint).not.toContain('key-that-must-not-leak');
    expect(marketsSchema.safeParse(first.data).success).toBe(true);
  });

  it('fetches again once the cache entry has expired', async () => {
    vi.useFakeTimers();
    const fetchMock = vi.fn(async () => Response.json([]));
    vi.stubGlobal('fetch', fetchMock);
    const source = createCoingeckoSource(live, liveTransport(live));
    const ttlMs = live.coingecko.cacheTtlSec * 1000;

    await source.categoryMarkets();
    vi.advanceTimersByTime(ttlMs - 1);
    await source.categoryMarkets();
    expect(fetchMock).toHaveBeenCalledTimes(1);

    vi.advanceTimersByTime(1);
    await source.categoryMarkets();
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('refuses to start without a key', () => {
    const keyless = { ...demo, demoMode: false } as const;
    expect(() => liveTransport(keyless)).toThrow(ConfigError);
  });
});
