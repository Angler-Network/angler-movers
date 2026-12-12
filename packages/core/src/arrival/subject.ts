import { ELLIPSIS } from '../note/format.ts';
import type { ArrivedNews } from '../sources/angler/index.ts';
import { languageName, summaryTranslated } from './translation.ts';

export type SubjectField = 'title' | 'summary';

/** A letter or digit of the Latin alphabet: the edge of a word for a ticker or a coin name. */
const EDGE = '[A-Za-z0-9]';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What the rule found: which of the coin's two names stood where, and the words around it. */
export interface SubjectMatch {
  field: SubjectField;
  kind: 'symbol' | 'name';
  quote: string;
  /** The quoted text is Angler's English title or summary of a post in another language. */
  translated: boolean;
  /** The English name of the post's language, when Angler gives it and the quote is a translation. */
  language?: string | undefined;
}

/** Angler's summary is Markdown: a backslash before a punctuation mark only escapes it. */
const withoutEscapes = (text: string) => text.replace(/\\([\\`*_{}[\]()#+\-.!~|])/g, '$1');

/** The words as a reader sees them: links and emphasis marks of the Markdown removed, runs of white space one space. */
const plainText = (text: string) =>
  withoutEscapes(text)
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/[*`~]+/g, '')
    .replace(/\s+/g, ' ');

/** Characters kept on each side of the match in its quote. */
const QUOTE_CONTEXT = 50;

/**
 * The words around a match, cut at a word edge on each side: a quote that ends in half a word is no
 * evidence of the link. The match itself stays whole, whatever its length.
 */
function quoteOf(text: string, index: number, length: number): string {
  const matchEnd = index + length;
  let from = Math.max(0, index - QUOTE_CONTEXT);
  let to = Math.min(text.length, matchEnd + QUOTE_CONTEXT);
  if (from > 0 && text[from - 1] !== ' ') {
    const space = text.indexOf(' ', from);
    from = space === -1 || space >= index ? index : space + 1;
  }
  if (to < text.length && text[to] !== ' ') {
    const space = text.lastIndexOf(' ', to);
    to = Math.max(space, matchEnd);
  }
  return `${from > 0 ? ELLIPSIS : ''}${text.slice(from, to).trim()}${to < text.length ? ELLIPSIS : ''}`;
}

function find(
  text: string,
  word: string,
  flags: string,
): { index: number; length: number } | undefined {
  const found = new RegExp(`(?<!${EDGE})${escapeRegExp(word)}(?!${EDGE})`, flags).exec(text);
  return found ? { index: found.index, length: found[0].length } : undefined;
}

/** Marks that join the words of a coin name: "Pump.fun", "Wrapped-SOL", "Pump fun". */
const JOIN = /[\s.-]+/;

/**
 * A coin name as a whole word, in any case, whatever joins its parts: "Pump.fun" stands in
 * "Pumpfun", "Pump Fun" and "Pump-fun". A name of one word is matched as it is.
 */
function findName(text: string, name: string): { index: number; length: number } | undefined {
  const parts = name.split(JOIN).filter(Boolean);
  if (parts.length < 2) return find(text, name, 'i');
  const pattern = parts.map(escapeRegExp).join('[\\s.\\-]?');
  const found = new RegExp(`(?<!${EDGE})${pattern}(?!${EDGE})`, 'i').exec(text);
  return found ? { index: found.index, length: found[0].length } : undefined;
}

/**
 * Where a coin first stands in the title as a whole word, by its symbol or its name in any case, or
 * undefined when the title does not name it. Case does not matter here: Angler lists "Manifesting"
 * under the symbol MANIFEST while the headline says "Manifest".
 */
export function titleIndex(
  news: Pick<ArrivedNews, 'title'>,
  symbol: string | null | undefined,
  name: string | undefined,
): number | undefined {
  const text = plainText(news.title);
  const at = [symbol ? find(text, symbol, 'i') : undefined, name ? findName(text, name) : undefined]
    .flatMap((found) => (found ? [found.index] : []))
    .sort((a, b) => a - b);
  return at[0];
}

/**
 * The first sentence of a text. A period ends it only after a lowercase letter, a digit or a
 * closing mark and before a capital, a digit or an opening mark, so "U.S. SEC" and "0.5 percent"
 * stay whole.
 */
export function firstSentence(text: string): string {
  const [first = ''] = text.split(/(?<=[a-z0-9)"'\]][.!?])\s+(?=[A-Z0-9"'([])/);
  return first;
}

/** The text of a field that decides the subject: the title, or the first sentence of the summary. */
const subjectText = (news: Pick<ArrivedNews, 'title' | 'summary'>, field: SubjectField) => {
  const raw = news[field];
  if (!raw) return undefined;
  const text = plainText(raw);
  return field === 'summary' ? firstSentence(text) : text;
};

/** Whether the symbol or the name stands as a whole word anywhere in the title or the summary. */
export function namedAnywhere(
  news: Pick<ArrivedNews, 'title' | 'summary'>,
  symbol: string,
  name: string | undefined,
): boolean {
  return [news.title, news.summary].some((raw) => {
    if (!raw) return false;
    const text = plainText(raw);
    return (
      find(text, symbol, '') !== undefined ||
      (name !== undefined && findName(text, name) !== undefined)
    );
  });
}

/**
 * Where the coin is what the news is about: its symbol (as Angler tags it, in capitals) or its name
 * (any case) stands as a whole word in one of `fields`, tried in that order. For the summary only
 * its first sentence counts: a coin named further down is mentioned in passing. A tag is not a
 * subject: an article about a latency test can carry the tags of every coin it names in passing.
 * Undefined when none holds it.
 */
export function subjectMatch(
  news: Pick<ArrivedNews, 'title' | 'summary' | 'lang' | 'titleTranslated'>,
  symbol: string,
  name: string | undefined,
  fields: readonly SubjectField[],
): SubjectMatch | undefined {
  for (const field of fields) {
    const text = subjectText(news, field);
    if (!text) continue;
    const translated = field === 'title' ? news.titleTranslated === true : summaryTranslated(news);
    const where = { field, translated, language: translated ? languageName(news.lang) : undefined };
    const bySymbol = find(text, symbol, '');
    if (bySymbol)
      return { ...where, kind: 'symbol', quote: quoteOf(text, bySymbol.index, bySymbol.length) };
    const byName = name === undefined ? undefined : findName(text, name);
    if (byName)
      return { ...where, kind: 'name', quote: quoteOf(text, byName.index, byName.length) };
  }
  return undefined;
}
