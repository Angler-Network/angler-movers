import type { Evidence, Move } from '../data-model.ts';
import type { EvidenceDraft } from '../evidence/collect/draft.ts';
import { ohlcvItems } from '../evidence/items/candle-items.ts';
import { noteMove, withNoteChange } from '../evidence/items/move-change.ts';
import {
  type PoolFloors,
  poolItems,
  poolsByLiquidity,
  poolWithCandles,
  topPool,
  youngPoolCreatedAt,
} from '../evidence/items/pool-items.ts';
import { youngPoolCandles } from '../evidence/items/window.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { mapLimit } from '../util/concurrency.ts';
import { errorName } from '../util/error-name.ts';
import { FixtureMissingError } from '../util/files/fixtures.ts';
import { SEC_PER_HOUR } from '../util/time.ts';
import { usualRange } from './usual-range.ts';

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

/** The candles of a young pool; when they cannot be read, none, and the move keeps CoinGecko's figure. */
async function youngCandles(
  source: CoingeckoSource,
  address: string,
  move: Move,
  created: string,
  at: string,
  warn: (message: string) => void,
): Promise<EvidenceDraft[]> {
  try {
    const response = await source.ohlcv(address, youngPoolCandles(created, at));
    return ohlcvItems(response, move.window, at, created);
  } catch (error) {
    if (!(error instanceof FixtureMissingError)) {
      warn(`detector: could not read the candles of ${move.token.symbol}: ${errorName(error)}`);
    }
    return [];
  }
}

/**
 * The items a note would cite for the top pool of the move, read the way the collector reads them,
 * so the figure here is the figure there. Undefined when the pools cannot be read; `none` when the
 * token has no pool at or above the reserve floor, `quote-only` when it is only the quote token of its pools.
 */
async function poolEvidence(
  source: CoingeckoSource,
  move: Move,
  at: string,
  floors: PoolFloors,
  warn: (message: string) => void,
): Promise<{ evidence: Evidence[]; pool: string } | NoPool | undefined> {
  try {
    const response = await source.tokenPools(move.token.mint);
    const pools = response.data.data;
    const pool = topPool(pools, move.token.mint, move.window, floors);
    if (!pool) {
      const quoteOnly = pools.length > 0 && poolsByLiquidity(pools, move.token.mint).length === 0;
      return quoteOnly ? 'quote-only' : 'none';
    }
    const address = pool.attributes.address;
    const created = youngPoolCreatedAt(pool, move.window, at);
    // A pool younger than the window is noted by the change from its candles, so the list reads them.
    const candles = created ? await youngCandles(source, address, move, created, at, warn) : [];
    const drafts = poolWithCandles(
      poolItems(pool, response, source.poolPageUrl(address), move.window, at),
      candles,
    );
    return {
      evidence: drafts.map((item, index) => ({ ...item, id: `e${index + 1}` })),
      pool: address,
    };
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
  floors: PoolFloors,
  warn: (message: string) => void = () => {},
): Promise<Move> {
  const evidence = await poolEvidence(source, move, move.detectedAt, floors, warn);
  if (typeof evidence === 'string') {
    throw new NoLiquidPoolError(move.token.symbol, floors.poolMinReserveUsd, evidence);
  }
  return evidence ? withNoteChange(move, evidence.evidence) : move;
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
    /** A move must also be at least `multiple` times the usual change of the token over its window, read from `days` days of hour candles. */
    usual: { multiple: number; days: number; windowsSec: Record<Move['window'], number> };
    floors: PoolFloors;
    concurrency: number;
    warn: (message: string) => void;
  },
): Promise<NotedMoves> {
  const checked = await mapLimit(moves, options.concurrency, async (move) => {
    const evidence = await poolEvidence(
      source,
      move,
      move.detectedAt,
      options.floors,
      options.warn,
    );
    if (typeof evidence === 'string') {
      const reason =
        evidence === 'quote-only'
          ? `the token ${QUOTE_ONLY}`
          : `no pool of the token holds at least ${options.floors.poolMinReserveUsd} USD in reserve`;
      return { move, result: { skip: reason } };
    }
    if (!evidence) return { move, result: { move } };
    const noted = noteMove(move, evidence.evidence, options.thresholdPct);
    if ('skip' in noted) return { move, result: noted };
    const { multiple, days, windowsSec } = options.usual;
    const hours = windowsSec[move.window] / SEC_PER_HOUR;
    const usual = await usualRange(source, evidence.pool, hours, days, options.warn);
    return {
      move,
      result:
        usual !== undefined && Math.abs(noted.move.changePct) < multiple * usual
          ? {
              skip: `the top pool moved ${noted.move.changePct}% over ${move.window}, within its usual range: the median change over ${move.window} is ${usual.toFixed(2)}% and a move is at least ${multiple} times that`,
            }
          : noted,
    };
  });
  const out: NotedMoves = { moves: [], skipped: [] };
  for (const { move, result } of checked) {
    if ('skip' in result) out.skipped.push({ move, reason: result.skip });
    else out.moves.push(result.move);
  }
  return out;
}
