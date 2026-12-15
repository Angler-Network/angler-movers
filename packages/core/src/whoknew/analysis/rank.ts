import type { Config } from '../../config/config.ts';
import type { Evidence } from '../../data-model.ts';
import { MS_PER_HOUR } from '../../util/time.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { leadPool, numberOf, type VerdictLabel, type VerdictRules, verdictOf } from './verdict.ts';

export interface RankRules extends VerdictRules {
  /** A price change after the news of at least this many percent, up or down, is a price move. */
  priceMovePct: number;
  /** Points of the score for each percent of price change after the news. */
  priceWeight: number;
}

/** How far the flow before a news item was from normal and what the price did after: figures read from the stored note. */
/** The rules of the score, from the config. */
export const rankRules = ({ whoKnew }: Pick<Config, 'whoKnew'>): RankRules => ({
  ratio: whoKnew.unusualRatio,
  minUsd: whoKnew.unusualMinUsd,
  priceMovePct: whoKnew.priceMovePct,
  priceWeight: whoKnew.priceWeight,
});

export interface EventScore {
  /** The flow: the net flow of the window as a multiple of what was traded in the period before it (at least the minimum, so a dead period does not inflate it). Zero when the data does not hold both periods, or the window's volume is under the minimum. */
  flow: number;
  /** The price change after the news in percent, when the note holds one. */
  changePct?: number;
  score: number;
  /** The verdict calls the flow unusual buying or selling. */
  unusual: boolean;
  /** The price moved at least `priceMovePct`. */
  priceMove: boolean;
  label: VerdictLabel | undefined;
}

export interface Ranked<T> extends EventScore {
  note: T;
}

type Scored = Pick<WhoKnewNote, 'summary' | 'evidence' | 'token'>;

/**
 * The score of one note, by fixed rules over stored figures: how large the net flow before the
 * news was against what the period before it traded. Selling counts as much as buying: the
 * flow is read as its size, not its direction. Nothing here says why anyone traded.
 */
export function eventScore(note: Scored, rules: RankRules): EventScore {
  const byId = new Map<string, Evidence>(note.evidence.map((item) => [item.id, item]));
  const pool = leadPool(note.summary ?? [], byId);
  const label = verdictOf(note, rules)?.label;
  const buy = numberOf(byId, pool?.buyUsd);
  const sell = numberOf(byId, pool?.sellUsd);
  const baseline = pool?.baseline;
  const baselineBuy = numberOf(byId, baseline?.buyUsd);
  const baselineSell = numberOf(byId, baseline?.sellUsd);
  const compared =
    byId.get(pool?.covered ?? '')?.value === 'yes' &&
    byId.get(baseline?.covered ?? '')?.value === 'yes' &&
    baselineBuy !== undefined &&
    baselineSell !== undefined;
  const volume = buy === undefined || sell === undefined ? 0 : buy + sell;
  const net = numberOf(byId, pool?.net);
  const flow =
    compared && net !== undefined && volume >= rules.minUsd
      ? Math.abs(net) / Math.max(baselineBuy + baselineSell, rules.minUsd)
      : 0;
  const changePct = numberOf(byId, pool?.after?.change);
  const priceMove = changePct !== undefined && Math.abs(changePct) >= rules.priceMovePct;
  return {
    flow,
    ...(changePct !== undefined && { changePct }),
    score: flow + rules.priceWeight * Math.abs(changePct ?? 0),
    unusual: label === 'unusual-buying' || label === 'unusual-selling',
    priceMove,
    label,
  };
}

const publishedAt = (note: Pick<WhoKnewNote, 'news'>) => Date.parse(note.news.publishedAt);

/** The notes with their scores, the highest first; a tie goes to the newer news. */
export function rankNotes<T extends Scored & Pick<WhoKnewNote, 'news'>>(
  notes: readonly T[],
  rules: RankRules,
): Ranked<T>[] {
  return notes
    .map((note) => ({ note, ...eventScore(note, rules) }))
    .sort((a, b) => b.score - a.score || publishedAt(b.note) - publishedAt(a.note));
}

/** The highest scoring note of the news published in the last `hours` before `nowMs` whose flow the verdict calls unusual, if there is one. A price move alone does not lead. */
export function strongest<T extends Scored & Pick<WhoKnewNote, 'news'>>(
  ranked: readonly Ranked<T>[],
  hours: number,
  nowMs: number,
): Ranked<T> | undefined {
  const since = nowMs - hours * MS_PER_HOUR;
  return ranked.find(
    ({ note, score, unusual }) => unusual && score > 0 && publishedAt(note) >= since,
  );
}
