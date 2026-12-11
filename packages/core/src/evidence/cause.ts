import type { Evidence, Move } from '../model.ts';
import { MARKET_CHANGE_LABEL } from './fetch-coingecko.ts';
import { noteChangeItem } from './move-change.ts';

/** What the data shows next to a move, by fixed rules: the first that holds wins, "Unknown" is a valid answer. */
export type Cause = 'with-the-market' | 'news' | 'new-pool' | 'large-trades' | 'unknown';

export const CAUSE_TEXT: Record<Cause, string> = {
  'with-the-market': 'With the market',
  news: 'News',
  'new-pool': 'New pool',
  'large-trades': 'Large trades',
  unknown: 'Unknown',
};

/**
 * The cause label of a move, from its evidence and no model. "With the market": SOL went the same
 * way over the same window by at least `marketShare` of the token's change. "News": a news item
 * about the token passes the subject rule. "New pool" and "Large trades": the evidence holds them.
 */
export function causeOf(
  move: Pick<Move, 'changePct'>,
  evidence: readonly Evidence[],
  { marketShare }: { marketShare: number },
): Cause {
  const sol = evidence.find(
    (item) => item.kind === 'price_change' && item.label === MARKET_CHANGE_LABEL,
  );
  const own = noteChangeItem(evidence)?.value ?? move.changePct;
  if (
    typeof sol?.value === 'number' &&
    typeof own === 'number' &&
    Math.sign(sol.value) === Math.sign(own) &&
    Math.abs(sol.value) >= marketShare * Math.abs(own)
  ) {
    return 'with-the-market';
  }
  if (evidence.some((item) => item.kind === 'news')) return 'news';
  if (evidence.some((item) => item.kind === 'new_pool')) return 'new-pool';
  if (evidence.some((item) => item.kind === 'large_trades')) return 'large-trades';
  return 'unknown';
}
