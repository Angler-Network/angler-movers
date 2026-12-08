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
  published_at: z.iso.datetime(),
});

/** Response of `GET /v1/news`. The API sends `items: null`, not an empty list, for a coin with no news. */
export const apiNewsPageSchema = z.object({
  items: z
    .array(apiNewsItemSchema)
    .nullable()
    .transform((items) => items ?? []),
});
export type ApiNewsPage = z.infer<typeof apiNewsPageSchema>;

/** A news item that can back a claim: it always has a URL a reader can open. */
export type NewsItem = {
  id: number;
  url: string;
  /** English: the `en` translation when the item is in another language. */
  title: string;
  summary?: string | undefined;
  coins: string[];
  importanceScore: number;
  publishedAt: string;
};

const linkSchema = z.httpUrl();

/** The link of an item when it is an http(s) URL a reader can open. */
export function citableUrl(url: string | undefined): string | undefined {
  const link = linkSchema.safeParse(url);
  return link.success ? link.data : undefined;
}

/** Keeps only items with an http(s) link: a publisher URL becomes a link in every channel. */
export function toNewsItems(page: ApiNewsPage): NewsItem[] {
  return page.items.flatMap((item) => {
    const url = citableUrl(item.url);
    return url === undefined
      ? []
      : [
          {
            id: item.id,
            url,
            title: item.translations?.en?.title ?? item.title,
            summary: item.summary_short,
            coins: item.coins,
            importanceScore: item.importance_score,
            publishedAt: item.published_at,
          },
        ];
  });
}

/** One read of the feed for a coin: the items a note can cite, and when every item was published. */
export interface NewsFeed {
  items: NewsItem[];
  /** Publication time of every item of the page, linked or not: an item with no link is still news in the feed. */
  published: string[];
}

export function toNewsFeed(page: ApiNewsPage): NewsFeed {
  return { items: toNewsItems(page), published: page.items.map((item) => item.published_at) };
}

export interface NewsSource {
  newsForCoin(symbol: string, from: Date, to: Date): Promise<NewsItem[]>;
  /** The same read as `newsForCoin`, with the times of all items. Throws when the feed was not read (no key). */
  newsFeed(symbol: string, from: Date, to: Date): Promise<NewsFeed>;
}
