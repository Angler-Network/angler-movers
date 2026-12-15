import { resolve } from 'node:path';
import { z } from 'zod';
import { csvList } from '../config/env-schema.ts';

/** Largest total of CoinGecko calls one backtest recording may make, across every run of it. */
const CALL_CEILING = 49_999;

/** Env variables of the backtest recorder and of the split that every consumer of the table shares. */
export const backtestEnvShape = {
  // Total CoinGecko calls over every run of the recorder; the count is kept on disk and a run stops before it.
  BACKTEST_MAX_CALLS: z.coerce.number().int().min(1).max(CALL_CEILING).default(45_000),
  // Under the 500 per minute of the Pro key, which other jobs of the account share.
  BACKTEST_REQUESTS_PER_MIN: z.coerce.number().int().min(1).max(450).default(240),
  // How far back moves are searched. The 5-minute candles cost one call for every 3.5 days of a pool.
  // Readers in flight; the rate limit above is shared by all of them.
  BACKTEST_CONCURRENCY: z.coerce.number().int().min(1).max(8).default(4),
  BACKTEST_HISTORY_DAYS: z.coerce.number().int().min(2).max(120).default(30),
  // Pools to read, over the age bands below.
  BACKTEST_POOLS: z.coerce.number().int().min(1).max(5_000).default(1_200),
  BACKTEST_LIST_PAGES: z.coerce.number().int().min(1).max(30).default(10),
  // Pool age today, in hours, where a band of the universe starts. A band ends where the next starts.
  BACKTEST_AGE_BANDS_HOURS: csvList('0,48,168,720,2160').pipe(
    z.array(z.string().transform(Number).pipe(z.number().int().min(0))).min(1),
  ),
  // A pool with less reserve today is not read. Kept low on purpose: a pool that was drained after its
  // move holds almost nothing today, and the model has to see those moves to learn to filter them.
  BACKTEST_UNIVERSE_MIN_RESERVE_USD: z.coerce.number().min(0).default(1_000),
  // Trades before a move that the flow features need at least: fewer is a sample too small to state.
  BACKTEST_MIN_TRADES: z.coerce.number().int().min(1).max(300).default(10),
  // A move is kept only when its pool traded at least this much (USD) in the 24 hours before it.
  BACKTEST_MIN_VOLUME_24H_USD: z.coerce.number().min(0).default(5_000),
  // A pool with more moves than this keeps this many, evenly spaced in time. A few volatile pools would
  // otherwise make most of the table and of its test split, and the table is committed.
  BACKTEST_MAX_MOVES_PER_POOL: z.coerce.number().int().min(1).max(500).default(8),
  // A day (UTC) with more rows than this keeps this many, evenly spaced. The pool lists are read today and are
  // mostly young pools, so the last days hold most moves; without a cap the held-out split would be two days.
  BACKTEST_MAX_MOVES_PER_DAY: z.coerce.number().int().min(1).max(5_000).default(150),
  // Share of the rows, oldest first, that form the train split. The rest, by time, is the held-out test.
  BACKTEST_TRAIN_SHARE: z.coerce.number().gt(0).lt(1).default(0.6),
  // Size call: the next hour is flat below the first edge, large from the second (percent of price).
  // Crash (risk call): the lowest price of the next hour is this far under the price of the move.
  // The three values are the ones `npm run backtest -- edges` suggested from the train split of the table
  // recorded on 9 December 2026 (quantiles below, 1,722 graded train rows). They are fixed here and do not
  // change when the table or the test split changes (docs/backtest.md).
  BACKTEST_SIZE_FLAT_PCT: z.coerce.number().positive().default(2.87),
  BACKTEST_SIZE_LARGE_PCT: z.coerce.number().positive().default(10),
  BACKTEST_CRASH_PCT: z.coerce.number().positive().default(28.79),
  // Where `backtest edges` cuts the train rows to suggest those three values: the quantile of the size
  // of the next hour that ends "flat", the one that starts "large", and the share of rows that crash.
  BACKTEST_FLAT_QUANTILE: z.coerce.number().gt(0).lt(1).default(0.33),
  BACKTEST_LARGE_QUANTILE: z.coerce.number().gt(0).lt(1).default(0.67),
  BACKTEST_CRASH_QUANTILE: z.coerce.number().gt(0).lt(0.5).default(0.1),
};

type BacktestEnv = z.infer<z.ZodObject<typeof backtestEnvShape>>;

export function buildBacktestConfig(env: BacktestEnv, repoRoot: string) {
  return {
    maxCalls: env.BACKTEST_MAX_CALLS,
    requestsPerMin: env.BACKTEST_REQUESTS_PER_MIN,
    concurrency: env.BACKTEST_CONCURRENCY,
    historyDays: env.BACKTEST_HISTORY_DAYS,
    pools: env.BACKTEST_POOLS,
    listPages: env.BACKTEST_LIST_PAGES,
    ageBandsHours: env.BACKTEST_AGE_BANDS_HOURS,
    universeMinReserveUsd: env.BACKTEST_UNIVERSE_MIN_RESERVE_USD,
    minVolume24hUsd: env.BACKTEST_MIN_VOLUME_24H_USD,
    minTrades: env.BACKTEST_MIN_TRADES,
    maxMovesPerPool: env.BACKTEST_MAX_MOVES_PER_POOL,
    maxMovesPerDay: env.BACKTEST_MAX_MOVES_PER_DAY,
    trainShare: env.BACKTEST_TRAIN_SHARE,
    sizeFlatPct: env.BACKTEST_SIZE_FLAT_PCT,
    sizeLargePct: env.BACKTEST_SIZE_LARGE_PCT,
    crashPct: env.BACKTEST_CRASH_PCT,
    edgeQuantiles: {
      flat: env.BACKTEST_FLAT_QUANTILE,
      large: env.BACKTEST_LARGE_QUANTILE,
      crash: env.BACKTEST_CRASH_QUANTILE,
    },
    /** The scan grid of the replay is one candle: a scan never sees a candle that is still open. */
    scanSec: 300,
    /** The table and the manifest are committed here; the raw recordings live under `<dataDir>/backtest` and are not. */
    tableDir: resolve(repoRoot, 'backtest'),
    tableFile: 'moves.jsonl',
    manifestFile: 'manifest.json',
    rawDir: 'backtest',
    /** Candles per OHLCV call, the most the route returns. */
    candlesPerCall: 1_000,
  } as const;
}
export type BacktestConfig = ReturnType<typeof buildBacktestConfig>;
