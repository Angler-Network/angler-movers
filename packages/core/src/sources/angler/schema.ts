import { z } from 'zod';

/**
 * An entity Angler found in an item: a coin has the name CoinGecko lists it under. `role` says how
 * much the item is about it (`primary` or `mentioned`); a page recorded before it was kept has none.
 */
export const entitySchema = z.object({
  type: z.string(),
  name: z.string(),
  symbol: z.string().nullish(),
  role: z.string().nullish(),
});
export type NewsEntity = z.infer<typeof entitySchema>;

/** The fields we use from the Angler `NewsItem` schema. `url` is optional there; see `toNewsItem`. */
export const apiNewsItemSchema = z.object({
  id: z.number().int(),
  url: z.string().optional(),
  title: z.string(),
  lang: z.string().optional(),
  translations: z.record(z.string(), z.object({ title: z.string().optional() })).optional(),
  summary_short: z.string().optional(),
  entities: z.array(entitySchema).nullish(),
  coins: z.array(z.string()).default([]),
  importance_score: z.number().int().min(0).max(100),
  /** False when Angler found the same story in another item. */
  is_unique: z.boolean().optional(),
  published_at: z.iso.datetime(),
  /** When the item entered the Angler feed. A string, not a datetime: an odd value must not fail the whole page. */
  ingested_at: z.string().nullish(),
});

/** Response of `GET /v1/news`. The API sends `items: null`, not an empty list, for a coin with no news. */
export const apiNewsPageSchema = z.object({
  items: z
    .array(apiNewsItemSchema)
    .nullable()
    .transform((items) => items ?? []),
});
export type ApiNewsPage = z.infer<typeof apiNewsPageSchema>;

/** What the subject rule reads of an item, linked or not. */
export type NewsText = {
  id: number;
  /** English: the `en` translation when the item is in another language. */
  title: string;
  /** The post's own title, kept when `title` is Angler's English translation of it. */
  originalTitle?: string | undefined;
  /** The language code of the post (`zh`), when Angler gives it. */
  lang?: string | undefined;
  summary?: string | undefined;
  coins: string[];
  /** Every entity Angler found, with its role. Absent where Angler gave none. */
  entities?: readonly NewsEntity[] | undefined;
  /** The coin each tag names, by symbol. Absent where Angler gave no entities. */
  coinNames?: Record<string, string> | undefined;
  publishedAt: string;
  /** When the item entered the Angler feed, as Angler sends it. Absent where Angler gave none. */
  ingestedAt?: string | undefined;
};

/** A news item that can back a claim: it always has a URL a reader can open. */
export type NewsItem = NewsText & {
  url: string;
  importanceScore: number;
};

/** The name of each coin entity by its upper-case symbol; the first entity of a symbol wins. */
export function coinNamesOf(entities: readonly NewsEntity[] | null | undefined) {
  const names: Record<string, string> = {};
  for (const { type, name, symbol } of entities ?? []) {
    const key = symbol?.toUpperCase();
    if (type === 'coin' && key && !(key in names)) names[key] = name;
  }
  return names;
}

type ApiNewsItem = z.infer<typeof apiNewsItemSchema>;

function toNewsText(item: ApiNewsItem): NewsText {
  const english = item.translations?.en?.title;
  return {
    id: item.id,
    title: english ?? item.title,
    ...(english !== undefined && english !== item.title && { originalTitle: item.title }),
    ...(item.lang && { lang: item.lang }),
    summary: item.summary_short,
    coins: item.coins,
    entities: item.entities ?? undefined,
    coinNames: item.entities ? coinNamesOf(item.entities) : undefined,
    publishedAt: item.published_at,
    ...(item.ingested_at && { ingestedAt: item.ingested_at }),
  };
}

const linkSchema = z.httpUrl();

/** The link of an item when it is an http(s) URL a reader can open. */
export function citableUrl(url: string | undefined): string | undefined {
  const link = linkSchema.safeParse(url);
  return link.success ? link.data : undefined;
}

/** Keeps only items with an http(s) link: a publisher URL becomes a link in every channel. */
export function toNewsItems(page: ApiNewsPage): NewsItem[] {
  return toNewsFeed(page).items;
}

/** One read of the feed for a coin: the items a note can cite, and the text of those it cannot. */
export interface NewsFeed {
  items: NewsItem[];
  /** The items of the page with no link a reader can open: still news in the feed, never cited. */
  unlinked: NewsText[];
  /** Publication time of every item of the page, linked or not. */
  published: string[];
}

export function toNewsFeed(page: ApiNewsPage): NewsFeed {
  const feed: NewsFeed = { items: [], unlinked: [], published: [] };
  for (const item of page.items) {
    const url = citableUrl(item.url);
    feed.published.push(item.published_at);
    if (url === undefined) feed.unlinked.push(toNewsText(item));
    else feed.items.push({ ...toNewsText(item), url, importanceScore: item.importance_score });
  }
  return feed;
}

export interface NewsSource {
  newsForCoin(symbol: string, from: Date, to: Date): Promise<NewsItem[]>;
  /** The same read as `newsForCoin`, with the times of all items. Throws when the feed was not read (no key). */
  newsFeed(symbol: string, from: Date, to: Date): Promise<NewsFeed>;
  /** Items whose text holds `name` (full text, no coin tag needed), newest first, at most `limit`. No key: none. */
  newsByName(name: string, from: Date, to: Date, limit: number): Promise<NewsItem[]>;
}
