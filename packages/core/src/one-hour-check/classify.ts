import { entitySkip } from '../arrival/subject/entities.ts';
import type { SubjectField } from '../arrival/subject/subject-match.ts';
import { subjectVerdict } from '../arrival/subject/verdict.ts';
import type { FollowUpOutcome, TokenRef } from '../data-model.ts';
import type { NewsFeed, NewsItem, NewsText } from '../sources/angler/index.ts';

const PRIMARY = 'primary';

const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/** Why a check gives no clear result: the reader sees the reason next to "Result unclear." */
export type UnclearReason = 'read_failed' | 'no_link' | 'no_time' | 'times_disagree' | 'page_full';

export type Verdict =
  | { outcome: Exclude<FollowUpOutcome, 'unclear' | 'no_match'>; item: NewsItem; matched: number }
  | { outcome: 'no_match'; matched: 0 }
  | { outcome: 'unclear'; reason: UnclearReason };

/**
 * Whether Angler's entities name the token as a primary subject: a coin entity with the token's
 * symbol and name. A tag in `coins` alone, an entity of the same symbol with another name, or an
 * item without entities is a ticker-only match and is never linked. `entitySkip` then rules out an
 * item where another asset of the same symbol or name is primary too.
 */
export function aboutToken(
  item: Pick<NewsText, 'entities' | 'title'>,
  token: Pick<TokenRef, 'symbol' | 'name'>,
): boolean {
  const symbol = token.symbol.toUpperCase();
  const own = item.entities?.some(
    (entity) =>
      entity.type === 'coin' &&
      entity.role === PRIMARY &&
      entity.symbol?.toUpperCase() === symbol &&
      plain(entity.name) === plain(token.name),
  );
  return own === true && entitySkip(item, symbol, token.name) === undefined;
}

type Times = { published: number; ingested: number };

function timesOf(item: NewsText): Times | 'no_time' | 'times_disagree' {
  const published = Date.parse(item.publishedAt);
  const ingested = Date.parse(item.ingestedAt ?? '');
  if (Number.isNaN(published) || Number.isNaN(ingested)) return 'no_time';
  return ingested < published ? 'times_disagree' : { published, ingested };
}

/** Of the outcomes an item can give, the first one wins: a missed item matters most. */
const ORDER = ['check_first_match', 'entered_later', 'published_after'] as const;

function outcomeOf({ published, ingested }: Times, firstLook: number): (typeof ORDER)[number] {
  if (published > firstLook) return 'published_after';
  return ingested > firstLook ? 'entered_later' : 'check_first_match';
}

/**
 * The outcome of the one-hour check. An item counts when Angler names the token as a primary
 * entity and it passes the subject rule the first look used. `firstLook` is the end of the window the first look read;
 * `checkEnd` is one hour later. Only items that had entered the feed by `checkEnd` count, so an old
 * note gets the answer a check at that hour would have given. A feed that was not read, an item
 * about the token with no link or no feed time, times that disagree, or a full page give no clear result.
 */
export function classify(
  feed: (NewsFeed & { full: boolean }) | undefined,
  token: Pick<TokenRef, 'symbol' | 'name'>,
  window: { firstLook: Date; checkEnd: Date; subjectFields: readonly SubjectField[] },
): Verdict {
  if (!feed) return { outcome: 'unclear', reason: 'read_failed' };
  const { firstLook, checkEnd, subjectFields } = window;
  // The subject rule of the first look too: an item it rightly left out never reads as a missed match.
  const about = (item: NewsText) =>
    aboutToken(item, token) && subjectVerdict(item, token.symbol, subjectFields).subject;

  const candidates: { text: NewsText; item?: NewsItem }[] = [
    ...feed.unlinked.filter(about).map((text) => ({ text })),
    ...feed.items.filter(about).map((item) => ({ text: item, item })),
  ];
  const timed: { item: NewsItem; times: Times }[] = [];
  for (const { text, item } of candidates) {
    const times = timesOf(text);
    if (typeof times === 'string') return { outcome: 'unclear', reason: times };
    if (times.ingested > checkEnd.getTime()) continue;
    if (!item) return { outcome: 'unclear', reason: 'no_link' };
    timed.push({ item, times });
  }

  const ranked = timed
    .map(({ item, times }) => ({ item, outcome: outcomeOf(times, firstLook.getTime()), times }))
    .sort(
      (a, b) =>
        ORDER.indexOf(a.outcome) - ORDER.indexOf(b.outcome) ||
        a.times.published - b.times.published,
    );
  const [first] = ranked;
  if (first) return { outcome: first.outcome, item: first.item, matched: ranked.length };
  if (feed.full) return { outcome: 'unclear', reason: 'page_full' };
  return { outcome: 'no_match', matched: 0 };
}
