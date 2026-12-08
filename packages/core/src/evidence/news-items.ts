import type { NewsItem } from '../sources/angler/index.ts';
import { NEWS_ENDPOINT } from '../sources/angler/index.ts';
import { type EvidenceDraft, entry } from './draft.ts';

export const MAX_NEWS_ITEMS = 5;

/** Most important first, then newest. */
function byImportance(a: NewsItem, b: NewsItem): number {
  return (
    b.importanceScore - a.importanceScore || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );
}

/** The headline is the first line: a translated title can carry the start of the article after it. */
function headline(item: NewsItem): string {
  return item.title.split('\n')[0]?.trim() ?? '';
}

export function newsItems(items: readonly NewsItem[], at: string): EvidenceDraft[] {
  return [...items]
    .sort(byImportance)
    .flatMap((item) => {
      const title = headline(item);
      if (!title) return [];
      return entry('news', 'News headline', title, 'text', {
        provider: 'angler',
        url: item.url,
        endpoint: NEWS_ENDPOINT,
        fetchedAt: at,
      });
    })
    .slice(0, MAX_NEWS_ITEMS);
}
