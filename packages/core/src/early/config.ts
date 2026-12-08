import { z } from 'zod';

/** Env variables of "Early buyers are active": watched wallets buying a token with no news in the Angler feed. */
export const earlyEnvShape = {
  // The Angler feed must hold no item for the token in this long before the check.
  EARLY_ACTIVE_NEWS_WINDOW_SEC: z.coerce.number().int().min(60).max(604_800).default(86_400),
  // Purchases of the buffered trades in this long before the pass are read.
  EARLY_ACTIVE_LOOKBACK_SEC: z.coerce.number().int().min(60).max(86_400).default(1_800),
  // A smaller purchase of a watched wallet is not reported.
  EARLY_ACTIVE_MIN_BUY_USD: z.coerce.number().positive().default(100),
  // A token that got a note waits this long for the next one: one note and one post per token, not per pass.
  EARLY_ACTIVE_TOKEN_COOLDOWN_SEC: z.coerce.number().int().min(0).max(86_400).default(1_800),
  // Each Angler check costs one call; past this many in an hour, a token waits for the next pass.
  EARLY_ACTIVE_MAX_PER_HOUR: z.coerce.number().int().min(1).max(600).default(20),
};

type EarlyEnv = z.infer<z.ZodObject<typeof earlyEnvShape>>;

export function buildEarlyConfig(env: EarlyEnv) {
  return {
    newsWindowSec: env.EARLY_ACTIVE_NEWS_WINDOW_SEC,
    lookbackSec: env.EARLY_ACTIVE_LOOKBACK_SEC,
    minBuyUsd: env.EARLY_ACTIVE_MIN_BUY_USD,
    tokenCooldownSec: env.EARLY_ACTIVE_TOKEN_COOLDOWN_SEC,
    maxPerHour: env.EARLY_ACTIVE_MAX_PER_HOUR,
    storeSubdir: 'early-active',
  } as const;
}
