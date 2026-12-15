import type { Evidence, Move } from '../../data-model.ts';
import { CATEGORY_CHANGE_LABEL, MARKET_CHANGE_LABEL } from '../collect/fetch-coingecko.ts';
import { NEWS_HEADLINE_LABEL } from '../news/news-items.ts';
import { noteChangeItem } from './move-change.ts';

/** What the data shows next to a move, by fixed rules: the first that holds wins, "not known" is a valid answer. */
export type Cause =
  | 'with-the-market'
  | 'with-the-category'
  | 'news'
  | 'new-pool'
  | 'large-trades'
  | 'unknown';

const SEEN_WITH: Record<Exclude<Cause, 'unknown'>, string> = {
  'with-the-market': 'the market',
  'with-the-category': 'its category',
  news: 'news',
  'new-pool': 'a new pool',
  'large-trades': 'large trades',
};

/**
 * What a screen says about a cause: what the data shows next to the move, never a claim of why. A
 * move that no rule fits says the cause is not known.
 */
export const causeLabel = (cause: Cause): string =>
  cause === 'unknown' ? 'Cause not known' : `Seen with ${SEEN_WITH[cause]}`;

/**
 * The cause label of a move, from its evidence and no model. "With the market": SOL went the same
 * way over the same window by at least `marketShare` of the token's change; "With its category": the same of the token's
 * category over 24 hours. "News": a news item
 * about the token passes the subject rule. "New pool" and "Large trades": the evidence holds them.
 */
export function causeOf(
  move: Pick<Move, 'changePct'>,
  evidence: readonly Evidence[],
  { marketShare }: { marketShare: number },
): Cause {
  const own = noteChangeItem(evidence)?.value ?? move.changePct;
  const goesWith = (other: Evidence | undefined) =>
    typeof other?.value === 'number' &&
    typeof own === 'number' &&
    Math.sign(other.value) === Math.sign(own) &&
    Math.abs(other.value) >= marketShare * Math.abs(own);
  const sol = evidence.find(
    (item) => item.kind === 'price_change' && item.label === MARKET_CHANGE_LABEL,
  );
  if (goesWith(sol)) return 'with-the-market';
  const category = evidence.find(
    (item) => item.kind === 'market_cap' && item.label.startsWith(CATEGORY_CHANGE_LABEL),
  );
  if (goesWith(category)) return 'with-the-category';
  if (evidence.some((item) => item.kind === 'news' && item.label === NEWS_HEADLINE_LABEL)) {
    return 'news';
  }
  if (evidence.some((item) => item.kind === 'new_pool')) return 'new-pool';
  if (evidence.some((item) => item.kind === 'large_trades')) return 'large-trades';
  return 'unknown';
}
