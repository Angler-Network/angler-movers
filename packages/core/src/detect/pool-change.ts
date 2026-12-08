import { errorName } from '../error-name.ts';
import { poolItems, topPool } from '../evidence/coingecko-items.ts';
import { noteMove, withNoteChange } from '../evidence/move-change.ts';
import { FixtureMissingError } from '../fixtures.ts';
import type { Evidence, Move } from '../model.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { mapLimit } from './concurrency.ts';

/**
 * The items a note would cite for the top pool of the move, read the way the collector reads them,
 * so the figure here is the figure there. Undefined when the pools cannot be read.
 */
async function poolEvidence(
  source: CoingeckoSource,
  move: Move,
  at: string,
  warn: (message: string) => void,
): Promise<Evidence[] | undefined> {
  try {
    const response = await source.tokenPools(move.token.mint);
    const pool = topPool(response.data.data, move.token.mint);
    if (!pool) return [];
    const page = source.poolPageUrl(pool.attributes.address);
    return poolItems(pool, response, page, move.window, at).map((item, index) => ({
      ...item,
      id: `e${index + 1}`,
    }));
  } catch (error) {
    // Demo mode: a mover that was not recorded has no pools file, and the watcher says so once.
    if (error instanceof FixtureMissingError) return undefined;
    warn(`detector: could not read the pools of ${move.token.symbol}: ${errorName(error)}`);
    return undefined;
  }
}

/** The move with the change its note will state, for a token the user asked for by name. A move whose pools cannot be read keeps its figure. */
export async function withPoolChange(
  source: CoingeckoSource,
  move: Move,
  warn: (message: string) => void = () => {},
): Promise<Move> {
  const evidence = await poolEvidence(source, move, move.detectedAt, warn);
  return evidence ? withNoteChange(move, evidence) : move;
}

export interface NotedMoves {
  /** The moves a note can be written for, each with the change of the top pool. */
  moves: Move[];
  /** The moves whose top pool shows no change, one under the threshold or one against the trigger. */
  skipped: { move: Move; reason: string }[];
}

/**
 * Applies the rule a note applies (`noteMove`) at detection, so a list never shows a move that its
 * note would refuse. A move whose pools cannot be read stays: the failure says nothing about the move.
 */
export async function noteMoves(
  source: CoingeckoSource,
  moves: readonly Move[],
  options: { thresholdPct: number; concurrency: number; warn: (message: string) => void },
): Promise<NotedMoves> {
  const checked = await mapLimit(moves, options.concurrency, async (move) => {
    const evidence = await poolEvidence(source, move, move.detectedAt, options.warn);
    return { move, result: evidence ? noteMove(move, evidence, options.thresholdPct) : { move } };
  });
  const out: NotedMoves = { moves: [], skipped: [] };
  for (const { move, result } of checked) {
    if ('skip' in result) out.skipped.push({ move, reason: result.skip });
    else out.moves.push(result.move);
  }
  return out;
}
