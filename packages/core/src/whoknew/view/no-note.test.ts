import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { UnknownTokenError } from '../../note-pipeline/resolve.ts';
import { type NewsFeed, type NewsItem, NewsNotReadError } from '../../sources/angler/index.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { noNoteAnswer } from './no-note.ts';

const config = loadConfig({});
const NOW = new Date('2026-12-09T07:00:00Z');

const coingecko = (ranked: boolean): CoingeckoSource =>
  ({
    search: async () => ({
      data: {
        coins: ranked ? [{ id: 'jup', name: 'Jupiter', symbol: 'JUP', market_cap_rank: 90 }] : [],
      },
    }),
    coin: async () => ({
      data: {
        id: 'jup',
        name: 'Jupiter',
        symbol: 'jup',
        asset_platform_id: 'solana',
        platforms: { solana: 'JUPyiwrYJFskUPiHa7hkeR8VUtAeFoSYbKedZNsDvCN' },
        categories: [],
      },
    }),
  }) as unknown as CoingeckoSource;

const item = (id: number, title: string, role: 'primary' | 'mentioned'): NewsItem => ({
  id,
  url: `https://news.example.com/${id}`,
  title,
  coins: ['JUP'],
  entities: [{ type: 'coin', name: 'Jupiter', symbol: 'JUP', role }],
  coinNames: { JUP: 'Jupiter' },
  importanceScore: 50,
  publishedAt: '2026-12-09T05:00:00Z',
});
const horoscope = item(1251959, 'Virgo horoscope: a new friendship is possible', 'mentioned');
const real = item(1210680, 'JUP regains Solana aggregator dominance', 'primary');

const answer = (
  ranked: boolean,
  feed: NewsFeed | Error,
  query = 'JUP',
  audience: 'terminal' | 'web' = 'terminal',
) =>
  noNoteAnswer(
    config,
    {
      coingecko: coingecko(ranked),
      news: {
        newsForCoin: async () => [],
        newsByName: async () => [],
        newsFeed: async () => {
          if (feed instanceof Error) throw feed;
          return feed;
        },
      },
    },
    query,
    NOW,
    audience,
  );
const feedOf = (items: NewsItem[]): NewsFeed => ({
  items,
  unlinked: [],
  published: items.map((i) => i.publishedAt),
});

describe('noNoteAnswer for a web page: plain words, no command and no rule name', () => {
  it.each([
    [
      'no item in the feed',
      feedOf([]),
      /no news item in the last 24 hours that is about JUP itself\. Check again later/,
    ],
    [
      'an item that passes and no note',
      feedOf([real]),
      /holds 1 news item about JUP .* none with a note yet: news 1210680 .*Check again later/,
    ],
  ] as const)('%s', async (_name, feed, expected) => {
    const text = await answer(true, feed, 'JUP', 'web');
    expect(text).toMatch(expected);
    expect(text).not.toMatch(/subject rule|movers whoknew/);
  });
});

describe('noNoteAnswer: why a token has no stored note', () => {
  it.each([
    [
      'a symbol CoinGecko does not rank',
      false,
      feedOf([]),
      /CoinGecko has no ranked coin with the symbol JUP/,
    ],
    [
      'a token with no item in the feed',
      true,
      feedOf([]),
      /holds no item about JUP in the last 24 hours that passes the subject rule\. A note is written/,
    ],
    [
      'a token whose items only mention it',
      true,
      feedOf([horoscope]),
      /holds no item about JUP .* passes the subject rule\. 1 item tags it but only mentions it/,
    ],
    [
      'a token with an item that passes and no note',
      true,
      feedOf([horoscope, real]),
      /holds 1 item about JUP .* none with a stored note: news 1210680 \(published 2026-12-09T05:00:00Z\)/,
    ],
    [
      'a feed that was not read',
      true,
      new NewsNotReadError('no key'),
      /Angler feed could not be read, so the news for JUP is not checked/,
    ],
  ] as const)('%s', async (_name, ranked, feed, expected) => {
    const text = await answer(ranked, feed);
    expect(text).toMatch(expected);
    expect(text).toMatch(/^No stored Who knew note for JUP\./);
    expect(text).not.toMatch(/no news (exists|at all)/i);
  });

  it.each([
    ['its symbol', 'SOL'],
    ['the wrapped mint CoinGecko lists under it', 'So11111111111111111111111111111111111111112'],
  ])('reads the coin of its own chain under its wrapped mint, named by %s', async (_, query) => {
    const native = {
      token: async () => ({ data: { data: { attributes: { symbol: 'sol' } } } }),
      search: async () => ({
        data: { coins: [{ id: 'solana', name: 'Solana', symbol: 'SOL', market_cap_rank: 6 }] },
      }),
      coin: async () => ({
        data: {
          id: 'solana',
          name: 'Solana',
          symbol: 'sol',
          asset_platform_id: null,
          platforms: { solana: '' },
          categories: [],
        },
      }),
    } as unknown as CoingeckoSource;
    const text = await noNoteAnswer(
      config,
      {
        coingecko: native,
        news: {
          newsForCoin: async () => [],
          newsByName: async () => [],
          newsFeed: async () => feedOf([{ ...real, coins: ['SOL'] }]),
        },
      },
      query,
      NOW,
    );
    // SOL trades in Solana pools as wrapped SOL, so its news can be read like any token's.
    expect(text).not.toContain('has no Solana mint');
    expect(text).toMatch(/^No stored Who knew note for /);
  });

  it('refuses a query that is no symbol, mint or news id', async () => {
    await expect(answer(true, feedOf([]), 'not a token!')).rejects.toBeInstanceOf(
      UnknownTokenError,
    );
  });
});
