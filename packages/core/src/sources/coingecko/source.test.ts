import { afterEach, describe, expect, it, vi } from 'vitest';
import { ConfigError, loadConfig } from '../../config/config.ts';
import { errorName } from '../../util/error-name.ts';
import { FixtureError } from '../../util/files/fixtures.ts';
import { SchemaError } from '../../util/net/http.ts';
import { coingeckoSource, createCoingeckoSource, InvalidIdError, liveTransport } from './index.ts';
import {
  marketsSchema,
  tokenInfoSchema,
  tokenPoolsSchema,
  tokenSchema,
  trendingPoolsSchema,
} from './schemas.ts';

const demo = loadConfig({});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('token', () => {
  // The answer for a dead token, as CoinGecko sent it for 66cTqfiLaJfroyPWPpdBFn1pNrGAz174KpGCixwquxct.
  const deadToken = {
    data: {
      id: 'solana_66cTqfiLaJfroyPWPpdBFn1pNrGAz174KpGCixwquxct',
      type: 'token',
      attributes: {
        address: '66cTqfiLaJfroyPWPpdBFn1pNrGAz174KpGCixwquxct',
        name: 'pimpcoin',
        symbol: 'pimp',
        decimals: 6,
        image_url: 'https://assets.geckoterminal.com/2nh4nw9hi78d3e18i3g323c75elm',
        coingecko_coin_id: null,
        total_supply: '958700639633345.0',
        normalized_total_supply: '958700639.633345',
        price_usd: null,
        fdv_usd: null,
        total_reserve_in_usd: null,
        volume_usd: { h24: null },
        market_cap_usd: null,
      },
      relationships: { top_pools: { data: [] } },
    },
  };

  it('reads a dead token whose price, FDV and volume are null', () => {
    expect(tokenSchema.safeParse(deadToken).success).toBe(true);
  });

  it('names the failing field when an answer does not match, on one line', async () => {
    const live = loadConfig({
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'key-that-must-not-leak',
      LLM_BASE_URL: 'https://llm.example.com/v1',
      LLM_API_KEY: 'x',
      LLM_MODEL: 'x',
    });
    const broken = structuredClone(deadToken);
    (broken.data.attributes as Record<string, unknown>).decimals = 'six';
    vi.stubGlobal('fetch', async () => Response.json(broken));
    const source = createCoingeckoSource(live, liveTransport(live));
    const error = await source
      .token('66cTqfiLaJfroyPWPpdBFn1pNrGAz174KpGCixwquxct')
      .catch((e) => e);
    expect(error).toBeInstanceOf(SchemaError);
    expect(error.message).toContain('data.attributes.decimals');
    expect(error.message).not.toContain('\n');
    expect(errorName(error)).toBe('SchemaError at data.attributes.decimals');
  });
});

describe('the picture of a token', () => {
  // CoinGecko answers a bare file name for a token that has no picture.
  const bare = 'missing_large.png';
  const token = (image: unknown) => ({
    id: 'solana_x',
    type: 'token',
    attributes: {
      address: 'x',
      name: 'x',
      symbol: 'x',
      coingecko_coin_id: null,
      ...(image !== undefined && { image_url: image }),
    },
  });
  const trending = (image: unknown) => ({
    data: [],
    included: [token('https://assets.geckoterminal.com/a'), token(image)],
  });

  it.each([
    ['a bare file name', bare],
    ['null', null],
    ['a number', 3],
    ['an absent key', undefined],
  ])('drops only the picture, not the response, for %s', (_name, image) => {
    const parsed = trendingPoolsSchema.safeParse(trending(image));
    expect(parsed.success).toBe(true);
    const [kept, dropped] = parsed.data?.included ?? [];
    expect(kept?.attributes.image_url).toBe('https://assets.geckoterminal.com/a');
    expect(dropped?.attributes.image_url).toBeUndefined();
    expect(dropped?.attributes.symbol).toBe('x');
  });

  it('drops a bare file name in the markets list as well', () => {
    const row = {
      id: 'a',
      symbol: 'a',
      name: 'a',
      image: bare,
      current_price: null,
      market_cap: null,
      total_volume: null,
      price_change_percentage_1h_in_currency: null,
      price_change_percentage_24h_in_currency: null,
      last_updated: '2026-12-08T10:00:00.000Z',
    };
    const parsed = marketsSchema.safeParse([row]);
    expect(parsed.success).toBe(true);
    expect(parsed.data?.[0]?.image).toBeUndefined();
  });
});

describe('pools of a token', () => {
  const pool = (reserve: string | null) => ({
    id: 'solana_P',
    attributes: {
      address: 'P',
      name: 'WMTx / USDC',
      pool_created_at: '2026-12-01T00:00:00Z',
      base_token_price_usd: '100',
      fdv_usd: null,
      market_cap_usd: null,
      reserve_in_usd: reserve,
      price_change_percentage: { h1: '0', h6: '0', h24: '0' },
      volume_usd: { h1: '0', h6: '0', h24: '0' },
      transactions: { h1: { buys: 0, sells: 0 }, h24: { buys: 0, sells: 0 } },
    },
    relationships: { base_token: { data: { id: 'solana_M' } } },
  });

  it('reads the other pools when one has no reserve figure (the WMTx xStock answer)', () => {
    const parsed = tokenPoolsSchema.safeParse({ data: [pool('1000.5'), pool(null)] });
    expect(parsed.data?.data.map((p) => p.attributes.reserve_in_usd)).toEqual([1000.5, null]);
  });
});

describe('token info', () => {
  it('reads a distribution with no 21 to 40 share, which a token with 20 holders or fewer has', () => {
    const info = {
      data: {
        attributes: {
          address: 'a',
          name: 'n',
          symbol: 's',
          coingecko_coin_id: null,
          mint_authority: null,
          freeze_authority: null,
          holders: {
            count: 19,
            distribution_percentage: {
              top_10: '88.3',
              '11_20': '0.0',
              '21_40': null,
              rest: '11.7',
            },
            last_updated: '2026-12-08T10:00:00Z',
          },
        },
      },
    };
    expect(tokenInfoSchema.safeParse(info).success).toBe(true);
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
    await expect(source.topHolders('../x')).rejects.toBeInstanceOf(InvalidIdError);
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

describe('tradesRange', () => {
  const raw = (at: number) => ({
    block_timestamp: new Date(at * 1000).toISOString(),
    tx_hash: `tx${at}`,
    kind: 'buy',
    from_token_address: 'a',
    to_token_address: 'b',
    from_token_amount: '1',
    to_token_amount: '2',
    volume_in_usd: '5',
  });
  const live = (maxPages: string) =>
    loadConfig({
      DEMO_MODE: 'false',
      COINGECKO_API_KEY: 'key-that-must-not-leak',
      LLM_API_KEY: 'x',
      LLM_MODEL: 'x',
      COINGECKO_TRADES_RANGE_MAX_PAGES: maxPages,
    });
  const pool = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';

  /** Three pages, newest first, the way the route answers; each page names the cursor of the next. */
  function stubPages() {
    const urls: URL[] = [];
    vi.stubGlobal('fetch', async (input: string) => {
      const url = new URL(input);
      urls.push(url);
      const cursor = url.searchParams.get('cursor');
      const pages: Record<string, [number[], string | null]> = {
        first: [[30, 29], 'c2'],
        c2: [[28, 27], 'c3'],
        c3: [[26], null],
      };
      const [times, next] = pages[cursor ?? 'first'] ?? [[], null];
      return Response.json({
        data: times.map((t) => ({ attributes: raw(t) })),
        meta: { next_cursor: next },
      });
    });
    return urls;
  }

  it('follows the cursor to the last page and keeps the trades of every page', async () => {
    const urls = stubPages();
    const config = live('10');
    const source = createCoingeckoSource(config, liveTransport(config));
    const read = await source.tradesRange(pool, { fromSec: 20, toSec: 40 });
    expect(read.data.data.map((t) => t.attributes.tx_hash)).toEqual([
      'tx30',
      'tx29',
      'tx28',
      'tx27',
      'tx26',
    ]);
    expect(read.data.meta.next_cursor).toBeNull();
    expect(urls.map((u) => u.searchParams.get('cursor'))).toEqual([null, 'c2', 'c3']);
    expect(urls[0]?.pathname).toContain(`/pools/${pool}/trades/range`);
    expect(urls[0]?.searchParams.get('from')).toBe('20');
    expect(urls[0]?.searchParams.get('to')).toBe('40');
    expect(read.endpoint).not.toContain('key');
  });

  it('stops at the page limit and says more follow', async () => {
    const urls = stubPages();
    const config = live('2');
    const source = createCoingeckoSource(config, liveTransport(config));
    const read = await source.tradesRange(pool, { fromSec: 20, toSec: 40 });
    expect(urls).toHaveLength(2);
    expect(read.data.data).toHaveLength(4);
    expect(read.data.meta.next_cursor).toBe('c3');
  });

  it('reads a recorded page once, whatever cursor it names: the recording holds every page it followed', async () => {
    let calls = 0;
    const config = loadConfig({});
    const source = createCoingeckoSource(config, async (request) => {
      calls++;
      return request.schema.parse({ data: [], meta: { next_cursor: 'cut' } });
    });
    const read = await source.tradesRange(pool, { fromSec: 20, toSec: 40 });
    expect(calls).toBe(1);
    expect(read.data.meta.next_cursor).toBe('cut');
  });
});
