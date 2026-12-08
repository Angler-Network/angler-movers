import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config.ts';
import { fixturesRoot } from '../../fixtures.ts';
import { readManifest } from '../../manifest.ts';
import { createNewsSource } from './index.ts';
import { apiNewsPageSchema, toNewsItems } from './schema.ts';

const FROM = new Date('2026-12-07T00:00:00Z');
const TO = new Date('2026-12-08T00:00:00Z');
const SYMBOL = 'ABC';
const manifest = await readManifest(fixturesRoot(loadConfig({ DEMO_MODE: 'true' })));
const TOKENS = manifest.tokens.map((t) => t.symbol);

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('angler fixtures (demo mode)', () => {
  const source = createNewsSource(loadConfig({ DEMO_MODE: 'true' }));

  // A token recorded with no news has no fixture file, and demo mode gives it no news items.
  it.each(TOKENS)('%s fixture parses with the schema and links to every item', async (symbol) => {
    for (const item of await source.newsForCoin(symbol, FROM, TO)) {
      expect(new URL(item.url).protocol).toBe('https:');
      expect(item.coins).toContain(symbol);
    }
  });

  it('has news for at least one recorded token', async () => {
    const counts = await Promise.all(
      TOKENS.map(async (symbol) => (await source.newsForCoin(symbol, FROM, TO)).length),
    );
    expect(Math.max(...counts)).toBeGreaterThan(0);
  });

  it('returns no news for an unknown or unsafe symbol', async () => {
    const source = createNewsSource(loadConfig({ DEMO_MODE: 'true' }));
    expect(await source.newsForCoin('NOPE', FROM, TO)).toEqual([]);
    expect(await source.newsForCoin('../config', FROM, TO)).toEqual([]);
  });
});

describe('angler live mode', () => {
  const liveEnv = {
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'cg-test',
    LLM_BASE_URL: 'https://llm.example.com/v1',
    LLM_API_KEY: 'llm-test',
    LLM_MODEL: 'test-model',
  };

  it('returns no news and makes no request without a key', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const source = createNewsSource(loadConfig(liveEnv));
    expect(await source.newsForCoin(SYMBOL, FROM, TO)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('sends the key as a bearer token and maps the response', async () => {
    const fetchMock = vi.fn(async () =>
      Response.json({
        items: [
          {
            id: 1,
            url: 'https://example.com/a',
            title: 'A',
            coins: [SYMBOL],
            importance_score: 50,
            published_at: '2026-12-07T10:00:00Z',
          },
          { id: 2, title: 'No link', importance_score: 10, published_at: '2026-12-07T09:00:00Z' },
        ],
      }),
    );
    vi.stubGlobal('fetch', fetchMock);
    const source = createNewsSource(
      loadConfig({
        ...liveEnv,
        ANGLER_API_KEY: 'ang_test',
        ANGLER_API_BASE_URL: 'https://news.example.com/api',
      }),
    );
    const news = await source.newsForCoin(SYMBOL.toLowerCase(), FROM, TO);
    expect(news.map((n) => n.id)).toEqual([1]);
    const [url, init] = fetchMock.mock.calls[0] as unknown as [string, RequestInit];
    expect(new URL(url).searchParams.get('coin')).toBe(SYMBOL);
    expect(new URL(url).pathname).toBe('/api/v1/news');
    expect((init.headers as Record<string, string>).Authorization).toBe('Bearer ang_test');
  });
});

describe('angler response schema', () => {
  it('reads a null item list, which the API sends for a coin with no news, as no news', () => {
    expect(toNewsItems(apiNewsPageSchema.parse({ items: null }))).toEqual([]);
  });

  it('rejects an item with an out-of-range importance score', () => {
    const result = apiNewsPageSchema.safeParse({
      items: [{ id: 1, title: 'x', importance_score: 500, published_at: '2026-12-07T10:00:00Z' }],
    });
    expect(result.success).toBe(false);
  });

  it('drops only the items whose link is not http(s)', () => {
    const base = { title: 'x', importance_score: 5, published_at: '2026-12-07T10:00:00Z' };
    const page = apiNewsPageSchema.parse({
      items: [
        { ...base, id: 1, url: 'javascript:alert(1)' },
        { ...base, id: 2, url: 'https://example.com/ok' },
      ],
    });
    expect(toNewsItems(page).map((n) => n.id)).toEqual([2]);
  });

  it('drops an item without a url, because a note could not link to it', () => {
    const page = apiNewsPageSchema.parse({
      items: [{ id: 1, title: 'x', importance_score: 5, published_at: '2026-12-07T10:00:00Z' }],
    });
    expect(toNewsItems(page)).toEqual([]);
  });

  it('uses the English translation of the title, and falls back to the original', () => {
    const base = { importance_score: 5, published_at: '2026-12-07T10:00:00Z' };
    const page = apiNewsPageSchema.parse({
      items: [
        {
          ...base,
          id: 1,
          url: 'https://example.com/zh',
          title: '原标题',
          lang: 'zh',
          translations: { en: { title: 'Original title' } },
        },
        { ...base, id: 2, url: 'https://example.com/ko', title: '제목', lang: 'ko' },
      ],
    });
    expect(toNewsItems(page).map((n) => n.title)).toEqual(['Original title', '제목']);
  });
});
