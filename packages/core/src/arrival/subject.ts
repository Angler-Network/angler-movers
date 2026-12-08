import type { ArrivedNews } from '../sources/angler/index.ts';

export type SubjectField = 'title' | 'summary';

/** A letter or digit of the Latin alphabet: the edge of a word for a ticker or a coin name. */
const EDGE = '[A-Za-z0-9]';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function holdsWord(text: string, word: string, flags: string): boolean {
  return new RegExp(`(?<!${EDGE})${escapeRegExp(word)}(?!${EDGE})`, flags).test(text);
}

/**
 * Whether the coin is what the news is about: its name (any case) or its symbol (as Angler tags it,
 * in capitals) stands as a whole word in one of `fields`. A tag is not a subject: an article about
 * a latency test can carry the tags of every coin it names in passing. With no field the rule is off.
 */
export function isSubject(
  news: Pick<ArrivedNews, 'title' | 'summary'>,
  symbol: string,
  name: string | undefined,
  fields: readonly SubjectField[],
): boolean {
  if (fields.length === 0) return true;
  return fields.some((field) => {
    const text = news[field];
    if (!text) return false;
    return holdsWord(text, symbol, '') || (name !== undefined && holdsWord(text, name, 'i'));
  });
}
