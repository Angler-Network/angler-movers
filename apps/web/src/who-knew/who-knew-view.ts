import type { Config, WhoKnewNote } from '@angler-movers/core';
import { rankNotes, rankRules, strongest } from '../core.ts';

export const ORDERS = [
  { key: 'newest', label: 'Newest first' },
  { key: 'strongest', label: 'Strongest first' },
] as const;
export const SHOWS = [
  { key: 'all', label: 'All' },
  { key: 'unusual', label: 'Unusual flow' },
  { key: 'move', label: 'With a price move' },
] as const;

/** Filters by the verdict: the result line links each count to them. They have no chip. */
export const VERDICT_SHOWS = [
  { key: 'buying', label: 'Unusual buying before', verdict: ['unusual-buying'] },
  { key: 'selling', label: 'Unusual selling before', verdict: ['unusual-selling'] },
  { key: 'nothing', label: 'Nothing unusual', verdict: ['nothing-unusual'] },
  { key: 'unrated', label: 'Too little data to rate', verdict: ['not-enough-data', undefined] },
] as const;

export type Order = (typeof ORDERS)[number]['key'];
export type Show = (typeof SHOWS)[number]['key'] | (typeof VERDICT_SHOWS)[number]['key'];
export interface WhoKnewView {
  order: Order;
  show: Show;
}

const oneOf = <T extends string>(options: readonly { key: T }[], param: unknown, fallback: T): T =>
  options.find(({ key }) => key === (Array.isArray(param) ? param[0] : param))?.key ?? fallback;

/** The order and the filter of a list URL; anything else is the default. */
export function viewOf(params: { order?: unknown; show?: unknown }): WhoKnewView {
  return {
    order: oneOf(ORDERS, params.order, 'newest'),
    show: oneOf<Show>([...SHOWS, ...VERDICT_SHOWS], params.show, 'all'),
  };
}

/** The list URL of a view; the default view has no query. */
export function viewHref(view: WhoKnewView, page = 1): string {
  const query = new URLSearchParams();
  if (view.order !== 'newest') query.set('order', view.order);
  if (view.show !== 'all') query.set('show', view.show);
  if (page > 1) query.set('page', String(page));
  return query.size > 0 ? `/who-knew?${query}` : '/who-knew';
}

/**
 * The notes in the order and with the filter of the view. `notes` is in list order (newest first, notes with no trade last), which "newest" keeps. "Strongest" is the
 * score of the stored figures (docs/features.md, "Backfill and ranking"); a note that scores nothing comes
 * after the ones that do, newest first.
 */
export function arranged<T extends WhoKnewNote>(
  notes: readonly T[],
  config: Config,
  { order, show }: WhoKnewView,
): T[] {
  const ranked = rankNotes(notes, rankRules(config));
  const verdict = VERDICT_SHOWS.find(({ key }) => key === show)?.verdict;
  const kept = ranked.filter(({ unusual, priceMove, label }) =>
    verdict
      ? (verdict as readonly (string | undefined)[]).includes(label)
      : show === 'unusual'
        ? unusual
        : show === 'move'
          ? priceMove
          : true,
  );
  if (order === 'strongest') return kept.map(({ note }) => note);
  const keptNotes = new Set(kept.map(({ note }) => note));
  return notes.filter((note) => keptNotes.has(note));
}

/** The note the first screen leads with: the strongest of the last `leadHours`, else undefined. */
export function strongestRecent(notes: readonly WhoKnewNote[], config: Config, nowMs: number) {
  return strongest(rankNotes(notes, rankRules(config)), config.whoKnew.leadHours, nowMs)?.note;
}
