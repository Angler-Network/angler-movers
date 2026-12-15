import { z } from 'zod';

/** Env variables of the "silent mover" section: a move with no news in the Angler feed. */
export const silentEnvShape = {
  SILENT_NEWS_WINDOW_SEC: z.coerce.number().int().min(60).max(604_800).default(86_400),
  SILENT_NEW_POOL_MAX_AGE_SEC: z.coerce.number().int().min(60).max(2_592_000).default(86_400),
  SILENT_LARGE_TRADES_MIN: z.coerce.number().int().min(1).max(300).default(3),
  SILENT_NEW_POOL_MIN_RESERVE_USD: z.coerce.number().min(0).default(10_000),
};

type SilentEnv = z.infer<z.ZodObject<typeof silentEnvShape>>;

export function buildSilentConfig(env: SilentEnv) {
  return {
    newsWindowSec: env.SILENT_NEWS_WINDOW_SEC,
    newPoolMaxAgeSec: env.SILENT_NEW_POOL_MAX_AGE_SEC,
    largeTradesMin: env.SILENT_LARGE_TRADES_MIN,
    newPoolMinReserveUsd: env.SILENT_NEW_POOL_MIN_RESERVE_USD,
  } as const;
}
