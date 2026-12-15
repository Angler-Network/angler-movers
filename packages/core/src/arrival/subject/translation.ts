import type { ArrivedNews } from '../../sources/angler/index.ts';
import type { SubjectMatch } from './subject-match.ts';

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

/**
 * What a reader of English needs next to a title that stays in the post's own language: the name of
 * that language and Angler's English summary of the post, when it gives one. Undefined for a title in
 * English or one that Angler has translated.
 */
export function foreignTitle(
  news: Pick<ArrivedNews, 'lang' | 'titleTranslated' | 'summary'>,
): { language: string; summary?: string } | undefined {
  const primary = news.lang?.split('-')[0]?.toLowerCase();
  const language = languageName(primary);
  if (news.titleTranslated || !primary || primary === 'en' || !language) return undefined;
  return { language, ...(news.summary && { summary: news.summary }) };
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

/** What a page or a text shows of a news title: Angler's English title first, the post's own second. */
export interface NewsTitles {
  /** Shown first: Angler's English title, or the post's own title when Angler gives none. */
  title: string;
  /** The post's own title, shown second, when `title` is Angler's English translation of it. */
  original?: string;
  /** The language code of the post: of `original` when it is set, else of `title`. Absent for English. */
  lang?: string;
}

type Titled = {
  title: string;
  originalTitle?: string | undefined;
  lang?: string | undefined;
};

/**
 * The titles of a news item in the order a reader of English needs them. No title is ever made up:
 * an item with no English title from Angler shows its own title only, and a post in English shows
 * its own title once.
 */
export function newsTitles({ title, originalTitle, lang }: Titled): NewsTitles {
  const primary = lang?.split('-')[0]?.toLowerCase();
  const foreign = primary !== undefined && primary !== 'en' ? lang : undefined;
  if (!originalTitle || originalTitle === title)
    return { title, ...(foreign && { lang: foreign }) };
  if (primary === 'en') return { title: originalTitle };
  return { title, original: originalTitle, ...(foreign && { lang: foreign }) };
}

/** The titles on one line of plain text: the English title, then the post's own in brackets. */
export function newsTitleText(news: Titled): string {
  const { title, original, lang } = newsTitles(news);
  if (!original) return title;
  const language = languageName(lang?.split('-')[0]?.toLowerCase());
  return `${title} (${language ? `in ${language}` : 'original'}: ${original})`;
}

/**
 * What a stored note keeps to show the post's own title beside Angler's English one. The language
 * code is kept only when it is the language of a stored title, never for an English title alone.
 */
export function ownTitle(news: Pick<ArrivedNews, 'titleTranslated' | 'originalTitle' | 'lang'>): {
  originalTitle?: string;
  lang?: string;
} {
  const { originalTitle, lang } = news;
  const known = originalTitle !== undefined || !news.titleTranslated;
  return { ...(originalTitle && { originalTitle }), ...(known && lang && { lang }) };
}
