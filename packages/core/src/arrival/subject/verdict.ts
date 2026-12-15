import type { ArrivedNews } from '../../sources/angler/index.ts';
import { type EntitySkipKind, entitySkip } from './entities.ts';
import { namedAnywhere, subjectMatch } from './subject.ts';
import type { SubjectField, SubjectMatch } from './subject-match.ts';

export type SubjectSkipKind =
  | EntitySkipKind
  | 'no coin name from Angler'
  | 'mentioned in passing'
  | 'not the subject';

/** What the subject rule says of one tag of one item: the coin it names and where the item names it, or why it is not the subject. */
export type SubjectVerdict =
  | { subject: true; name: string | undefined; match: SubjectMatch | undefined }
  | { subject: false; kind: SubjectSkipKind; detail: string };

type Judged = Pick<
  ArrivedNews,
  'title' | 'summary' | 'lang' | 'titleTranslated' | 'entities' | 'coinNames'
>;

/**
 * Whether the coin a tag names is what the item is about: Angler gives it a name, its entities do
 * not rule it out, and its symbol or name stands in `fields` of the item. The one rule of the Who
 * knew arrival and of the news in a move note. With no fields, any tagged coin is the subject.
 */
export function subjectVerdict(
  news: Judged,
  symbol: string,
  fields: readonly SubjectField[],
): SubjectVerdict {
  const name = news.coinNames?.[symbol];
  if (news.coinNames && !name) {
    return {
      subject: false,
      kind: 'no coin name from Angler',
      detail: 'Angler names no coin for the tag',
    };
  }
  if (fields.length === 0) return { subject: true, name, match: undefined };
  const ambiguous = entitySkip(news, symbol, name);
  if (ambiguous) return { subject: false, kind: ambiguous.kind, detail: ambiguous.reason };
  const match = subjectMatch(news, symbol, name, fields);
  if (match) return { subject: true, name, match };
  return namedAnywhere(news, symbol, name)
    ? {
        subject: false,
        kind: 'mentioned in passing',
        detail: 'mentioned in passing, not in the title or the first sentence of the summary',
      }
    : { subject: false, kind: 'not the subject', detail: 'not the subject' };
}
