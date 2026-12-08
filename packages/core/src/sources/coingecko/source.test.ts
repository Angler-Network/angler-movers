import { readdir, readFile } from 'node:fs/promises';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config.ts';
import { fixturesRoot, listFixtureIds } from '../../fixtures.ts';
import { SchemaError } from '../../http.ts';
import {
  coingeckoSource,
  createCoingeckoSource,
  fixtureDirs,
  liveTransport,
  type TrendingDuration,
} from './index.ts';
import { marketsSchema } from './schemas.ts';

const demo = loadConfig({});
const root = `${fixturesRoot(demo)}/coingecko`;

afterEach(() => vi.unstubAllGlobals());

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
    const [pool, timeframe] = (poolAndTimeframe ?? '').split('.');
    if (!mint || !pool || !timeframe || !duration || !coinId) throw new Error('fixtures are empty');

    const results = await Promise.all([
      source.markets(),
      source.trendingPools(duration as TrendingDuration),
      source.token(mint),
      source.tokenInfo(mint),
      source.tokenPools(mint),
      source.ohlcv(pool, { timeframe: timeframe as 'hour', aggregate: 1, limit: 24 }),
      source.trades(pool),
      source.coin(coinId),
    ]);
    for (const result of results) {
      expect(result.pageUrl).toMatch(/^https:\/\//);
      expect(result.endpoint).toMatch(/^\//);
    }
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

    const first = await source.markets();
    await source.markets();

    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).not.toContain('key-that-must-not-leak');
    expect(init.headers).toMatchObject({ 'x-cg-pro-api-key': 'key-that-must-not-leak' });
    expect(first.endpoint).not.toContain('key-that-must-not-leak');
    expect(marketsSchema.safeParse(first.data).success).toBe(true);
  });
});
