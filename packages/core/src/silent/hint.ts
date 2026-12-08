import type { Evidence } from '../model.ts';

const CAUSE_NAMES: Record<string, string> = {
  new_pool: 'a new pool',
  large_trades: 'large trades',
  holder_concentration: 'holder concentration',
};

/** The silent section exists when the evidence holds the Angler check and no news item. */
export function hasSilentSection(evidence: readonly Evidence[]): boolean {
  return (
    evidence.some((item) => item.kind === 'news_check') &&
    !evidence.some((item) => item.kind === 'news')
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
