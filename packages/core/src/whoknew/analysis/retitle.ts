import { type NewsEvent, titleKind } from '../../arrival/index.ts';
import { languageName } from '../../arrival/subject/translation.ts';
import type { Config } from '../../config/config.ts';
import { type ArrivedNews, fetchNewsItem } from '../../sources/angler/index.ts';

type ReadItem = (id: number) => Promise<ArrivedNews | undefined>;

const isEnglish = (lang: string | undefined) => lang === undefined || /^en\b/i.test(lang);

/**
 * The English title of a post in another language. Angler adds it some minutes after the item
 * arrives, so the item is read again when its note is due. An event in English, or one that has its
 * English title already, is returned as it is. An English title that reads as a price alert, an
 * explainer or a promotion rules the item out: the reason is returned instead of an event.
 */
export function createRetitle(config: Config, read?: ReadItem) {
  const { apiKey, baseUrl } = config.angler;
  const fetchItem: ReadItem | undefined =
    read ??
    (apiKey
      ? (id) => fetchNewsItem({ baseUrl, apiKey, timeoutMs: config.httpTimeoutMs }, id)
      : undefined);
  return async (event: NewsEvent): Promise<NewsEvent | string> => {
    if (!fetchItem || event.titleTranslated || isEnglish(event.lang)) return event;
    const item = await fetchItem(event.newsId);
    if (!item) return event;
    const summary = event.summary ?? item.summary;
    if (!item.titleTranslated) return summary === event.summary ? event : { ...event, summary };
    const kind = titleKind(item.title, config.arrival.titleRules);
    if (kind) return `the English title reads as a ${kind}`;
    return {
      ...event,
      ...(summary && { summary }),
      title: item.title,
      titleTranslated: true,
      originalTitle: item.originalTitle ?? event.title,
      language: languageName(event.lang),
    };
  };
}
