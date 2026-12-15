import { describe, expect, it } from 'vitest';
import type { NewsFeed, NewsItem, NewsSource } from '../../sources/angler/index.ts';
import { NewsNotReadError } from '../../sources/angler/index.ts';
import {
  AT,
  aboutItem,
  demo,
  feedOf,
  fixtureMoves,
  limits,
  sources,
} from '../../testing/evidence.ts';
import { HttpError } from '../../util/net/http.ts';
import { collectEvidence } from '../collect/collect.ts';
import { LABELS } from './labels.ts';
import { silentSettings } from './settings.ts';
import { feedUnread, hasSilentSection } from './silent-hint.ts';

const [move] = await fixtureMoves();
if (!move) throw new Error('no fixture token');
const options = {
  now: () => new Date(AT),
  warn: () => {},
  subjectFields: demo.arrival.subjectFields,
};

function countingNews(feed: NewsFeed | Error) {
  const calls = { feed: 0, items: 0 };
  const news: NewsSource = {
    newsForCoin: async () => {
      calls.items++;
      return [];
    },
    newsByName: async () => [],
    newsFeed: async () => {
      calls.feed++;
      if (feed instanceof Error) throw feed;
      return feed;
    },
  };
  return { calls, news: { ...sources, news } };
}

const kinds = (items: { kind: string }[]) => new Set(items.map((item) => item.kind));

/** The evidence of a move whose feed read fails with `error`, and the warnings it gave. */
const collectWithFailure = async (error: Error) => {
  const warnings: string[] = [];
  const { news } = countingNews(error);
  const items = await collectEvidence(move, news, limits, {
    ...options,
    warn: (message) => warnings.push(message),
    silent: silentSettings(demo),
  });
  return { items, warnings };
};

describe('collectEvidence with the silent check', () => {
  it('reads the Angler feed once for the news items and the check', async () => {
    const { calls, news } = countingNews(feedOf([]));
    const items = await collectEvidence(move, news, limits, {
      ...options,
      silent: silentSettings(demo),
    });
    expect(calls).toEqual({ feed: 1, items: 0 });
    expect(kinds(items).has('news_check')).toBe(true);
  });

  it('keeps the old single read and adds no check without the silent option', async () => {
    const { calls, news } = countingNews(feedOf([]));
    const items = await collectEvidence(move, news, limits, options);
    expect(calls).toEqual({ feed: 0, items: 1 });
    expect(kinds(items).has('news_check')).toBe(false);
  });

  it('adds no check when the feed holds an item in the silent window', async () => {
    const hourBefore = new Date(Date.parse(AT) - 3_600_000).toISOString();
    const { news } = countingNews(feedOf([aboutItem(move.token.symbol, hourBefore)]));
    const items = await collectEvidence(move, news, limits, {
      ...options,
      silent: silentSettings(demo),
    });
    expect(kinds(items).has('news_check')).toBe(false);
  });

  it('adds no check, and no warning, when the feed was not read for want of a key', async () => {
    const { items, warnings } = await collectWithFailure(new NewsNotReadError('no key'));
    expect(hasSilentSection(items)).toBe(false);
    expect(feedUnread(items)).toBe(true);
    expect(warnings.filter((message) => /angler/.test(message))).toEqual([]);
  });

  it('adds no check, and warns by provider, when the feed failed', async () => {
    const { items, warnings } = await collectWithFailure(
      new Error('https://x.example/?key=SECRET'),
    );
    expect(hasSilentSection(items)).toBe(false);
    expect(feedUnread(items)).toBe(true);
    expect(warnings.join()).toContain('angler news');
    expect(warnings.join()).not.toContain('SECRET');
  });

  it.each([
    [401, 'Angler rejected the key (HTTP 401). Check ANGLER_API_KEY.'],
    [503, 'Angler is not answering (HTTP 503). Run again later.'],
  ])('names the setting or the wait when the Angler call answers %s', async (status, line) => {
    const { warnings } = await collectWithFailure(new HttpError(status, '/v1/news', 'angler'));
    expect(warnings.filter((message) => /angler/.test(message))).toEqual([
      `Evidence source failed: angler news. ${line}`,
    ]);
  });
});

describe('the news of a move follows the subject rule of a Who knew item', () => {
  const { symbol, name } = move.token;
  const hourBefore = new Date(Date.parse(AT) - 3_600_000).toISOString();
  const tagged = (id: number, title: string, role: 'primary' | 'mentioned'): NewsItem => ({
    ...aboutItem(symbol, hourBefore, id),
    title,
    entities: [{ type: 'coin', name, symbol, role }],
    coinNames: { [symbol]: name },
  });
  const real = tagged(1, `${symbol} passes a governance vote`, 'primary');
  const horoscope = tagged(
    2,
    'Virgo horoscope for the day: a new friendship is possible',
    'mentioned',
  );
  const laundryList = tagged(
    3,
    'Stolen funds freeze request bridged to another chain',
    'mentioned',
  );
  const collectFor = (feed: NewsFeed, silent = true) =>
    collectEvidence(
      move,
      countingNews(feed).news,
      limits,
      silent ? { ...options, silent: silentSettings(demo) } : options,
    );
  const itemValue = (items: { label: string; value: unknown }[], label: string) =>
    items.find((item) => item.label === label)?.value;

  it('cites the item the token is the subject of, not the ones that only tag it, and counts those', async () => {
    const items = await collectFor(feedOf([real, horoscope, laundryList]));
    expect(items.filter((item) => item.kind === 'news').map((item) => item.value)).toEqual([
      real.title,
    ]);
    expect(itemValue(items, LABELS.newsLeftOut)).toBe(2);
    expect(hasSilentSection(items)).toBe(false);
  });

  it('is silent when every item in the window only mentions the token', async () => {
    const items = await collectFor(feedOf([horoscope, laundryList]));
    expect(items.some((item) => item.kind === 'news')).toBe(false);
    expect(hasSilentSection(items)).toBe(true);
    expect(itemValue(items, LABELS.newsCount)).toBe(0);
    expect(itemValue(items, LABELS.newsLeftOut)).toBe(2);
  });

  it('applies the rule on the single read, without the silent check, too', async () => {
    const { news } = countingNews(feedOf([]));
    const items = await collectEvidence(
      move,
      { ...news, news: { ...news.news, newsForCoin: async () => [real, horoscope] } },
      limits,
      options,
    );
    expect(items.filter((item) => item.kind === 'news').map((item) => item.value)).toEqual([
      real.title,
    ]);
  });
});
