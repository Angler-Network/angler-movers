import { errorName } from '../error-name.ts';
import { topPool } from '../evidence/coingecko-items.ts';
import { WINDOWS } from '../evidence/window.ts';
import type { Move } from '../model.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { mapLimit } from './concurrency.ts';

/**
 * The moves with the change a note will state: the change of the top pool in the window. A markets
 * row gives the change of the coin and a trending pool may not be the top pool, so the detector's
 * figure can differ from the note's. A move whose pools cannot be read keeps its own figure.
 */
export async function withPoolChange(
  source: CoingeckoSource,
  moves: readonly Move[],
  concurrency: number,
  warn: (message: string) => void,
): Promise<Move[]> {
  return mapLimit(moves, concurrency, async (move) => {
    try {
      const { data } = await source.tokenPools(move.token.mint);
      const pool = topPool(data.data, move.token.mint);
      const changePct = pool?.attributes.price_change_percentage[WINDOWS[move.window].poolKey];
      return changePct === undefined ? move : { ...move, changePct };
    } catch (error) {
      warn(`detector: kept the change of the list for ${move.token.symbol}: ${errorName(error)}`);
      return move;
    }
  });
}
