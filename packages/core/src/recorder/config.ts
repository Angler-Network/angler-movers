import { z } from 'zod';

/** Env variables of the fixture recorder. */
export const recorderEnvShape = {
  GECKOTERMINAL_API_URL: z.url().default('https://api.geckoterminal.com/api/v2'),
  GECKOTERMINAL_API_VERSION: z
    .string()
    .regex(/^\d{8}$/)
    .default('20230302'),
  RECORDER_NEWS_LOOKBACK_HOURS: z.coerce.number().int().min(1).max(720).default(72),
  RECORDER_NEWS_LOOKBACK_STEPS: z.coerce.number().int().min(1).max(10).default(3),
  RECORDER_MAX_MOVES: z.coerce.number().int().min(1).max(100).default(12),
  RECORDER_WALLET_TRADES_TRIED: z.coerce.number().int().min(1).max(50).default(5),
  RECORDER_TOKEN_COUNT: z.coerce.number().int().min(1).max(10).default(3),
  RECORDER_REQUEST_DELAY_MS: z.coerce.number().int().min(0).default(4_000),
  RECORDER_RETRY_WAIT_MS: z.coerce.number().int().min(0).default(30_000),
  RECORDER_MAX_RETRIES: z.coerce.number().int().min(0).max(3).default(1),
  RECORDER_MAX_POOLS: z.coerce.number().int().min(1).max(20).default(3),
  RECORDER_MAX_TRADES: z.coerce.number().int().min(1).max(300).default(20),
  RECORDER_WHOKNEW_LOOKBACK_HOURS: z.coerce.number().int().min(1).max(24).default(6),
  RECORDER_WHOKNEW_LOOKBACK_STEPS: z.coerce.number().int().min(1).max(24).default(4),
  // The large-trades call of a recorded event asks for trades above this value (USD): a lower value
  // reaches further back on a busy pool.
  RECORDER_WHOKNEW_LARGE_TRADE_USD: z.coerce.number().positive().default(100),
  RECORDER_WHOKNEW_MIN_BUY_USD: z.coerce.number().min(0).default(100),
  RECORDER_WHOKNEW_MAX_NEWS: z.coerce.number().int().min(1).max(1000).default(300),
};

type RecorderEnv = z.infer<z.ZodObject<typeof recorderEnvShape>>;

export function buildRecorderConfig(env: RecorderEnv) {
  return {
    geckoTerminalApiUrl: env.GECKOTERMINAL_API_URL,
    geckoTerminalAccept: `application/json;version=${env.GECKOTERMINAL_API_VERSION}`,
    newsLookbackHours: env.RECORDER_NEWS_LOOKBACK_HOURS,
    newsLookbackSteps: env.RECORDER_NEWS_LOOKBACK_STEPS,
    maxMoves: env.RECORDER_MAX_MOVES,
    walletTradesTried: env.RECORDER_WALLET_TRADES_TRIED,
    tokenCount: env.RECORDER_TOKEN_COUNT,
    requestDelayMs: env.RECORDER_REQUEST_DELAY_MS,
    retryWaitMs: env.RECORDER_RETRY_WAIT_MS,
    maxRetries: env.RECORDER_MAX_RETRIES,
    maxPools: env.RECORDER_MAX_POOLS,
    maxTrades: env.RECORDER_MAX_TRADES,
    whoknewLookbackHours: env.RECORDER_WHOKNEW_LOOKBACK_HOURS,
    whoknewLookbackSteps: env.RECORDER_WHOKNEW_LOOKBACK_STEPS,
    whoknewMinBuyUsd: env.RECORDER_WHOKNEW_MIN_BUY_USD,
    whoknewLargeTradeUsd: env.RECORDER_WHOKNEW_LARGE_TRADE_USD,
    whoknewMaxNews: env.RECORDER_WHOKNEW_MAX_NEWS,
    /** The news page of the demo event spans this long around its publication. */
    whoknewNewsPadSec: 60,
  } as const;
}
