import { z } from 'zod';

/** Env variables of the "Who knew?" trade buffer and flow analysis. */
export const prenewsEnvShape = {
  PRENEWS_WINDOW_SEC: z.coerce.number().int().min(60).max(86_400).default(900),
  PRENEWS_TOP_BUYERS: z.coerce.number().int().min(1).max(20).default(5),
  PRENEWS_LARGE_TRADE_USD: z.coerce.number().positive().default(1000),
  PRENEWS_POLL_INTERVAL_SEC: z.coerce.number().int().min(1).default(300),
  PRENEWS_BUFFER_SPAN_SEC: z.coerce.number().int().min(120).max(86_400).default(7_200),
  // Trades newer than this may not be in the route yet, so a poll covers up to `now - lag`.
  PRENEWS_INDEX_LAG_SEC: z.coerce.number().int().min(0).max(600).default(30),
  PRENEWS_POOLS_PER_TOKEN: z.coerce.number().int().min(1).max(5).default(2),
  PRENEWS_MAX_POOLS: z.coerce.number().int().min(1).max(100).default(10),
  PRENEWS_POLL_CONCURRENCY: z.coerce.number().int().min(1).max(10).default(3),
};

const prenewsEnvSchema = z.object(prenewsEnvShape);
type PrenewsEnv = z.infer<typeof prenewsEnvSchema>;

/** The buffer must hold the window and the baseline before it. */
export const spanHoldsBaseline = (env: PrenewsEnv) =>
  env.PRENEWS_BUFFER_SPAN_SEC >= 2 * env.PRENEWS_WINDOW_SEC;

export function buildPrenewsConfig(env: PrenewsEnv) {
  return {
    windowSec: env.PRENEWS_WINDOW_SEC,
    topBuyers: env.PRENEWS_TOP_BUYERS,
    largeTradeUsd: env.PRENEWS_LARGE_TRADE_USD,
    pollIntervalSec: env.PRENEWS_POLL_INTERVAL_SEC,
    bufferSpanSec: env.PRENEWS_BUFFER_SPAN_SEC,
    indexLagSec: env.PRENEWS_INDEX_LAG_SEC,
    poolsPerToken: env.PRENEWS_POOLS_PER_TOKEN,
    maxPools: env.PRENEWS_MAX_POOLS,
    pollConcurrency: env.PRENEWS_POLL_CONCURRENCY,
    bufferFile: 'prenews-trades.json',
  } as const;
}
