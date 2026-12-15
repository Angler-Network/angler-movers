import { fetchJson } from '../../util/net/http.ts';
import { retryOnce } from './retry.ts';
import {
  type ApiNewsPage,
  apiNewsPageSchema,
  type NewsFeed,
  type NewsItem,
  type NewsSource,
  toNewsFeed,
  toNewsItems,
} from './schema.ts';

export const NEWS_ENDPOINT = '/v1/news';

export type LiveOptions = {
  baseUrl: string;
  apiKey: string | undefined;
  newsLimit: number;
  timeoutMs: number;
  /** Wait before the one retry of a read that failed for a short time. */
  retryDelayMs: number;
};

/** Joins the route under the base path, so a base like `https://host/api` keeps its prefix. */
export function routeUrl(baseUrl: string, route: string): URL {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(route.replace(/^\//, ''), base);
}

export function bearer(apiKey: string | undefined): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}` };
}

/** The request for one coin and window, with no key: what a reader with a key can repeat. */
export function newsQueryUrl(
  { baseUrl, newsLimit }: Pick<LiveOptions, 'baseUrl' | 'newsLimit'>,
  symbol: string,
  from: Date,
  to: Date,
): string {
  const url = routeUrl(baseUrl, NEWS_ENDPOINT);
  url.searchParams.set('coin', symbol.toUpperCase());
  url.searchParams.set('from', from.toISOString());
  url.searchParams.set('to', to.toISOString());
  url.searchParams.set('limit', String(newsLimit));
  return url.toString();
}

/** The full-text query for a name and window: a reader with a key can repeat it. */
export function nameQueryUrl(
  { baseUrl }: Pick<LiveOptions, 'baseUrl'>,
  name: string,
  from: Date,
  to: Date,
  limit: number,
): string {
  const url = routeUrl(baseUrl, NEWS_ENDPOINT);
  url.searchParams.set('q', name);
  url.searchParams.set('from', from.toISOString());
  url.searchParams.set('to', to.toISOString());
  url.searchParams.set('limit', String(limit));
  return url.toString();
}

export interface NewsRequest {
  /** A page a reader can open: the public Angler feed. The API route answers 401 without a key. */
  pageUrl: string;
  /** The API route with its query, without host and key: what a reader with a key can repeat. */
  endpoint: string;
}

/** The request that read the feed for one coin and window, as a source can cite it. */
export function newsRequest(
  options: Pick<LiveOptions, 'baseUrl' | 'newsLimit'> & { newsPageUrl: string },
  symbol: string,
  from: Date,
  to: Date,
): NewsRequest {
  const { pathname, search } = new URL(newsQueryUrl(options, symbol, from, to));
  return { pageUrl: options.newsPageUrl, endpoint: `${pathname}${search}` };
}

/** The page as the API returns it, for `newsForCoin` and for the fixture recorder. Needs the key. */
export function fetchNewsPage(
  options: LiveOptions,
  symbol: string,
  from: Date,
  to: Date,
): Promise<ApiNewsPage> {
  return fetchPage(options, newsQueryUrl(options, symbol, from, to));
}

function fetchPage(options: LiveOptions, url: string): Promise<ApiNewsPage> {
  return fetchJson(url, apiNewsPageSchema, NEWS_ENDPOINT, 'angler', options.timeoutMs, {
    headers: bearer(options.apiKey),
  });
}

export class NewsNotReadError extends Error {
  override name = 'NewsNotReadError';
}

/** Without a key the source returns no news: live notes never fall back to fixture news. */
export function createLiveNewsSource(options: LiveOptions): NewsSource {
  let warned = false;
  return {
    async newsForCoin(symbol: string, from: Date, to: Date): Promise<NewsItem[]> {
      if (!options.apiKey) {
        // Said when a note is about to be written without news, not when a command that writes none starts.
        if (!warned) console.warn('ANGLER_API_KEY is not set: live notes carry no news.');
        warned = true;
        return [];
      }
      return toNewsItems(
        await retryOnce(() => fetchNewsPage(options, symbol, from, to), options.retryDelayMs),
      );
    },
    async newsByName(name: string, from: Date, to: Date, limit: number): Promise<NewsItem[]> {
      if (!options.apiKey) return [];
      const url = nameQueryUrl(options, name, from, to, limit);
      return toNewsItems(await retryOnce(() => fetchPage(options, url), options.retryDelayMs));
    },
    async newsFeed(symbol: string, from: Date, to: Date): Promise<NewsFeed> {
      if (!options.apiKey) {
        throw new NewsNotReadError('ANGLER_API_KEY is empty: the feed was not read');
      }
      return toNewsFeed(
        await retryOnce(() => fetchNewsPage(options, symbol, from, to), options.retryDelayMs),
      );
    },
  };
}
