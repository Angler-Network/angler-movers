import type { Config } from '../../config/config.ts';
import type { Move } from '../../data-model.ts';
import type { NewsItem, NewsSource } from '../../sources/angler/index.ts';
import { MS_PER_DAY, MS_PER_HOUR } from '../../util/time.ts';
import { attempt, type Context } from '../collect/attempt.ts';
import type { EvidenceDraft } from '../collect/draft.ts';
import { WINDOWS } from '../items/window.ts';
import { newsItems } from './news-items.ts';

/** The start of every label of a story that names the token and carries no coin tag. */
export const NAME_NEWS_PREFIX = 'News about the name';

export type NamePlace = 'before' | 'during' | 'after';

const PLACE_TEXT: Record<NamePlace, string> = {
  before: 'published before the move started',
  during: 'published during the move',
  after: 'published after the move',
};

export const nameNewsLabel = (place: NamePlace): string =>
  `${NAME_NEWS_PREFIX}, ${PLACE_TEXT[place]}`;

/** Where a story stands against the move: before its window starts, inside it, or after it ends. */
export function placeOf(publishedAt: string, from: number, to: number): NamePlace {
  const at = Date.parse(publishedAt);
  if (at < from) return 'before';
  return at <= to ? 'during' : 'after';
}

const escapeRegex = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** The text search also matches a body: only a story that names the token in its title or summary counts. */
export function namesToken(item: Pick<NewsItem, 'title' | 'summary'>, name: string): boolean {
  const pattern = new RegExp(`(?<![\\p{L}\\p{N}])${escapeRegex(name)}(?![\\p{L}\\p{N}])`, 'iu');
  return pattern.test(`${item.title}\n${item.summary ?? ''}`);
}

const wordPattern = (word: string, flags: string) =>
  // Only a Latin letter or a digit joins a word: "Swap测试版" holds the word "Swap", "Swaps" does not.
  new RegExp(`(?<![A-Za-z0-9])${escapeRegex(word)}(?![A-Za-z0-9])`, flags);

/**
 * A name is shared with things that are not the token: a planet, a campus, a person. A story counts
 * only when it also speaks of the token: the symbol as a word in capitals (`JUP`, `$JUP`) or one of
 * the context words (`token`, `swap`, `Solana`).
 */
export function inTokenContext(
  item: Pick<NewsItem, 'title' | 'summary'>,
  symbol: string,
  contextWords: readonly string[],
): boolean {
  const text = `${item.title}\n${item.summary ?? ''}`;
  if (wordPattern(symbol.toUpperCase(), 'u').test(text)) return true;
  return contextWords.some((word) => wordPattern(word, 'iu').test(text));
}

/**
 * A name the feed names often is noise: the hits over the days before the move, counted from the
 * stories that name it in their title or summary. A page that reached its limit is common whatever
 * it holds, because the count then stops at the limit.
 */
export function isCommonName(
  baseline: readonly NewsItem[],
  name: string,
  { limit, hits }: { limit: number; hits: number },
): boolean {
  return (
    baseline.length >= limit || baseline.filter((item) => namesToken(item, name)).length >= hits
  );
}

export type NameNewsSettings = Pick<
  Config['angler'],
  'newsLimit' | 'nameBaselineDays' | 'nameBaselineLimit' | 'nameCommonHits' | 'nameContextWords'
>;

/**
 * Stories that name the token with no coin tag, from one window before the move starts to the time
 * of the read. The coin query keeps its place: these are weaker, and the card and the note say so.
 * A name equal to the symbol is covered by the coin query. A failed call drops the items.
 */
/** The stories that name the token, and when each was published, by its address. */
export type NameNews = { drafts: EvidenceDraft[]; published: ReadonlyMap<string, string> };

export async function collectNameNews(
  move: Move,
  source: NewsSource,
  settings: NameNewsSettings,
  limits: Pick<Config['evidence'], 'newsMaxItems' | 'headlineMaxChars'>,
  tagged: ReadonlySet<string>,
  ctx: Context,
): Promise<NameNews> {
  const { name, symbol } = move.token;
  if (!name || name.toLowerCase() === symbol.toLowerCase())
    return { drafts: [], published: new Map() };
  const windowMs = WINDOWS[move.window].hours * MS_PER_HOUR;
  const end = Date.parse(move.detectedAt);
  const start = end - windowMs;
  const found = await attempt('angler', 'news_by_name', ctx, async () => {
    const baseline = await source.newsByName(
      name,
      new Date(start - settings.nameBaselineDays * MS_PER_DAY),
      new Date(start),
      settings.nameBaselineLimit,
    );
    if (
      isCommonName(baseline, name, {
        limit: settings.nameBaselineLimit,
        hits: settings.nameCommonHits,
      })
    ) {
      return [];
    }
    return source.newsByName(
      name,
      new Date(start - windowMs),
      new Date(Date.parse(ctx.at)),
      settings.newsLimit,
    );
  });
  const items = (found ?? []).filter(
    (item) =>
      namesToken(item, name) &&
      inTokenContext(item, symbol, settings.nameContextWords) &&
      !tagged.has(item.url),
  );
  return {
    drafts: newsItems(items, ctx.at, limits, (item) =>
      nameNewsLabel(placeOf(item.publishedAt, start, end)),
    ),
    published: new Map(items.map((item) => [item.url, item.publishedAt])),
  };
}
