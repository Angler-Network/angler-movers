import { fetchJson } from '../../http.ts';
import { apiNewsPageSchema, type NewsItem, type NewsSource, toNewsItems } from './schema.ts';

export const NEWS_ENDPOINT = '/v1/news';

export type LiveOptions = {
  baseUrl: string;
  apiKey: string | undefined;
  newsLimit: number;
  timeoutMs: number;
};

/** Joins the route under the base path, so a base like `https://host/api` keeps its prefix. */
function routeUrl(baseUrl: string, route: string): URL {
  const base = baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`;
  return new URL(route.replace(/^\//, ''), base);
}

/** Without a key the source returns no news: live notes never fall back to fixture news. */
export function createLiveNewsSource({
  baseUrl,
  apiKey,
  newsLimit,
  timeoutMs,
}: LiveOptions): NewsSource {
  return {
    async newsForCoin(symbol: string, from: Date, to: Date): Promise<NewsItem[]> {
      if (!apiKey) return [];
      const url = routeUrl(baseUrl, NEWS_ENDPOINT);
      url.searchParams.set('coin', symbol.toUpperCase());
      url.searchParams.set('from', from.toISOString());
      url.searchParams.set('to', to.toISOString());
      url.searchParams.set('limit', String(newsLimit));
      const page = await fetchJson(url.toString(), apiNewsPageSchema, NEWS_ENDPOINT, timeoutMs, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return toNewsItems(page);
    },
  };
}
