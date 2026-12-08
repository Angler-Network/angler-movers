import { fetchJson } from '../../http.ts';
import { apiNewsPageSchema, type NewsItem, type NewsSource, toNewsItems } from './schema.ts';

const NEWS_ENDPOINT = '/v1/news';
const NEWS_LIMIT = 20;

export type LiveOptions = { baseUrl: string; apiKey: string | undefined };

/** Without a key the source returns no news: live notes never fall back to fixture news. */
export function createLiveNewsSource({ baseUrl, apiKey }: LiveOptions): NewsSource {
  return {
    async newsForCoin(symbol: string, from: Date, to: Date): Promise<NewsItem[]> {
      if (!apiKey) return [];
      const url = new URL(NEWS_ENDPOINT, baseUrl);
      url.searchParams.set('coin', symbol.toUpperCase());
      url.searchParams.set('from', from.toISOString());
      url.searchParams.set('to', to.toISOString());
      url.searchParams.set('limit', String(NEWS_LIMIT));
      const page = await fetchJson(url.toString(), apiNewsPageSchema, NEWS_ENDPOINT, {
        headers: { Authorization: `Bearer ${apiKey}` },
      });
      return toNewsItems(page);
    },
  };
}
