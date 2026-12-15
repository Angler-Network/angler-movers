import { formatValue } from '../../note/index.ts';
import { hasFlow, type PoolSummary, type WhoKnewNote } from '../note-schema.ts';

export const NO_DATA_TEXT = 'No data for the window';
export const NO_TRADES_TEXT = 'No trades in the window';
const PART_TEXT = 'No trades in the part of the window the data covers';

/** Why a pool shows no flow: its data does not reach the window, covers part of it, or the covered window holds no trade. */
export type NoFlow = 'no-data' | 'part' | 'no-trades' | 'no-large-trades';

/** What an empty pool may say. "No trades" only of a window the data covers; never of one it does not. */
export function noFlowKind(
  pool: Pick<PoolSummary, 'empty' | 'dataFor' | 'series'>,
): NoFlow | undefined {
  if (!pool.empty) return undefined;
  if (pool.dataFor === 'none') return 'no-data';
  if (pool.dataFor === 'part') return 'part';
  return pool.series === 'large' ? 'no-large-trades' : 'no-trades';
}

/**
 * The text for a note with no flow in any pool, for a list; undefined when some pool holds a trade.
 * One pool read with large trades only limits the claim of the whole note to those trades.
 */
export function noFlowLine(note: Pick<WhoKnewNote, 'summary' | 'evidence'>): string | undefined {
  if (hasFlow(note) || !note.summary) return undefined;
  const kinds = note.summary.map(noFlowKind);
  if (kinds.every((kind) => kind === 'no-data')) return NO_DATA_TEXT;
  if (!kinds.every((kind) => kind === 'no-trades' || kind === 'no-large-trades')) return PART_TEXT;
  if (!kinds.includes('no-large-trades')) return NO_TRADES_TEXT;
  const min = note.summary.find((pool) => pool.minTrade)?.minTrade;
  const evidence = note.evidence.find((item) => item.id === min);
  return evidence
    ? `No trades above ${formatValue(evidence)} in the window`
    : 'No large trades in the window';
}
