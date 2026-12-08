import { describe, expect, it } from 'vitest';
import type { NewsItem } from '../sources/angler/index.ts';
import { buildFacts, type RawMint } from '../sources/solana/index.ts';
import { chainItems } from './chain-items.ts';
import {
  BUY_TRADES_LABEL,
  type OhlcvResponse,
  ohlcvItems,
  PRICE_WINDOW_LABEL,
  poolItems,
  SELL_TRADES_LABEL,
  type TopHoldersResponse,
  TRADES_COUNT_LABEL,
  TRADES_RANGE_LABEL,
  tokenItems,
  topHolderItems,
  topPool,
  tradeItems,
} from './coingecko-items.ts';
import { numberEvidence } from './draft.ts';
import { newsItems } from './news-items.ts';
import { AT, fixtureMoves, limits, sources } from './testing.ts';
import { WINDOWS } from './window.ts';

const mint = '1'.repeat(32);
const explorer = { url: 'https://explorer.example.com', tokenPath: '/token/' };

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
    quote.attributes.reserve_in_usd = base.attributes.reserve_in_usd * 10;
    quote.relationships.base_token.data.id = 'solana_SomeOtherToken';

    expect(topPool([quote, base], move.token.mint)?.attributes.address).toBe(
      base.attributes.address,
    );
    expect(topPool([quote], move.token.mint)).toBeUndefined();
  });
});

describe('poolItems', () => {
  it.each(['1h', '6h', '24h'] as const)(
    'names the window of the %s change as an item of its own',
    async (window) => {
      const [move] = await fixtureMoves(window);
      if (!move) throw new Error('no fixture token');
      const pools = await sources.coingecko.tokenPools(move.token.mint);
      const pool = topPool(pools.data.data, move.token.mint);
      if (!pool) throw new Error('no pool');
      const items = poolItems(pool, pools, 'https://www.coingecko.com/pool', window, AT);
      const named = items.find((item) => item.kind === 'window');
      expect(named).toMatchObject({ label: PRICE_WINDOW_LABEL, value: WINDOWS[window].text });
      expect(items.some((item) => item.kind === 'price_change')).toBe(true);
    },
  );
});

describe('tradeItems', () => {
  it('gives the number of trades and the range from the first to the last of them', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const pools = await sources.coingecko.tokenPools(move.token.mint);
    const pool = topPool(pools.data.data, move.token.mint);
    if (!pool) throw new Error('no pool');
    const response = await sources.coingecko.trades(pool.attributes.address);
    const times = response.data.data.map((trade) => Date.parse(trade.attributes.block_timestamp));

    const items = tradeItems(response, AT);
    const value = (label: string) => items.find((item) => item.label === label)?.value;

    expect(value(TRADES_COUNT_LABEL)).toBe(times.length);
    expect(value(TRADES_RANGE_LABEL)).toBe(
      `${new Date(Math.min(...times)).toISOString()} to ${new Date(Math.max(...times)).toISOString()}`,
    );
    expect(Number(value(BUY_TRADES_LABEL)) + Number(value(SELL_TRADES_LABEL))).toBe(times.length);
  });

  it('gives no item for a pool with no trade', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const pools = await sources.coingecko.tokenPools(move.token.mint);
    const pool = topPool(pools.data.data, move.token.mint);
    if (!pool) throw new Error('no pool');
    const response = await sources.coingecko.trades(pool.attributes.address);
    expect(tradeItems({ ...response, data: { data: [] } }, AT)).toEqual([]);
  });
});

describe('tokenItems', () => {
  it('falls back to the fully diluted valuation when the market cap is null', async () => {
    const [move] = await fixtureMoves();
    if (!move) throw new Error('no fixture token');
    const response = structuredClone(await sources.coingecko.token(move.token.mint));
    response.data.data.attributes.market_cap_usd = null;
    const cap = tokenItems(response, AT).find((item) => item.kind === 'market_cap');
    expect(cap).toMatchObject({
      label: 'Fully diluted valuation',
      value: response.data.data.attributes.fdv_usd,
    });
  });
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

  it('takes high and low from the candles inside the window only', () => {
    const list = [
      candle(0, 1000, 0.001),
      ...[1, 2, 3, 4, 5, 6].map((i) => candle(i * hour, 10 + i, 5 + i)),
    ];
    expect(ohlcvItems(response(list), '6h', AT).map((item) => item.value)).toEqual([16, 6]);
  });

  it('does not reach back past the window when empty hours have no candle', () => {
    const list = [candle(100 * hour, 50, 40), candle(98 * hour, 900, 1)];
    expect(ohlcvItems(response(list), '6h', AT).map((item) => item.value)).toEqual([900, 1]);
    expect(
      ohlcvItems(response([candle(100 * hour, 50, 40), candle(80 * hour, 900, 1)]), '6h', AT).map(
        (item) => item.value,
      ),
    ).toEqual([50, 40]);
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
