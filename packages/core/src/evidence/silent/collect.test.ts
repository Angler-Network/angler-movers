import { describe, expect, it } from 'vitest';
import type { Move } from '../../data-model.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { tradesSchema } from '../../sources/coingecko/schemas.ts';
import { AT, aboutItem, demo, fixtureMoves, sources } from '../../testing/evidence.ts';
import { FixtureMissingError } from '../../util/files/fixtures.ts';
import type { PoolsResponse, TopHoldersResponse } from '../items/coingecko-types.ts';
import { topPool } from '../items/pool-items.ts';
import { collectSilent, type SilentInput } from './collect.ts';
import { LABELS } from './labels.ts';
import { silentSettings } from './settings.ts';

const HOUR = 3_600_000;
async function firstMove(): Promise<Move> {
  const [first] = await fixtureMoves();
  if (!first) throw new Error('no fixture token');
  return first;
}
const move = await firstMove();
const detectedAt = Date.parse(move.detectedAt);
const settings = silentSettings(demo);
const pools = await sources.coingecko.tokenPools(move.token.mint);

/** The items of the one read that have the token as their subject, by time, or no read at all. */
const feed = (published: string[] | undefined) =>
  published?.map((publishedAt, id) => aboutItem(move.token.symbol, publishedAt, id));

const holdersResponse = async (sharePct: number): Promise<TopHoldersResponse> => {
  const real = await sources.coingecko.topHolders(move.token.mint).catch(() => undefined);
  const template = real ?? {
    data: { data: { id: 'x', attributes: { last_updated_at: AT, holders: [] } } },
    endpoint: '/top_holders',
    pageUrl: 'https://www.geckoterminal.com/solana/tokens/x',
    fixture: 'top_holders/x.json',
  };
  const holders = [{ rank: 1, address: 'A'.repeat(32), percentage: sharePct }];
  return {
    ...template,
    data: {
      data: { ...template.data.data, attributes: { ...template.data.data.attributes, holders } },
    },
  };
};

function tradeRow(atMs: number, kind: 'buy' | 'sell', usd: number) {
  return {
    attributes: {
      block_timestamp: new Date(atMs).toISOString(),
      tx_hash: `tx${atMs}`,
      kind,
      from_token_address: 'a',
      to_token_address: 'b',
      from_token_amount: String(atMs),
      to_token_amount: '1',
      volume_in_usd: String(usd),
    },
  };
}
const largeTrades =
  (rows: ReturnType<typeof tradeRow>[]): CoingeckoSource['largeTrades'] =>
  async () => ({
    data: tradesSchema.parse({ data: rows }),
    endpoint: '/onchain/networks/solana/pools/p/trades?trade_volume_in_usd_greater_than=1000',
    pageUrl: 'https://www.geckoterminal.com/solana/tokens/x',
    fixture: 'trades/p.large.json',
  });

const recentLarge = [
  tradeRow(detectedAt - 2 * HOUR, 'buy', 5000),
  tradeRow(detectedAt - 3 * HOUR, 'buy', 4000),
  tradeRow(detectedAt - 4 * HOUR, 'sell', 1500),
];

function youngPools(): PoolsResponse {
  const [first, ...rest] = pools.data.data;
  if (!first) throw new Error('no pool fixture');
  const created = new Date(detectedAt - 2 * HOUR).toISOString();
  return {
    ...pools,
    data: {
      data: [{ ...first, attributes: { ...first.attributes, pool_created_at: created } }, ...rest],
    },
  };
}

function input(overrides: Partial<SilentInput>, warnings: string[] = []): SilentInput {
  const young = youngPools();
  return {
    move,
    settings,
    about: feed([]),
    holders: undefined,
    coingecko: { ...sources.coingecko, largeTrades: largeTrades(recentLarge) },
    pools: young,
    top: topPool(young.data.data, move.token.mint, move.window, {
      ...demo.evidence,
      poolMinReserveUsd: 0,
    }),
    ctx: { at: AT, warn: (message) => warnings.push(message) },
    ...overrides,
  };
}

describe('collectSilent: the decision', () => {
  it('records the check for a feed that was read and holds no item in the window', async () => {
    const items = await collectSilent(input({}));
    const check = items.filter((item) => item.kind === 'news_check');
    expect(check.map((item) => item.value)).toEqual([
      expect.stringMatching(/ to 2026-12-08T10:00:00.000Z$/),
      0,
    ]);
    expect(check[0]?.source.provider).toBe('angler');
  });

  it('is not silent when the feed holds an item inside the window', async () => {
    const inside = new Date(detectedAt - HOUR).toISOString();
    expect(await collectSilent(input({ about: feed([inside]) }))).toEqual([]);
  });

  it('is silent when the only item is older than the window', async () => {
    const old = new Date(detectedAt - settings.newsWindowMs - 1).toISOString();
    const items = await collectSilent(input({ about: feed([old]) }));
    expect(items.some((item) => item.kind === 'news_check')).toBe(true);
  });

  it('is not silent when the feed gave no read: a failed or unread feed says nothing', async () => {
    expect(await collectSilent(input({ about: feed(undefined) }))).toEqual([]);
  });

  it('links the public Angler page and keeps the request, without a key, as the endpoint', async () => {
    const [window] = await collectSilent(input({}));
    expect(window?.source.url).toBe('https://news.angler.network/news');
    expect(window?.source.endpoint).toMatch(/^\/v1\/news\?coin=.*&from=.*&to=.*&limit=/);
    expect(window?.source.endpoint).not.toMatch(/key|token|auth/i);
  });
});

describe('collectSilent: the onchain candidates', () => {
  it('lists a pool created inside the age limit and the large trades of the window', async () => {
    const items = await collectSilent(input({}));
    const pool = items.find((item) => item.kind === 'new_pool');
    expect(pool?.value).toBe(new Date(detectedAt - 2 * HOUR).toISOString());
    const value = (label: RegExp) => items.find((item) => label.test(item.label))?.value;
    expect(value(/^Large trades in/)).toBe(3);
    expect(value(/^Large buy trades/)).toBe(2);
    expect(value(/^Value of the large buy/)).toBe(9000);
    expect(value(/^Value of the large sell/)).toBe(1500);
  });

  it('lists a new pool with its reserve, and none under the minimum reserve', async () => {
    const [first] = youngPools().data.data;
    if (!first) throw new Error('no pool fixture');
    const withReserve = (reserve: number): PoolsResponse => {
      const young = youngPools();
      return {
        ...young,
        data: {
          data: [
            {
              ...first,
              attributes: {
                ...first.attributes,
                reserve_in_usd: reserve,
                pool_created_at: new Date(detectedAt - HOUR).toISOString(),
              },
            },
          ],
        },
      };
    };
    const reserveOf = async (pools: PoolsResponse) =>
      (await collectSilent(input({ pools }))).find((item) => item.label === LABELS.poolReserve)
        ?.value;
    expect(await reserveOf(withReserve(settings.newPoolMinReserveUsd))).toBe(
      settings.newPoolMinReserveUsd,
    );
    expect(await reserveOf(withReserve(36.44))).toBeUndefined();
  });

  it('lists no large trades below the minimum count', async () => {
    const items = await collectSilent(
      input({
        coingecko: { ...sources.coingecko, largeTrades: largeTrades(recentLarge.slice(0, 1)) },
      }),
    );
    expect(items.some((item) => item.kind === 'large_trades')).toBe(false);
  });

  it('counts only the trades of the window of the move', async () => {
    const outside = tradeRow(detectedAt - 25 * HOUR, 'buy', 9000);
    const items = await collectSilent(
      input({
        coingecko: { ...sources.coingecko, largeTrades: largeTrades([...recentLarge, outside]) },
      }),
    );
    expect(items.find((item) => /^Large trades in/.test(item.label))?.value).toBe(3);
  });

  it('skips the large trades without a warning when no page was recorded', async () => {
    const warnings: string[] = [];
    const missing = async () => {
      throw new FixtureMissingError('trades/p.large.json');
    };
    const items = await collectSilent(
      input({ coingecko: { ...sources.coingecko, largeTrades: missing } }, warnings),
    );
    expect(items.some((item) => item.kind === 'large_trades')).toBe(false);
    expect(warnings).toEqual([]);
  });

  it('keeps the check when the pools could not be read', async () => {
    const items = await collectSilent(input({ pools: undefined }));
    expect(items.map((item) => item.kind)).toEqual(['news_check', 'news_check']);
  });

  it('claims no complete window in demo mode, whatever span the recorded trades have', async () => {
    const spanning = [
      tradeRow(detectedAt - 25 * HOUR, 'buy', 5000),
      ...recentLarge,
      tradeRow(detectedAt, 'sell', 5000),
    ];
    const items = await collectSilent(
      input({ coingecko: { ...sources.coingecko, largeTrades: largeTrades(spanning) } }),
    );
    expect(items.find((item) => /^Large trades in/.test(item.label))?.value).toBe(3);
    expect(items.find((item) => /covers the whole window/.test(item.label))?.value).toBe('no');
  });

  it('can claim a complete window live, when the data reaches back past the start of the window', async () => {
    const MINUTE = 60_000;
    const trades = [10, 20, 30].map((minutes) =>
      tradeRow(detectedAt - minutes * MINUTE, 'buy', 5000),
    );
    const items = await collectSilent(
      input({
        move: { ...move, window: '1h' },
        settings: { ...settings, demoMode: false },
        ctx: { at: new Date(detectedAt + HOUR).toISOString(), warn: () => {} },
        coingecko: { ...sources.coingecko, largeTrades: largeTrades(trades) },
      }),
    );
    expect(items.find((item) => /covers the whole window/.test(item.label))?.value).toBe('yes');
  });
});

describe('collectSilent: holder concentration', () => {
  const shares = (items: Awaited<ReturnType<typeof collectSilent>>) =>
    items.filter((item) => item.kind === 'holder_concentration');

  it.each([35.39, 70])(
    'lists the holders at a share of %s%%: the section states it',
    async (share) => {
      const holders = await holdersResponse(share);
      expect(shares(await collectSilent(input({ holders }))).map((item) => item.value)).toEqual([
        1,
        share,
      ]);
    },
  );

  it('lists nothing for a token with no listed holder', async () => {
    const holders = await holdersResponse(1);
    const empty = {
      ...holders,
      data: {
        data: {
          ...holders.data.data,
          attributes: { ...holders.data.data.attributes, holders: [] },
        },
      },
    };
    expect(shares(await collectSilent(input({ holders: empty })))).toEqual([]);
  });
});
