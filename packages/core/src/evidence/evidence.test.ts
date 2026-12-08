import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot, listFixtureIds } from '../fixtures.ts';
import { type Evidence, evidenceSchema, type Move } from '../model.ts';
import type { NewsItem } from '../sources/angler/index.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { coingeckoSource } from '../sources/coingecko/index.ts';
import { buildFacts, createChainSource, type RawMint } from '../sources/solana/index.ts';
import { chainItems } from './chain-items.ts';
import { type OhlcvResponse, ohlcvItems } from './coingecko-items.ts';
import { collectEvidence, type EvidenceSources } from './collect.ts';
import { MAX_NEWS_ITEMS, newsItems } from './news-items.ts';
import { WINDOWS } from './window.ts';

const demo = loadConfig({});
const root = fixturesRoot(demo);
const AT = '2026-12-08T10:00:00.000Z';
const secretUrl = 'https://rpc.example.com/?api-key=SECRET';

const sources: EvidenceSources = {
  coingecko: coingeckoSource(demo),
  chain: createChainSource(demo),
  news: createNewsSource(demo),
};

async function fixtureMoves(): Promise<Move[]> {
  const mints = await listFixtureIds(`${root}/coingecko`, 'tokens');
  expect(mints.length).toBeGreaterThan(0);
  return Promise.all(
    mints.map(async (mint) => {
      const { data } = await sources.coingecko.token(mint);
      const { symbol, name } = data.data.attributes;
      return {
        token: { symbol, name, mint },
        trigger: 'gainers_losers',
        changePct: 10,
        window: '24h',
        detectedAt: AT,
      } satisfies Move;
    }),
  );
}

/** The first fixture token that has news, so a failed source always has items to drop. */
async function moveWithNews(options: { now: () => Date }): Promise<[Move, Evidence[]]> {
  for (const move of await fixtureMoves()) {
    const items = await collectEvidence(move, sources, options);
    if (items.some((item) => item.kind === 'news')) return [move, items];
  }
  throw new Error('no fixture token has news');
}

function withoutIds(items: Evidence[]) {
  return items.map(({ id: _id, ...rest }) => rest);
}

const providers = (items: Evidence[], provider: Evidence['source']['provider']) =>
  items.filter((item) => item.source.provider === provider);

describe('collectEvidence on fixtures', () => {
  it('gives every token sourced items with unique ids e1..eN', async () => {
    for (const move of await fixtureMoves()) {
      const items = await collectEvidence(move, sources, { now: () => new Date(AT) });
      expect(items.map((item) => item.id)).toEqual(items.map((_, i) => `e${i + 1}`));
      for (const item of items) {
        expect(evidenceSchema.safeParse(item).success).toBe(true);
        expect(item.source.url).toMatch(/^https:\/\//);
        expect(item.source.endpoint).not.toBe('');
      }
      const kinds = new Set(items.map((item) => item.kind));
      for (const kind of ['price', 'price_change', 'volume', 'liquidity', 'market_cap'] as const) {
        expect(kinds.has(kind), `${move.token.symbol} has no ${kind}`).toBe(true);
      }
      for (const kind of ['ohlcv', 'trades', 'supply', 'authority'] as const) {
        expect(kinds.has(kind), `${move.token.symbol} has no ${kind}`).toBe(true);
      }
      expect(kinds.has('holders')).toBe(false);
    }
  });

  it('adds news with the article as the source', async () => {
    const news = (
      await Promise.all((await fixtureMoves()).map((move) => collectEvidence(move, sources)))
    )
      .flat()
      .filter((item) => item.kind === 'news');
    expect(news.length).toBeGreaterThan(0);
    for (const item of news) {
      expect(item.source.provider).toBe('angler');
      expect(item.source.url).not.toMatch(/angler/i);
      expect(typeof item.value).toBe('string');
    }
  });

  it.each(['coingecko', 'solana', 'angler'] as const)(
    'drops only the items of a failed %s source and logs its name',
    async (failed) => {
      const fail = () => Promise.reject(new Error(secretUrl));
      const broken: EvidenceSources = {
        coingecko: failed === 'coingecko' ? failingCoingecko(fail) : sources.coingecko,
        chain: failed === 'solana' ? { tokenFacts: fail } : sources.chain,
        news: failed === 'angler' ? { newsForCoin: fail } : sources.news,
      };
      const options = { now: () => new Date(AT) };
      const [move, full] = await moveWithNews(options);
      const warnings: string[] = [];
      const partial = await collectEvidence(move, broken, {
        ...options,
        warn: (message) => warnings.push(message),
      });

      expect(providers(full, failed).length).toBeGreaterThan(0);
      expect(providers(partial, failed)).toEqual([]);
      for (const provider of ['coingecko', 'solana', 'angler'] as const) {
        if (provider === failed) continue;
        expect(withoutIds(providers(partial, provider))).toEqual(
          withoutIds(providers(full, provider)),
        );
      }
      expect(partial.map((item) => item.id)).toEqual(partial.map((_, i) => `e${i + 1}`));
      expect(warnings.length).toBeGreaterThan(0);
      for (const message of warnings) {
        expect(message).toContain(failed);
        expect(message).not.toContain('SECRET');
      }
    },
  );
});

function failingCoingecko(fail: () => Promise<never>): EvidenceSources['coingecko'] {
  return {
    ...sources.coingecko,
    token: fail,
    tokenPools: fail,
    ohlcv: fail,
    trades: fail,
  };
}

describe('holders', () => {
  const mint = '1'.repeat(32);
  const supply = '1000';
  const raw = (amounts: string[]): RawMint => ({
    fetchedAt: AT,
    account: {
      context: { slot: 1 },
      value: {
        data: {
          parsed: {
            type: 'mint',
            info: { decimals: 0, supply, mintAuthority: null, freezeAuthority: null },
          },
        },
      },
    },
    holders: {
      status: 'ok',
      largest: {
        context: { slot: 1 },
        value: amounts.map((amount, i) => ({ address: `a${i}`, amount })),
      },
    },
  });
  const explorer = { url: 'https://explorer.example.com', tokenPath: '/token/' };

  it('sums the share of the ten largest accounts only', () => {
    const facts = buildFacts(mint, raw(Array.from({ length: 12 }, () => '50')), explorer);
    const [holders] = chainItems(facts).filter((item) => item.kind === 'holders');
    expect(holders?.value).toBe(50);
    expect(holders?.unit).toBe('pct');
    expect(holders?.source.url).toBe(`${explorer.url}/token/${mint}`);
  });
});

describe('ohlcvItems', () => {
  it('takes high and low from the newest candles of the window only', () => {
    const hours = WINDOWS['6h'].hours;
    const candle = (time: number, high: number, low: number) =>
      [time, 1, high, low, 1, 1] as [number, number, number, number, number, number];
    const old = candle(0, 1000, 0.001);
    const recent = Array.from({ length: hours }, (_, i) => candle(i + 1, 10 + i, 5 + i));
    const response = {
      data: { data: { attributes: { ohlcv_list: [old, ...recent] } } },
      endpoint: '/onchain/networks/solana/pools/p/ohlcv/hour',
      pageUrl: 'https://www.geckoterminal.com/solana/pools/p',
      fixture: 'ohlcv/p.hour.json',
    } as OhlcvResponse;
    const items = ohlcvItems(response, '6h', AT);
    expect(items.map((item) => item.value)).toEqual([15, 5]);
  });
});

describe('newsItems', () => {
  const item = (id: number, importanceScore: number, title: string): NewsItem => ({
    id,
    url: `https://news.example.com/${id}`,
    title,
    coins: [],
    importanceScore,
    publishedAt: AT,
  });

  it('keeps the most important items, up to the cap, with the article as the source', () => {
    const list = Array.from({ length: MAX_NEWS_ITEMS + 3 }, (_, i) => item(i, i, `Title ${i}`));
    const items = newsItems(list, AT);
    expect(items).toHaveLength(MAX_NEWS_ITEMS);
    expect(items[0]?.source.url).toBe(`https://news.example.com/${list.length - 1}`);
  });

  it('uses the first line as the headline and skips an item with no title', () => {
    const items = newsItems([item(1, 5, 'Headline\n\nBody of the post'), item(2, 4, '  ')], AT);
    expect(items.map((entry) => entry.value)).toEqual(['Headline']);
  });
});
