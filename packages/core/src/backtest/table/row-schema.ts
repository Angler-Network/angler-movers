import { z } from 'zod';
import { moveSchema } from '../../data-model.ts';
import { base58Address } from '../../util/address.ts';

const finite = z.number().finite();
/** A figure the candles may not reach: a pool younger than the span, or a gap. Never filled in. */
const optional = finite.nullable();
const perWindow = z.object({ h1: optional, h6: optional, h24: optional });

/**
 * The outcome of the hour after the move, from the same price lookup and horizon as `packages/core/src/grade`.
 * The class of each call (size, risk, continuation) is derived from these figures with the edges in config. An ungraded row is kept so a consumer sees what the product
 * would have left out (a pool with no candle after the move is often a drained one).
 */
export const backtestLabelSchema = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('graded'),
    startUsd: finite.positive(),
    endUsd: finite.positive(),
    returnPct: finite,
    /**
     * Extremes of the candles of the hour after the move, against `startUsd`: the deepest drop (zero or
     * less) and the highest rise (zero or more). Null when no candle opened in that hour (no trade).
     * The risk call reads the drop; the size call may read either.
     */
    maxDropPct: finite.max(0).nullable(),
    maxRisePct: finite.min(0).nullable(),
  }),
  z.object({
    status: z.literal('ungraded'),
    reason: z.enum(['start_missing', 'start_too_old', 'end_missing', 'end_too_old']),
  }),
]);
export type BacktestLabel = z.infer<typeof backtestLabelSchema>;

/** Everything here is computed from candles that ended at or before `moveAt`. */
export const asOfMoveSchema = z.object({
  priceUsd: finite.positive(),
  /** Change of the pool price over each window, the way the detector reads it. Null where the candles do not reach. */
  changePct: perWindow,
  /** Change of the last 5, 15 and 30 minutes. */
  recentChangePct: z.object({ m5: optional, m15: optional, m30: optional }),
  /** Traded volume (USD) over the last 1, 6 and 24 hours. */
  volumeUsd: perWindow,
  /** Volume of the 24 hours before the last 24 hours. */
  volumeUsdPrior24h: optional,
  /** Candles with at least one trade, of the 12 of the last hour and of the 288 of the last 24 hours. */
  activeCandles: z.object({
    h1: z.number().int().min(0).max(12),
    h24: z.number().int().min(0).max(288),
  }),
  /** Standard deviation (percent) of the 5-minute returns over the last 1 and 6 hours. */
  volatilityPct: z.object({ h1: optional, h6: optional }),
  /** Where the price stands in the range of the move window: percent below its high (zero or less) and above its low. */
  fromWindowHighPct: finite.max(0),
  fromWindowLowPct: finite.min(0),
  minutesSinceWindowHigh: finite.min(0),
  minutesSinceWindowLow: finite.min(0),
  /** The pool is younger than the window: its change is the one since its first candle, as a note states it. */
  sinceOpen: z.boolean(),
  /** Age of the pool at the move, from its `pool_created_at`. Null when CoinGecko has no creation time. */
  poolAgeHours: finite.min(0).nullable(),
});

/**
 * Facts read when the table was recorded, not at the move. Holders, the share of the top 10 and the
 * authorities are what they are today: a move that is weeks old can have had other values then.
 * A model that trains on them for old moves learns from the future.
 */
export const todaySchema = z.object({
  reserveUsd: optional,
  fdvUsd: optional,
  marketCapUsd: optional,
  holderCount: z.number().int().min(0).nullable(),
  top10SharePct: optional,
  /** True while the mint (or freeze) authority is still set: the supply can grow (or an account can be frozen). */
  mintAuthoritySet: z.boolean().nullable(),
  freezeAuthoritySet: z.boolean().nullable(),
});

/**
 * Flow of the trades the route still returns, up to the move. Present only for a move inside the reach
 * of the trades route (at most 300 trades, from the last 24 hours); null for all others.
 */
export const tradesSchema = z.object({
  /** Time of the oldest trade used; the span runs from here to `moveAt`. */
  from: z.iso.datetime(),
  count: z.number().int().min(1),
  buys: z.number().int().min(0),
  sells: z.number().int().min(0),
  buyUsd: finite.min(0),
  sellUsd: finite.min(0),
  /** Distinct sender addresses; null when the route gave none. */
  wallets: z.number().int().min(0).nullable(),
});

export const backtestRowSchema = z.object({
  /** `<pool>:<moveAt in seconds>`, unique in the table. */
  id: z.string(),
  pool: base58Address,
  mint: base58Address,
  symbol: z.string(),
  window: moveSchema.shape.window,
  /** The way the move went over its window. The continuation call is graded against it. */
  moveDirection: z.enum(['up', 'down']),
  /** The time of the scan that found the move. Every `asOf` figure ends here; the label starts here. */
  moveAt: z.iso.datetime(),
  asOf: asOfMoveSchema,
  today: todaySchema,
  trades: tradesSchema.nullable(),
  label: backtestLabelSchema,
});
export type BacktestRow = z.infer<typeof backtestRowSchema>;

/** `backtest/manifest.json`: how the table was made, so a consumer can state its coverage. */
export const backtestManifestSchema = z.object({
  schemaVersion: z.literal(1),
  recordedAt: z.iso.datetime(),
  /** First and last `moveAt` of the table. */
  firstMoveAt: z.iso.datetime(),
  lastMoveAt: z.iso.datetime(),
  rows: z.number().int().min(0),
  /** Moves the replay found, before the caps for each pool and each day took their even samples. */
  movesFound: z.number().int().min(0),
  graded: z.number().int().min(0),
  pools: z.number().int().min(0),
  tokens: z.number().int().min(0),
  daysCovered: z.number().int().min(0),
  rowsByWindow: z.record(z.string(), z.number().int().min(0)),
  rowsWithTrades: z.number().int().min(0),
  coingeckoCalls: z.number().int().min(0),
  /** The settings the moves were found and labelled with. */
  settings: z.object({
    thresholdPct: finite,
    windowsSec: z.record(z.string(), finite),
    horizonSec: finite,
    candleSec: finite,
    maxCandleAgeSec: finite,
    flatPct: finite,
    largePct: finite,
    minVolume24hUsd: finite,
    maxMovesPerPool: finite,
    maxMovesPerDay: finite,
    scanSec: finite,
  }),
  /** Size edges and crash size of the three calls, as chosen on the train rows of this table. */
  edges: z.object({
    sizeFlatPct: finite,
    sizeLargePct: finite,
    crashPct: finite,
    trainRows: z.number().int().min(0),
    trainUntil: z.iso.datetime(),
  }),
});
export type BacktestManifest = z.infer<typeof backtestManifestSchema>;
