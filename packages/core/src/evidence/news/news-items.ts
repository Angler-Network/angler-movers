import type { Config } from '../../config/config.ts';
import { ELLIPSIS } from '../../note/format.ts';
import type { NewsItem } from '../../sources/angler/index.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';
import { anglerSource } from '../items/source.ts';

/** Most important first, then newest. */
function byImportance(a: NewsItem, b: NewsItem): number {
  return (
    b.importanceScore - a.importanceScore || Date.parse(b.publishedAt) - Date.parse(a.publishedAt)
  );
}

/** The headline is the first line: a translated title can carry the start of the article after it. */
function headline(title: string, maxChars: number): string {
  const line = title.split('\n')[0]?.trim() ?? '';
  return line.length <= maxChars
    ? line
    : `${line.slice(0, maxChars - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
}

/** The source of a headline, with the post's own title and language beside Angler's English one. */
function headlineSource(item: NewsItem, at: string, maxChars: number) {
  const original = item.originalTitle && headline(item.originalTitle, maxChars);
  const lang = original || item.originalTitle === undefined ? item.lang : undefined;
  return {
    ...anglerSource(item.url, at),
    ...(original && { originalTitle: original }),
    ...(lang && { lang }),
  };
}

/** One item per article: the same URL can come back under two ids. */
function uniqueByUrl(items: readonly NewsItem[]): NewsItem[] {
  const seen = new Set<string>();
  return items.filter((item) => !seen.has(item.url) && seen.add(item.url));
}

/** The label of a news item that carries the coin tag: the only news a move can be seen with. */
export const NEWS_HEADLINE_LABEL = 'News headline';

export function newsItems(
  items: readonly NewsItem[],
  at: string,
  limits: Pick<Config['evidence'], 'newsMaxItems' | 'headlineMaxChars'>,
  labelOf: (item: NewsItem) => string = () => NEWS_HEADLINE_LABEL,
): EvidenceDraft[] {
  return uniqueByUrl([...items].sort(byImportance))
    .flatMap((item) => {
      const title = headline(item.title, limits.headlineMaxChars);
      if (!title) return [];
      const source = headlineSource(item, at, limits.headlineMaxChars);
      return entry('news', labelOf(item), title, 'text', source);
    })
    .slice(0, limits.newsMaxItems);
}
