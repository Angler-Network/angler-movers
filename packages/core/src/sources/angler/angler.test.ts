import { afterEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { failureKind, UnreachableError } from '../../util/net/http.ts';
import { createNewsSource } from './index.ts';
import { apiNewsPageSchema, toNewsItems } from './schema.ts';

const FROM = new Date('2026-12-07T00:00:00Z');
const TO = new Date('2026-12-08T00:00:00Z');
const SYMBOL = 'ABC';

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('angler fixtures (demo mode)', () => {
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

  it('returns no news and makes no request without a key, and says so once, when a note reads news', async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const source = createNewsSource(loadConfig(liveEnv));
    expect(warn).not.toHaveBeenCalled();
    expect(await source.newsForCoin(SYMBOL, FROM, TO)).toEqual([]);
    expect(await source.newsForCoin(SYMBOL, FROM, TO)).toEqual([]);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(warn).toHaveBeenCalledTimes(1);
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

describe('angler live mode: a short failure', () => {
  const env = {
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'cg-test',
    LLM_BASE_URL: 'https://llm.example.com/v1',
    LLM_API_KEY: 'llm-test',
    LLM_MODEL: 'test-model',
    ANGLER_API_KEY: 'ang_test',
    ANGLER_RETRY_DELAY_MS: '0',
    HTTP_TIMEOUT_MS: '20',
  };
  const page = () =>
    Response.json({
      items: [
        {
          id: 1,
          url: 'https://example.com/a',
          title: 'A',
          importance_score: 5,
          published_at: '2026-12-07T10:00:00Z',
        },
      ],
    });
  /** A host that never answers: the call ends at its time limit. */
  const timeout = (_url: string, init: RequestInit) =>
    new Promise<Response>((_resolve, reject) => {
      init.signal?.addEventListener('abort', () => reject(new Error('aborted')));
    });

  it.each([
    ['HTTP 500', async () => new Response('', { status: 500 })],
    ['HTTP 429', async () => new Response('', { status: 429 })],
    ['a timeout', timeout],
  ])('reads the feed again once after %s', async (_name, first) => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(first)
      .mockImplementation(async () => page());
    vi.stubGlobal('fetch', fetchMock);
    const feed = await createNewsSource(loadConfig(env)).newsFeed(SYMBOL, FROM, TO);
    expect(feed.items).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it.each([
    ['a rejected key', 401],
    ['an unknown route', 404],
  ])('does not retry after %s', async (_name, status) => {
    const fetchMock = vi.fn(async () => new Response('', { status }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(createNewsSource(loadConfig(env)).newsFeed(SYMBOL, FROM, TO)).rejects.toThrow(
      `HTTP ${status}`,
    );
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  /** A kept-alive socket the server already closed: fetch fails with no answer and no timeout. */
  const dropped = async (): Promise<Response> => {
    throw new TypeError('fetch failed', {
      cause: Object.assign(new Error('other side closed'), { code: 'UND_ERR_SOCKET' }),
    });
  };

  it('sends a read whose connection broke again at once, on a new connection', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(dropped)
      .mockImplementation(async () => page());
    vi.stubGlobal('fetch', fetchMock);
    const feed = await createNewsSource(loadConfig(env)).newsFeed(SYMBOL, FROM, TO);
    expect(feed.items).toHaveLength(1);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('reads again after the wait when the connection keeps breaking, then names the network error', async () => {
    const fetchMock = vi.fn(dropped);
    vi.stubGlobal('fetch', fetchMock);
    const failure = await createNewsSource(loadConfig(env))
      .newsFeed(SYMBOL, FROM, TO)
      .catch((error: unknown) => error);
    expect(failure).toBeInstanceOf(UnreachableError);
    expect(failureKind(failure)).toBe('no answer (UND_ERR_SOCKET)');
    // Two tries on a new connection, before and after the wait.
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('gives up after the one retry', async () => {
    const fetchMock = vi.fn(async () => new Response('', { status: 503 }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(createNewsSource(loadConfig(env)).newsFeed(SYMBOL, FROM, TO)).rejects.toThrow(
      'HTTP 503',
    );
    expect(fetchMock).toHaveBeenCalledTimes(2);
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
