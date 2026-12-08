import { fetchJson } from '../../http.ts';
import {
  type ApiNewsPage,
  apiNewsPageSchema,
  type NewsItem,
  type NewsSource,
  toNewsItems,
} from './schema.ts';

export const NEWS_ENDPOINT = '/v1/news';

export type LiveOptions = {
  baseUrl: string;
  apiKey: string | undefined;
  newsLimit: number;
  timeoutMs: number;
};

/** Joins the route under the base path, so a base like `https://host/api` keeps its prefix. */
export function routeUrl(baseUrl: string, route: string): URL {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(route.replace(/^\//, ''), base);
}

export function bearer(apiKey: string | undefined): Record<string, string> {
  return { Authorization: `Bearer ${apiKey}` };
}

/** The page as the API returns it, for `newsForCoin` and for the fixture recorder. Needs the key. */
export async function fetchNewsPage(
  { baseUrl, apiKey, newsLimit, timeoutMs }: LiveOptions,
  symbol: string,
  from: Date,
  to: Date,
): Promise<ApiNewsPage> {
  const url = routeUrl(baseUrl, NEWS_ENDPOINT);
  url.searchParams.set('coin', symbol.toUpperCase());
  url.searchParams.set('from', from.toISOString());
  url.searchParams.set('to', to.toISOString());
  url.searchParams.set('limit', String(newsLimit));
  return fetchJson(url.toString(), apiNewsPageSchema, NEWS_ENDPOINT, timeoutMs, {
    headers: bearer(apiKey),
  });
}

/** Without a key the source returns no news: live notes never fall back to fixture news. */
export function createLiveNewsSource(options: LiveOptions): NewsSource {
  return {
    async newsForCoin(symbol: string, from: Date, to: Date): Promise<NewsItem[]> {
      if (!options.apiKey) return [];
      return toNewsItems(await fetchNewsPage(options, symbol, from, to));
    },
  };
}
