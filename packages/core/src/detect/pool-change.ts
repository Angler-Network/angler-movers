import { errorName } from '../error-name.ts';
import { poolItems, poolsByLiquidity, topPool } from '../evidence/coingecko-items.ts';
import { noteMove, withNoteChange } from '../evidence/move-change.ts';
import { FixtureMissingError } from '../fixtures.ts';
import type { Evidence, Move } from '../model.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { mapLimit } from './concurrency.ts';

/** No pool of the token holds the reserve a price change needs to mean anything. */
export class NoLiquidPoolError extends Error {
  override name = 'NoLiquidPoolError';

  constructor(symbol: string, minReserveUsd: number, noPool: NoPool = 'none') {
    super(
      noPool === 'quote-only'
        ? `${symbol} ${QUOTE_ONLY}. A pool reports the price of its base token, so there is no price change of ${symbol} to explain.`
        : `No pool of ${symbol} holds at least ${minReserveUsd} USD in reserve (MOVE_MIN_RESERVE_USD). Its price change is a pool with no liquidity, not a market move.`,
    );
  }
}

/** Why a token has no pool to read: its pools are too small, or it is only ever the quote token. */
type NoPool = 'none' | 'quote-only';

const QUOTE_ONLY = 'is the quote token of its pools; no pool has it as the base token';

/**
 * The items a note would cite for the top pool of the move, read the way the collector reads them,
 * so the figure here is the figure there. Undefined when the pools cannot be read; `none` when the
 * token has no pool at or above the reserve floor, `quote-only` when it is only the quote token of its pools.
 */
async function poolEvidence(
  source: CoingeckoSource,
  move: Move,
  at: string,
  minReserveUsd: number,
  warn: (message: string) => void,
): Promise<Evidence[] | NoPool | undefined> {
  try {
    const response = await source.tokenPools(move.token.mint);
    const pools = response.data.data;
    const pool = topPool(pools, move.token.mint, move.window, minReserveUsd);
    if (!pool) {
      const quoteOnly = pools.length > 0 && poolsByLiquidity(pools, move.token.mint).length === 0;
      return quoteOnly ? 'quote-only' : 'none';
    }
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

/**
 * The move with the change its note will state, for a token the user asked for by name. A move whose
 * pools cannot be read keeps its figure. Throws `NoLiquidPoolError` when no pool holds the reserve floor.
 */
export async function withPoolChange(
  source: CoingeckoSource,
  move: Move,
  minReserveUsd: number,
  warn: (message: string) => void = () => {},
): Promise<Move> {
  const evidence = await poolEvidence(source, move, move.detectedAt, minReserveUsd, warn);
  if (typeof evidence === 'string') {
    throw new NoLiquidPoolError(move.token.symbol, minReserveUsd, evidence);
  }
  return evidence ? withNoteChange(move, evidence) : move;
}

export interface NotedMoves {
  /** The moves a note can be written for, each with the change of the top pool. */
  moves: Move[];
  /** The moves whose top pool shows no change (or no liquid pool), one under the threshold or one against the trigger. */
  skipped: { move: Move; reason: string }[];
}

/**
 * Applies the rule a note applies (`noteMove`) at detection, so a list never shows a move that its
 * note would refuse. A move whose pools cannot be read stays: the failure says nothing about the move.
 */
export async function noteMoves(
  source: CoingeckoSource,
  moves: readonly Move[],
  options: {
    thresholdPct: number;
    minReserveUsd: number;
    concurrency: number;
    warn: (message: string) => void;
  },
): Promise<NotedMoves> {
  const checked = await mapLimit(moves, options.concurrency, async (move) => {
    const evidence = await poolEvidence(
      source,
      move,
      move.detectedAt,
      options.minReserveUsd,
      options.warn,
    );
    if (typeof evidence === 'string') {
      const reason =
        evidence === 'quote-only'
          ? `the token ${QUOTE_ONLY}`
          : `no pool of the token holds at least ${options.minReserveUsd} USD in reserve`;
      return { move, result: { skip: reason } };
    }
    return { move, result: evidence ? noteMove(move, evidence, options.thresholdPct) : { move } };
  });
  const out: NotedMoves = { moves: [], skipped: [] };
  for (const { move, result } of checked) {
    if ('skip' in result) out.skipped.push({ move, reason: result.skip });
    else out.moves.push(result.move);
  }
  return out;
}
