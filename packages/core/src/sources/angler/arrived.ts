import { z } from 'zod';
import {
  type apiNewsItemSchema as ApiItemSchema,
  apiNewsItemSchema,
  citableUrl,
  coinNamesOf,
  entitySchema,
  type NewsEntity,
} from './schema.ts';

/** A news item that mentions coins, from the realtime channel, the list route or a fixture. */
export type ArrivedNews = {
  id: number;
  title: string;
  url: string;
  publishedAt: string;
  /** Uppercase symbols as Angler tags them. */
  coins: string[];
  /** Absent from the realtime message and from fixtures recorded before the field was stored. */
  ingestedAt?: string | undefined;
  /** Absent from the realtime message: `GET /v1/news/{id}` has it. A late item is never pushed. */
  late?: boolean | undefined;
  /**
   * The coin each tag names, by symbol, as Angler's entities give it. Absent from fixtures
   * recorded before entities were kept: a tag with no name can then only be matched by its symbol.
   */
  coinNames?: Record<string, string> | undefined;
  /** Every entity Angler found, with its role. Absent where Angler gave none (a fixture recorded before they were kept). */
  entities?: readonly NewsEntity[] | undefined;
  /** The short summary Angler gives, when it gives one. English, whatever the language of the post. */
  summary?: string | undefined;
  /** The language code of the post (`ko`), when Angler gives it. */
  lang?: string | undefined;
  /** Angler says another item is the same story. Absent from the realtime message and from older fixtures. */
  unique?: boolean | undefined;
  /** `title` is Angler's English translation: the post's own title differs. */
  titleTranslated?: boolean | undefined;
  /** The post's own title, kept when `title` is Angler's English translation of it. */
  originalTitle?: string | undefined;
};

/** The English title Angler gives a post in another language, or the post's own title. */
function titleOf(title: string, english: string | null | undefined) {
  const translated = english != null && english !== title;
  return translated
    ? { title: english, titleTranslated: true, originalTitle: title }
    : { title, titleTranslated: false };
}

/** A publisher offset is possible (the realtime stage is raw), so a time is normalised to UTC. */
export const utcTime = z.iso
  .datetime({ offset: true })
  .transform((value) => (value.endsWith('Z') ? value : new Date(value).toISOString()));

/** `GET /v1/news` and `GET /v1/news/{id}`: the fields the arrival adds to the shared item schema. */
export const feedItemSchema = apiNewsItemSchema.extend({
  published_at: utcTime,
  ingested_at: utcTime,
  late: z.boolean().default(false),
});
export type FeedItem = z.infer<typeof feedItemSchema>;

/** Items stay unparsed here: one bad item must not fail the page. `fetchRecentNews` parses each. */
export const feedPageSchema = z.object({
  items: z
    .array(z.unknown())
    .nullable()
    .transform((items) => items ?? []),
  next_cursor: z.string().optional(),
});

/** Message of the `news.enriched` channel: the enriched item inside an envelope. */
const enrichedMessageSchema = z.object({
  news_item_id: z.number().int(),
  item: z.object({
    url: z.string().optional(),
    title: z.string(),
    lang: z.string().nullish(),
    title_en: z.string().nullish(),
    translations: z.record(z.string(), z.object({ title: z.string().nullish() })).nullish(),
    // The realtime message tags coins as `{symbol, relevance}`, the REST routes as plain symbols.
    coins: z.array(z.object({ symbol: z.string() })).nullish(),
    entities: z.array(entitySchema).nullish(),
    summary_short: z.string().nullish(),
    published_at: utcTime,
  }),
});

/** An item of a page as the news route or a fixture holds it: no ingest time, no `late` flag. */
export function fromApiItem(item: z.infer<typeof ApiItemSchema>): ArrivedNews | undefined {
  const url = citableUrl(item.url);
  if (url === undefined) return undefined;
  return {
    id: item.id,
    ...titleOf(item.title, item.translations?.en?.title),
    lang: item.lang,
    url,
    publishedAt: item.published_at,
    coins: item.coins,
    coinNames: item.entities ? coinNamesOf(item.entities) : undefined,
    entities: item.entities ?? undefined,
    summary: item.summary_short,
    unique: item.is_unique,
  };
}

/** An item with no http(s) link cannot back a claim, so it is dropped here. */
export function fromFeedItem(item: FeedItem): ArrivedNews | undefined {
  const news = fromApiItem(item);
  return (
    news && {
      ...news,
      ingestedAt: item.ingested_at,
      late: item.late,
      coinNames: coinNamesOf(item.entities),
    }
  );
}

/** The item of a realtime message, or undefined when the message is not a usable news item. */
export function fromEnrichedMessage(data: unknown): ArrivedNews | undefined {
  const parsed = enrichedMessageSchema.safeParse(data);
  if (!parsed.success) return undefined;
  const { news_item_id: id, item } = parsed.data;
  const url = citableUrl(item.url);
  if (url === undefined) return undefined;
  return {
    id,
    ...titleOf(item.title, item.translations?.en?.title ?? item.title_en),
    lang: item.lang ?? undefined,
    url,
    publishedAt: item.published_at,
    coins: (item.coins ?? []).map((coin) => coin.symbol.toUpperCase()),
    coinNames: coinNamesOf(item.entities),
    entities: item.entities ?? undefined,
    summary: item.summary_short ?? undefined,
  };
}
