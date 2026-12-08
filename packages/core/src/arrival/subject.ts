import type { ArrivedNews } from '../sources/angler/index.ts';

export type SubjectField = 'title' | 'summary';

/** A letter or digit of the Latin alphabet: the edge of a word for a ticker or a coin name. */
const EDGE = '[A-Za-z0-9]';

const escapeRegExp = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** What the rule found: which of the coin's two names stood where, and the words around it. */
export interface SubjectMatch {
  field: SubjectField;
  kind: 'symbol' | 'name';
  quote: string;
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

function quoteOf(text: string, index: number, length: number): string {
  const from = Math.max(0, index - QUOTE_CONTEXT);
  const to = Math.min(text.length, index + length + QUOTE_CONTEXT);
  return `${from > 0 ? '...' : ''}${text.slice(from, to).trim()}${to < text.length ? '...' : ''}`;
}

function find(
  text: string,
  word: string,
  flags: string,
): { index: number; length: number } | undefined {
  const found = new RegExp(`(?<!${EDGE})${escapeRegExp(word)}(?!${EDGE})`, flags).exec(text);
  return found ? { index: found.index, length: found[0].length } : undefined;
}

/**
 * Where the coin is what the news is about: its symbol (as Angler tags it, in capitals) or its name
 * (any case) stands as a whole word in one of `fields`, tried in that order. A tag is not a subject:
 * an article about a latency test can carry the tags of every coin it names in passing.
 * Undefined when none holds it.
 */
export function subjectMatch(
  news: Pick<ArrivedNews, 'title' | 'summary'>,
  symbol: string,
  name: string | undefined,
  fields: readonly SubjectField[],
): SubjectMatch | undefined {
  for (const field of fields) {
    const raw = news[field];
    if (!raw) continue;
    const text = plainText(raw);
    const bySymbol = find(text, symbol, '');
    if (bySymbol)
      return { field, kind: 'symbol', quote: quoteOf(text, bySymbol.index, bySymbol.length) };
    const byName = name === undefined ? undefined : find(text, name, 'i');
    if (byName) return { field, kind: 'name', quote: quoteOf(text, byName.index, byName.length) };
  }
  return undefined;
}
