import { fetchJson } from '../../util/net/http.ts';
import {
  type ArrivedNews,
  type FeedItem,
  feedItemSchema,
  feedPageSchema,
  fromFeedItem,
} from './arrived.ts';
import { bearer, NEWS_ENDPOINT, routeUrl } from './live.ts';
import type { ConnectOptions } from './ticket.ts';

export interface RecentNews {
  /** Newest first, as the API returns them. Items with no usable link are left out. */
  items: ArrivedNews[];
  /** True when more items match than the limit returned: the window holds items this page misses. */
  truncated: boolean;
  /** Items that did not match the schema and were left out. */
  dropped: number;
}

/** Items published since `from` (and before `to`, when given), with the tags and the ingest time the list route carries. */
export async function fetchRecentNews(
  { baseUrl, apiKey, timeoutMs }: ConnectOptions,
  from: Date,
  limit: number,
  signal?: AbortSignal,
  to?: Date,
): Promise<RecentNews> {
  const url = routeUrl(baseUrl, NEWS_ENDPOINT);
  url.searchParams.set('from', from.toISOString());
  if (to) url.searchParams.set('to', to.toISOString());
  url.searchParams.set('limit', String(limit));
  const page = await fetchJson(url.toString(), feedPageSchema, NEWS_ENDPOINT, 'angler', timeoutMs, {
    headers: bearer(apiKey),
    ...(signal ? { signal } : {}),
  });
  const parsed = page.items.map((item) => feedItemSchema.safeParse(item));
  return {
    items: parsed.flatMap((item) => (item.success ? (fromFeedItem(item.data) ?? []) : [])),
    truncated: page.next_cursor !== undefined,
    dropped: parsed.filter((item) => !item.success).length,
  };
}

/** One item with its ingest time and `late` flag, which the realtime message lacks. */
export async function fetchNewsItem(
  { baseUrl, apiKey, timeoutMs }: ConnectOptions,
  id: number,
): Promise<ArrivedNews | undefined> {
  const endpoint = `${NEWS_ENDPOINT}/{id}`;
  const url = routeUrl(baseUrl, `${NEWS_ENDPOINT}/${id}`).toString();
  const item: FeedItem = await fetchJson(url, feedItemSchema, endpoint, 'angler', timeoutMs, {
    headers: bearer(apiKey),
  });
  return fromFeedItem(item);
}
