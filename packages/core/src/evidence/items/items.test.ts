import { describe, expect, it } from 'vitest';
import type { Move } from '../../data-model.ts';
import type { NewsItem } from '../../sources/angler/index.ts';
import { buildFacts, type RawMint } from '../../sources/solana/index.ts';
import { AT, fixtureMoves, limits, sources } from '../../testing/evidence.ts';
import { numberEvidence } from '../collect/draft.ts';
import { newsItems } from '../news/news-items.ts';
import {
  CANDLES_RANGE_LABEL,
  CHANGE_SINCE_OPEN_LABEL,
  CLOSE_LATEST_LABEL,
  FIRST_CANDLE_GAP_LABEL,
  FIRST_CANDLE_OPEN_LABEL,
  FIRST_CANDLE_START_LABEL,
  HIGH_LABEL,
  LOW_LABEL,
  ohlcvItems,
} from './candle-items.ts';
import { chainItems } from './chain-items.ts';
import type { OhlcvResponse, TopHoldersResponse } from './coingecko-types.ts';
import { topHolderItems } from './holder-items.ts';
import { PRICE_WINDOW_LABEL, poolItems, topPool } from './pool-items.ts';
import { tokenItems } from './token-items.ts';
import {
  BUY_TRADES_LABEL,
  SELL_TRADES_LABEL,
  TRADES_COUNT_LABEL,
  TRADES_RANGE_LABEL,
  tradeItems,
} from './trade-items.ts';
import { WINDOWS, youngPoolCandles } from './window.ts';

const mint = '1'.repeat(32);
const explorer = {
  url: 'https://explorer.example.com',
  tokenPath: '/token/',
  accountPath: '/account/',
};

function rawMint(authorities: [string | null, string | null] = [null, null]) {
  const raw: RawMint = {
    fetchedAt: AT,
    account: {
      context: { slot: 1 },
      value: {
        data: {
          parsed: {
            type: 'mint',
            info: {
              decimals: 0,
              supply: '1000',
              mintAuthority: authorities[0],
              freezeAuthority: authorities[1],
            },
          },
        },
      },
    },
  };
  return raw;
}

/** The reserve floor alone: the pool with the most reserve that traded, whatever its share of the volume. */
const reserveOnly = (poolMinReserveUsd: number) => ({ poolMinReserveUsd, poolMinVolumeShare: 0 });

describe('chainItems', () => {
  it('shows an authority that is still set as its address', () => {
    const facts = buildFacts(mint, rawMint(['AuthorityAddress', null]), explorer);
    const values = chainItems(facts)
      .filter((item) => item.kind === 'authority')
      .map((item) => [item.label, item.value]);
    expect(values).toEqual([
      ['Mint authority', 'AuthorityAddress'],
      ['Freeze authority', 'revoked'],
    ]);
  });
});

describe('topPool', () => {
  it('ignores a pool where the moved token is the quote token', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const { data } = await sources.coingecko.tokenPools(move.token.mint);
    const [base] = data.data;
    if (!base) throw new Error('no pool');
    const quote = structuredClone(base);
    quote.attributes.address = 'QuotePool';
    quote.attributes.reserve_in_usd = (base.attributes.reserve_in_usd ?? 0) * 10;
    quote.relationships.base_token.data.id = 'solana_SomeOtherToken';

    expect(topPool([quote, base], move.token.mint, '24h', reserveOnly(0))?.attributes.address).toBe(
      base.attributes.address,
    );
    expect(topPool([quote], move.token.mint, '24h', reserveOnly(0))).toBeUndefined();
  });

  /** The pool of the first fixture token, copied with its own address, reserve and volume. */
  async function poolWith(address: string, reserve: number | null, volume: Record<string, number>) {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const [base] = (await sources.coingecko.tokenPools(move.token.mint)).data.data;
    if (!base) throw new Error('no pool');
    const pool = structuredClone(base);
    pool.attributes.address = address;
    pool.attributes.reserve_in_usd = reserve;
    pool.attributes.volume_usd = { h1: 0, h6: 0, h24: 0, ...volume };
    return { pool, mint: move.token.mint };
  }

  it.each([
    ['a dead pool with the most reserve', '24h', { h24: 5 }, 'Traded'],
    ['a pool that traded in the day but not in the hour', '1h', { h1: 5 }, 'Hour'],
  ] as const)('does not choose %s (window %s)', async (_, window, volume, winner) => {
    const dead = await poolWith('Dead', 1_000_000, window === '1h' ? { h24: 9 } : {});
    const traded = await poolWith(winner, 10, volume);
    expect(
      topPool([dead.pool, traded.pool], dead.mint, window, reserveOnly(0))?.attributes.address,
    ).toBe(winner);
  });

  it('skips a pool with the most reserve and dust of volume for the pool that carries the market (the JUP shape)', async () => {
    const dust = await poolWith('Dust', 1_380_000, { h1: 0.158, h24: 90 });
    const busy = await poolWith('Busy', 418_000, { h1: 33_200, h24: 800_000 });
    const small = await poolWith('Small', 20_000, { h1: 8_300, h24: 50_000 });
    const pools = [dust.pool, busy.pool, small.pool];
    for (const window of ['1h', '24h'] as const) {
      expect(topPool(pools, dust.mint, window, limits)?.attributes.address).toBe('Busy');
    }
    expect(topPool(pools, dust.mint, '1h', reserveOnly(0))?.attributes.address).toBe('Dust');
  });

  it('keeps the most liquid pool among those with a real share of the volume', async () => {
    const big = await poolWith('Big', 500_000, { h1: 400 });
    const busiest = await poolWith('Busiest', 50_000, { h1: 10_000 });
    const near = await poolWith('Near', 100_000, { h1: 150 });
    expect(
      topPool([near.pool, busiest.pool, big.pool], big.mint, '1h', limits)?.attributes.address,
    ).toBe('Big');
    expect(
      topPool([near.pool, busiest.pool], big.mint, '1h', { ...limits, poolMinVolumeShare: 0.5 })
        ?.attributes.address,
    ).toBe('Busiest');
  });

  it('says in the item that more liquid pools with far less volume were skipped', async () => {
    const dust = await poolWith('Dust', 1_380_000, { h24: 0.1 });
    const busy = await poolWith('Busy', 418_000, { h24: 33_000 });
    const response = { data: { data: [dust.pool, busy.pool] } } as never;
    const choice = (pool: typeof busy.pool) =>
      poolItems(pool, response, 'https://www.coingecko.com/pool', '24h', AT).find(
        (item) => item.kind === 'pool',
      )?.value;
    expect(choice(busy.pool)).toMatch(/more liquid pools with far less volume were skipped\)$/);
    expect(choice(dust.pool)).toMatch(/the most liquid pool that traded$/);
  });

  it('falls back to the most liquid pool when no pool traded in the window', async () => {
    const big = await poolWith('Big', 1_000_000, {});
    const small = await poolWith('Small', 10, {});
    expect(
      topPool([small.pool, big.pool], big.mint, '24h', reserveOnly(0))?.attributes.address,
    ).toBe('Big');
  });

  it('skips a drained pool that traded, and every pool when all are under the reserve floor', async () => {
    const drained = await poolWith('Drained', 0.00000008, { h1: 3_700_000, h24: 3_700_000 });
    const sound = await poolWith('Sound', 50_000, { h1: 5, h24: 5 });
    const floor = 10_000;
    const both = [drained.pool, sound.pool];
    expect(topPool(both, sound.mint, '1h', reserveOnly(floor))?.attributes.address).toBe('Sound');
    expect(topPool([drained.pool], drained.mint, '1h', reserveOnly(floor))).toBeUndefined();
  });

  it.each([0, 10_000])(
    'never chooses a pool with no reserve figure, and still chooses another pool (floor %s)',
    async (floor) => {
      const unpriced = await poolWith('Unpriced', null, { h1: 9, h24: 9 });
      const sound = await poolWith('Sound', 50_000, { h1: 1, h24: 1 });
      expect(
        topPool([unpriced.pool, sound.pool], sound.mint, '1h', reserveOnly(floor))?.attributes
          .address,
      ).toBe('Sound');
      expect(topPool([unpriced.pool], unpriced.mint, '1h', reserveOnly(floor))).toBeUndefined();
    },
  );

  it('says in the item which pool the note is about and that it traded', async () => {
    const live = await poolWith('Live', 10, { h24: 5 });
    const dead = await poolWith('Dead', 10, {});
    const choice = (pool: typeof live.pool) =>
      poolItems(
        pool,
        { data: { data: [pool] } } as never,
        'https://www.coingecko.com/pool',
        '24h',
        AT,
      ).find((item) => item.kind === 'pool')?.value;
    expect(choice(live.pool)).toMatch(/the most liquid pool that traded$/);
    expect(choice(dead.pool)).toMatch(/no pool of the token traded/);
  });
});

/** The pools response and the top pool of the first fixture token, read in the given window. */
async function topPoolOf(window: Move['window'] = '24h') {
  const [move] = await fixtureMoves(window);
  if (!move) throw new Error('no fixture token');
  const pools = await sources.coingecko.tokenPools(move.token.mint);
  const pool = topPool(pools.data.data, move.token.mint, window, limits);
  if (!pool) throw new Error('no pool');
  return { pools, pool };
}

describe('poolItems', () => {
  it.each(['1h', '6h', '24h'] as const)(
    'names the window of the %s change as an item of its own',
    async (window) => {
      const { pools, pool } = await topPoolOf(window);
      const items = poolItems(pool, pools, 'https://www.coingecko.com/pool', window, AT);
      const named = items.find((item) => item.kind === 'window');
      expect(named).toMatchObject({ label: PRICE_WINDOW_LABEL, value: WINDOWS[window].text });
      expect(items.some((item) => item.kind === 'price_change')).toBe(true);
    },
  );
});

describe('tradeItems', () => {
  it('gives the number of trades and the range from the first to the last of them', async () => {
    const { pool } = await topPoolOf();
    const response = await sources.coingecko.tradesRange(pool.attributes.address, {
      fromSec: 0,
      toSec: 0,
      fixtureKey: 'move-24h',
    });
    const times = response.data.data.map((trade) => Date.parse(trade.attributes.block_timestamp));

    const items = tradeItems(response, AT);
    const value = (label: string) => items.find((item) => item.label === label)?.value;

    expect(value(TRADES_COUNT_LABEL)).toBe(times.length);
    expect(value(TRADES_RANGE_LABEL)).toBe(
      `${new Date(Math.min(...times)).toISOString()} to ${new Date(Math.max(...times)).toISOString()}`,
    );
    expect(Number(value(BUY_TRADES_LABEL)) + Number(value(SELL_TRADES_LABEL))).toBe(times.length);
  });
});

const CAP_MAX_OVER_FDV = 1.5;

describe('tokenItems', () => {
  it('falls back to the fully diluted valuation when the market cap is null', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const response = structuredClone(await sources.coingecko.token(move.token.mint));
    response.data.data.attributes.market_cap_usd = null;
    const cap = tokenItems(response, AT, CAP_MAX_OVER_FDV).find(
      (item) => item.kind === 'market_cap',
    );
    expect(cap).toMatchObject({
      label: 'Fully diluted valuation',
      value: response.data.data.attributes.fdv_usd,
    });
  });

  it.each([
    [
      'a market cap above the value of the mint',
      336_318_270,
      1_904_886,
      'Fully diluted valuation of the Solana mint',
      1_904_886,
    ],
    [
      'a market cap a little above it, as rounding gives',
      20_094_478,
      20_094_244,
      'Market cap',
      20_094_478,
    ],
    ['a market cap under it', 900_000, 1_000_000, 'Market cap', 900_000],
  ] as const)(
    'shows the figure of the Solana mint for %s',
    async (_name, cap, fdv, label, value) => {
      const [move] = await fixtureMoves();
      if (!move) throw new Error('no fixture token');
      const response = structuredClone(await sources.coingecko.token(move.token.mint));
      response.data.data.attributes.market_cap_usd = cap;
      response.data.data.attributes.fdv_usd = fdv;
      const item = tokenItems(response, AT, CAP_MAX_OVER_FDV).find(
        (entry) => entry.kind === 'market_cap',
      );
      expect(item).toMatchObject({ label, value });
    },
  );
});

describe('ohlcvItems', () => {
  const candle = (
    time: number,
    high: number,
    low: number,
  ): [number, ...number[]] & { length: 6 } => [time, 1, high, low, 1, 1];
  const response = (list: ReturnType<typeof candle>[]) =>
    ({
      data: { data: { attributes: { ohlcv_list: list } } },
      endpoint: '/onchain/networks/solana/pools/p/ohlcv/hour',
      pageUrl: 'https://www.geckoterminal.com/solana/pools/p',
      fixture: 'ohlcv/p.hour.1.json',
    }) as OhlcvResponse;
  const hour = 3600;
  const values = (items: ReturnType<typeof ohlcvItems>) => items.map((item) => item.value);

  it('keeps the candle that holds the start of the window, and no older one', () => {
    const list = [
      candle(0, 1000, 0.001),
      ...[1, 2, 3, 4, 5, 6, 7].map((i) => candle(i * hour, 10 + i, 5 + i)),
    ];
    expect(values(ohlcvItems(response(list), '6h', AT)).slice(0, 2)).toEqual([17, 6]);
  });

  it('does not reach back past the window when empty hours have no candle', () => {
    const list = [candle(100 * hour, 50, 40), candle(98 * hour, 900, 1)];
    expect(values(ohlcvItems(response(list), '6h', AT)).slice(0, 2)).toEqual([900, 1]);
    const older = response([candle(100 * hour, 50, 40), candle(80 * hour, 900, 1)]);
    expect(values(ohlcvItems(older, '6h', AT)).slice(0, 2)).toEqual([50, 40]);
  });

  describe('the change of a pool younger than the window (issues 248, 265)', () => {
    const tuple = (
      day: string,
      minute: number,
      [open, high, low, close]: [number, number, number, number],
    ) => [Date.parse(day) / 1000 + minute * 60, open, high, low, close, 1] as const;
    const list = (rows: (readonly number[])[]) => response(rows as ReturnType<typeof candle>[]);
    const byLabel = (items: ReturnType<typeof ohlcvItems>, label: string) =>
      items.find((item) => item.label === label)?.value;

    /** DUGE of issue 265: created 04:09:37, its first trade is the open of the 04:09 candle. */
    const dugeAt = '2026-12-09T05:15:00.000Z';
    const dugeCreated = '2026-12-09T04:09:37Z';
    const duge = list([
      tuple('2026-12-09T04:09:00Z', 0, [0.000008133, 0.00002161, 0.000008133, 0.0000216]),
      tuple('2026-12-09T04:09:00Z', 1, [0.0000216, 0.00003, 0.00002161, 0.000025]),
      tuple('2026-12-09T04:09:00Z', 65, [0.00006, 0.000061, 0.000059, 0.00006044]),
    ]);

    it('starts at the open of the candle that holds the creation, the first trade', () => {
      const items = ohlcvItems(duge, '6h', dugeAt, dugeCreated);
      expect(byLabel(items, FIRST_CANDLE_OPEN_LABEL)).toBe(0.000008133);
      expect(byLabel(items, CLOSE_LATEST_LABEL)).toBe(0.00006044);
      expect(byLabel(items, CHANGE_SINCE_OPEN_LABEL)).toBe(643.1452);
      expect(byLabel(items, LOW_LABEL)).toBe(0.000008133);
      expect(byLabel(items, HIGH_LABEL)).toBe(0.000061);
      expect(byLabel(items, CANDLES_RANGE_LABEL)).toBe(
        '2026-12-09T04:09:00.000Z to 2026-12-09T05:15:00.000Z',
      );
      expect(byLabel(items, FIRST_CANDLE_START_LABEL)).toBeUndefined();
    });

    it('keeps the sign of a pool that fell after its first minute (Retail of issue 265)', () => {
      const day = '2026-12-09T09:00:00Z';
      const retail = list([
        tuple(day, 0, [0.5, 0.7, 0.5, 0.69]),
        tuple(day, 1, [0.69, 0.7, 0.55, 0.6]),
        tuple(day, 20, [0.6, 0.6, 0.56, 0.56035]),
      ]);
      const items = ohlcvItems(retail, '1h', '2026-12-09T09:21:00.000Z', '2026-12-09T09:00:20Z');
      expect(byLabel(items, CHANGE_SINCE_OPEN_LABEL)).toBe(12.07);
    });

    it('names the start of the first candle when the minute of the creation had no trade', () => {
      const created = '2026-12-09T03:26:15Z';
      const quiet = list([
        tuple('2026-12-09T03:26:00Z', 2, [0.0002, 0.0003, 0.0001, 0.0002]),
        tuple('2026-12-09T03:26:00Z', 40, [0.0002, 0.0004, 0.0002, 0.0003]),
      ]);
      const items = ohlcvItems(quiet, '1h', '2026-12-09T04:07:00.000Z', created);
      expect(byLabel(items, FIRST_CANDLE_START_LABEL)).toBe('2026-12-09T03:28:00.000Z');
      expect(byLabel(items, FIRST_CANDLE_GAP_LABEL)).toBe('2 min');
      expect(byLabel(items, CHANGE_SINCE_OPEN_LABEL)).toBe(50);
    });

    it('is not computed for a pool as old as the window', () => {
      expect(byLabel(ohlcvItems(duge, '6h', dugeAt), CHANGE_SINCE_OPEN_LABEL)).toBeUndefined();
    });
  });

  it('reads the finest minute candles that reach the creation of a young pool in one call', () => {
    const at = '2026-12-09T04:00:00.000Z';
    const read = (created: string) => youngPoolCandles(created, at);
    expect(read('2026-12-09T03:26:15Z')).toEqual({ timeframe: 'minute', aggregate: 1, limit: 35 });
    expect(read('2026-12-08T10:00:00Z')).toMatchObject({ aggregate: 5, limit: 217 });
  });

  it('states the range of its candles: first start to the end of the newest, or the fetch time', () => {
    const start = Date.parse('2026-12-08T10:00:00Z') / 1000;
    const list = [candle(start, 5, 4), candle(start + 300, 6, 3)];
    const range = (at: string) => ohlcvItems(response(list), '1h', at)[2];
    expect(range('2026-12-08T10:09:00.000Z')?.value).toBe(
      '2026-12-08T10:00:00.000Z to 2026-12-08T10:09:00.000Z',
    );
    expect(range('2026-12-08T10:20:00.000Z')).toMatchObject({
      kind: 'window',
      unit: 'period',
      value: '2026-12-08T10:00:00.000Z to 2026-12-08T10:10:00.000Z',
    });
  });
});

describe('newsItems', () => {
  const item = (id: number, importanceScore: number, title: string, url?: string): NewsItem => ({
    id,
    url: url ?? `https://news.example.com/${id}`,
    title,
    coins: [],
    importanceScore,
    publishedAt: AT,
  });
  const { newsMaxItems, headlineMaxChars } = limits;

  it('keeps the most important items up to the cap, once per article', () => {
    const list = Array.from({ length: newsMaxItems + 3 }, (_, i) => item(i, i, `Title ${i}`));
    list.push(item(99, 999, 'Same article again', list[0]?.url));
    const items = newsItems(list, AT, limits);
    expect(items).toHaveLength(newsMaxItems);
    expect(items[0]?.value).toBe('Same article again');
    expect(new Set(items.map((i) => i.source.url)).size).toBe(newsMaxItems);
  });

  it('uses the first line, cuts a long headline and skips an item with no title', () => {
    const long = 'x'.repeat(headlineMaxChars * 2);
    const items = newsItems(
      [item(1, 5, 'Headline\n\nBody of the post'), item(2, 4, '  '), item(3, 3, long)],
      AT,
      limits,
    );
    expect(items.map((entry) => entry.value)).toEqual([
      'Headline',
      `${'x'.repeat(headlineMaxChars - 1)}…`,
    ]);
  });
});

describe('numberEvidence', () => {
  it('drops a draft with no valid source URL and says which kind', () => {
    const warnings: string[] = [];
    const source = {
      provider: 'coingecko',
      url: 'not a url',
      endpoint: '/x',
      fetchedAt: AT,
    } as const;
    const items = numberEvidence(
      [
        { kind: 'price', label: 'Price', value: 1, unit: 'usd', source },
        {
          kind: 'volume',
          label: 'Volume',
          value: 1,
          unit: 'usd',
          source: { ...source, url: 'https://a.example' },
        },
      ],
      (message) => warnings.push(message),
    );
    expect(items.map((i) => [i.id, i.kind])).toEqual([['e1', 'volume']]);
    expect(warnings).toEqual(['Evidence item dropped: invalid price item']);
  });
});

describe('topHolderItems', () => {
  const response = (percentages: number[]): TopHoldersResponse => ({
    data: {
      data: {
        id: 'solana_x',
        attributes: {
          last_updated_at: AT,
          holders: percentages.map((percentage, i) => ({
            rank: i + 1,
            address: `a${i}`,
            percentage,
          })),
        },
      },
    },
    endpoint: '/onchain/networks/solana/tokens/x/top_holders?holders=10',
    pageUrl: 'https://terminal.example.com/solana/tokens/x',
    fixture: 'top_holders/x.json',
  });

  it('adds the listed shares and links the token page, with no float noise', () => {
    const [count, item, ...rest] = topHolderItems(response([0.1, 0.2, 31.0041]), AT);
    expect(rest).toEqual([]);
    expect(count).toMatchObject({ kind: 'holders', value: 3, unit: 'count' });
    expect(item).toMatchObject({
      kind: 'holders',
      value: 31.3041,
      unit: 'pct',
      label: 'Share of the supply held by the largest holders',
    });
    expect(item?.source).toEqual(count?.source);
    expect(item?.source).toMatchObject({
      provider: 'coingecko',
      url: 'https://terminal.example.com/solana/tokens/x',
      endpoint: '/onchain/networks/solana/tokens/x/top_holders?holders=10',
    });
  });

  it('gives no item for a token with no listed holder', () => {
    expect(topHolderItems(response([]), AT)).toEqual([]);
  });
});
