import type { SubjectField } from '../../arrival/subject/subject-match.ts';
import { subjectVerdict } from '../../arrival/subject/verdict.ts';
import type { NewsFeed, NewsText } from '../../sources/angler/index.ts';

export interface BySubject<T extends NewsText> {
  /** The items the coin is the subject of, by the rule a Who knew item must pass. */
  about: T[];
  /** The items that tag the coin but only mention it, or are about another asset. */
  leftOut: T[];
}

/** Splits the items Angler tagged with `symbol` by the subject rule of the Who knew arrival. */
export function bySubject<T extends NewsText>(
  items: readonly T[],
  symbol: string,
  fields: readonly SubjectField[],
): BySubject<T> {
  const split: BySubject<T> = { about: [], leftOut: [] };
  for (const item of items) {
    (subjectVerdict(item, symbol, fields).subject ? split.about : split.leftOut).push(item);
  }
  return split;
}

/** A feed split by the rule: `linked` can be cited; `about` and `leftOut` also hold the items with no link, which are still news in the feed. */
export function feedBySubject(feed: NewsFeed, symbol: string, fields: readonly SubjectField[]) {
  const linked = bySubject(feed.items, symbol, fields);
  const unlinked = bySubject(feed.unlinked, symbol, fields);
  return {
    linked: linked.about,
    about: [...linked.about, ...unlinked.about],
    leftOut: [...linked.leftOut, ...unlinked.leftOut],
  };
}
