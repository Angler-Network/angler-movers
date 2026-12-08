import type { Evidence, Move } from '../model.ts';
import { PRICE_CHANGE_LABEL } from './coingecko-items.ts';

/**
 * The move with the change its note cites. The detector may read the change of the coin (a markets
 * row) while the evidence holds the change of the top pool in the same window; a list that shows the
 * first beside a note that states the second shows two numbers for one move.
 */
export function withNoteChange(move: Move, evidence: readonly Evidence[]): Move {
  const cited = evidence.find(
    (item) => item.kind === 'price_change' && item.label === PRICE_CHANGE_LABEL,
  );
  return typeof cited?.value === 'number' ? { ...move, changePct: cited.value } : move;
}
