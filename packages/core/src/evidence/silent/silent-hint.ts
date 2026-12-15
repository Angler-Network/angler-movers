import type { Evidence } from '../../data-model.ts';
import { NEWS_HEADLINE_LABEL } from '../news/news-items.ts';
import { LABELS } from './labels.ts';

const CAUSE_NAMES: Record<string, string> = {
  new_pool: 'a new pool',
  large_trades: 'large trades',
  holder_concentration: 'holder concentration',
};

/** The silent section exists when the evidence holds the Angler check and no news item. */
export function hasSilentSection(evidence: readonly Evidence[]): boolean {
  return (
    evidence.some((item) => item.kind === 'news_check' && item.label === LABELS.newsCount) &&
    !evidence.some((item) => item.kind === 'news' && item.label === NEWS_HEADLINE_LABEL)
  );
}

/**
 * What the model must know about the section it does not write: that it exists, and which onchain
 * candidates it lists. The model then cannot call the cause unexplained while the section names one.
 */
export function silentHint(
  evidence: readonly Evidence[],
): { onchainCandidates: string[] } | undefined {
  if (!hasSilentSection(evidence)) return undefined;
  const kinds = new Set(evidence.map((item) => item.kind));
  return {
    onchainCandidates: Object.entries(CAUSE_NAMES).flatMap(([kind, name]) =>
      kinds.has(kind as Evidence['kind']) ? [name] : [],
    ),
  };
}

/** The Angler feed was asked for and could not be read: the news of the move is not checked. */
export function feedUnread(evidence: readonly Evidence[]): boolean {
  return evidence.some((item) => item.kind === 'news_check' && item.label === LABELS.feedRead);
}
