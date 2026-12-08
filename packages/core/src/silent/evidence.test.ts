import { describe, expect, it } from 'vitest';
import { collectEvidence } from '../evidence/collect.ts';
import { AT, demo, fixtureMoves, limits, sources } from '../evidence/testing.ts';
import { HttpError } from '../http.ts';
import type { NewsFeed, NewsSource } from '../sources/angler/index.ts';
import { NewsNotReadError } from '../sources/angler/index.ts';
import { feedUnread, hasSilentSection } from './hint.ts';
import { silentSettings } from './settings.ts';

const [move] = await fixtureMoves();
if (!move) throw new Error('no fixture token');
const options = { now: () => new Date(AT), warn: () => {} };

function countingNews(feed: NewsFeed | Error) {
  const calls = { feed: 0, items: 0 };
  const news: NewsSource = {
    newsForCoin: async () => {
      calls.items++;
      return [];
    },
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
    now: options.now,
    warn: (message) => warnings.push(message),
    silent: silentSettings(demo),
  });
  return { items, warnings };
};

describe('collectEvidence with the silent check', () => {
  it('reads the Angler feed once for the news items and the check', async () => {
    const { calls, news } = countingNews({ items: [], published: [] });
    const items = await collectEvidence(move, news, limits, {
      ...options,
      silent: silentSettings(demo),
    });
    expect(calls).toEqual({ feed: 1, items: 0 });
    expect(kinds(items).has('news_check')).toBe(true);
  });

  it('keeps the old single read and adds no check without the silent option', async () => {
    const { calls, news } = countingNews({ items: [], published: [] });
    const items = await collectEvidence(move, news, limits, options);
    expect(calls).toEqual({ feed: 0, items: 1 });
    expect(kinds(items).has('news_check')).toBe(false);
  });

  it('adds no check when the feed holds an item in the silent window', async () => {
    const published = [new Date(Date.parse(AT) - 3_600_000).toISOString()];
    const { news } = countingNews({ items: [], published });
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
