import type { Config } from '../config.ts';
import type { NewsItem } from '../sources/angler/index.ts';
import { NEWS_ENDPOINT } from '../sources/angler/index.ts';
import { type EvidenceDraft, entry } from './draft.ts';

const ELLIPSIS = '…';

/** Most important first, then newest. */
function byImportance(a: NewsItem, b: NewsItem): number {
  return (
    b.importanceScore - a.importanceScore || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );
}

/** The headline is the first line: a translated title can carry the start of the article after it. */
function headline(item: NewsItem, maxChars: number): string {
  const line = item.title.split('\n')[0]?.trim() ?? '';
  return line.length <= maxChars
    ? line
    : `${line.slice(0, maxChars - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
}

/** One item per article: the same URL can come back under two ids. */
function uniqueByUrl(items: readonly NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.url) && seen.add(item.url));
}

export function newsItems(
  items: readonly NewsItem[],
  at: string,
  limits: Pick<Config['evidence'], 'newsMaxItems' | 'headlineMaxChars'>,
): EvidenceDraft[] {
  return uniqueByUrl([...items].sort(byImportance))
    .flatMap((item) => {
      const title = headline(item, limits.headlineMaxChars);
      if (!title) return [];
      return entry('news', 'News headline', title, 'text', {
        provider: 'angler',
        url: item.url,
        endpoint: NEWS_ENDPOINT,
        fetchedAt: at,
      });
    })
    .slice(0, limits.newsMaxItems);
}
