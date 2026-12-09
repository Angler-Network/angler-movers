import type { ArrivedNews } from '../sources/angler/index.ts';
import type { SubjectMatch } from './subject.ts';

const names = new Intl.DisplayNames(['en'], { type: 'language' });

/** The English name of a language code ("ko" gives "Korean"); undefined when the code names none. */
export function languageName(code: string | undefined): string | undefined {
  if (!code) return undefined;
  try {
    const name = names.of(code);
    return name === code ? undefined : name;
  } catch {
    return undefined;
  }
}

/**
 * Whether Angler's summary of the item is not the post's own text. The summary is always English, so
 * it is Angler's words when the post is in another language, and also when only the title says so.
 */
export function summaryTranslated(news: Pick<ArrivedNews, 'lang' | 'titleTranslated'>): boolean {
  const primary = news.lang?.split('-')[0]?.toLowerCase();
  return news.titleTranslated === true || (primary !== undefined && primary !== 'en');
}

const postLanguage = (language: string | undefined) =>
  language ? ` (the post is in ${language})` : '';

/** The title as the note quotes it: the post's own, or the English title that Angler gives it. */
export function titleLabel(translated: boolean, language: string | undefined): string {
  return translated
    ? `English title Angler gives the post${postLanguage(language)}`
    : 'News headline';
}

/** Where the words of a match stand. A translation is never called the title or the summary of the news. */
export function matchPlace({ field, translated, language }: SubjectMatch): string {
  if (field === 'title')
    return translated
      ? `the English title Angler gives the post${postLanguage(language)}`
      : 'the title of the news';
  return translated
    ? `the first sentence of the English summary Angler gives the post${postLanguage(language)}`
    : 'the first sentence of the summary of the news';
}
