import type { Move } from '../../data-model.ts';
import { type ApiNewsPage, toNewsItems } from '../../sources/angler/schema.ts';
import { MS_PER_HOUR } from '../../util/time.ts';

/** A move and the news page read for it over the widest window, or undefined when the read failed. */
export interface Candidate {
  move: Move;
  page: ApiNewsPage | undefined;
}

export interface Pick {
  move: Move;
  /** The page to record: only the articles of the window the move qualified in. Undefined: no news. */
  news: ApiNewsPage | undefined;
}

export interface Lookback {
  /** Length of the first window; step N reaches back N times this many hours. */
  hours: number;
  steps: number;
  /** End of every window. */
  to: Date;
}

/** The page with only the articles published since `from`. */
function since(page: ApiNewsPage, from: Date): ApiNewsPage {
  return { items: page.items.filter((item) => Date.parse(item.published_at) >= from.getTime()) };
}

/** The smallest step whose window holds an article a note can cite, or undefined if none does. */
function newsStep(page: ApiNewsPage, { hours, steps, to }: Lookback): number | undefined {
  for (let step = 1; step <= steps; step++) {
    const from = new Date(to.getTime() - hours * step * MS_PER_HOUR);
    if (toNewsItems(since(page, from)).length > 0) return step;
  }
  return undefined;
}

/**
 * Orders the moves for recording. First the coins (a move with a CoinGecko coin id) that have news,
 * the narrowest window first; then the coins with no news; last the tokens with news but no coin id.
 * A token with neither is left out: nothing about it can be shown in demo mode. Inside a group the
 * order of `candidates` stays, and the detector sends them largest move first.
 */
export function pickOrder(candidates: readonly Candidate[], lookback: Lookback): Pick[] {
  const groups: { rank: number; step: number; pick: Pick }[] = [];
  for (const { move, page } of candidates) {
    const hasCoin = Boolean(move.token.coingeckoId);
    const step = page ? newsStep(page, lookback) : undefined;
    if (!hasCoin && step === undefined) continue;
    const from = new Date(lookback.to.getTime() - lookback.hours * (step ?? 0) * MS_PER_HOUR);
    const news = page && step !== undefined ? since(page, from) : undefined;
    const rank = hasCoin ? (step === undefined ? 1 : 0) : 2;
    groups.push({ rank, step: step ?? 0, pick: { move, news } });
  }
  return groups.sort((a, b) => a.rank - b.rank || a.step - b.step).map((g) => g.pick);
}
