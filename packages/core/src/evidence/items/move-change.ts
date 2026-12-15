import type { Evidence, Move } from '../../data-model.ts';
import { exceedsThreshold } from '../../detect/select.ts';
import { CHANGE_SINCE_OPEN_LABEL } from './candle-items.ts';
import { PRICE_CHANGE_LABEL } from './pool-items.ts';

/**
 * The change the note cites: the one computed from the candles of a pool younger than the window when
 * the evidence holds it, else the one CoinGecko reports for the window.
 */
export const noteChangeItem = (evidence: readonly Evidence[]): Evidence | undefined =>
  [CHANGE_SINCE_OPEN_LABEL, PRICE_CHANGE_LABEL]
    .map((label) => evidence.find((item) => item.kind === 'price_change' && item.label === label))
    .find((item) => item !== undefined);

/**
 * The move with the change its note cites. The detector may read the change of the coin (a markets
 * row) while the evidence holds the change of the top pool in the same window; a list that shows the
 * first beside a note that states the second shows two numbers for one move.
 */
export function withNoteChange(move: Move, evidence: readonly Evidence[]): Move {
  const cited = noteChangeItem(evidence);
  if (typeof cited?.value !== 'number') return move;
  return {
    ...move,
    changePct: cited.value,
    ...(cited.label === CHANGE_SINCE_OPEN_LABEL && { sinceOpen: true as const }),
  };
}

/**
 * The move to write a note for, or why there is none. The note cites the change of the top pool, so
 * a move is noted only when that change exists, reaches the threshold and goes the way the detected
 * move went. A coin can move on its markets row while its most liquid pool is idle: the note would
 * then say "0%" under a move that was reported as large.
 */
export function noteMove(
  move: Move,
  evidence: readonly Evidence[],
  thresholdPct: number,
): { move: Move } | { skip: string } {
  const noted = withNoteChange(move, evidence);
  if (noted === move && !noteChangeItem(evidence)) {
    return { skip: `the top pool reports no price change over ${move.window}` };
  }
  if (!exceedsThreshold(noted.changePct, thresholdPct)) {
    return {
      skip: `the top pool moved ${noted.changePct}% over ${move.window}, under the threshold of ${thresholdPct}%`,
    };
  }
  if (Math.sign(noted.changePct) !== Math.sign(move.changePct)) {
    return {
      skip: `the top pool moved ${noted.changePct}% over ${move.window}, against the detected ${move.changePct}%`,
    };
  }
  return { move: noted };
}
