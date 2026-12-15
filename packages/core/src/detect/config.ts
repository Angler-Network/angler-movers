import { z } from 'zod';
import { csvList } from '../config/env-schema.ts';
import { base58Address } from '../util/address.ts';

/** Env variables of the move detector. */
export const detectorEnvShape = {
  MOVE_THRESHOLD_PCT: z.coerce.number().positive().default(15),
  // A move must also be at least this many times the usual change of the token over its window (the
  // median over MOVE_USUAL_DAYS days of hour candles), so a volatile token's ordinary swing is no move.
  MOVE_USUAL_MULTIPLE: z.coerce.number().min(0).default(3),
  MOVE_USUAL_DAYS: z.coerce.number().int().min(2).max(41).default(7),
  WATCH_INTERVAL_SEC: z.coerce.number().int().positive().default(300),
  FOLLOWED_TOKENS: csvList('').pipe(z.array(base58Address)),
  MOVE_LOOKUP_CONCURRENCY: z.coerce.number().int().min(1).max(20).default(4),
};

type DetectorEnv = z.infer<z.ZodObject<typeof detectorEnvShape>>;

export function buildDetectorConfig(env: DetectorEnv) {
  return {
    thresholdPct: env.MOVE_THRESHOLD_PCT,
    usualMultiple: env.MOVE_USUAL_MULTIPLE,
    usualDays: env.MOVE_USUAL_DAYS,
    intervalSec: env.WATCH_INTERVAL_SEC,
    followedTokens: env.FOLLOWED_TOKENS,
    lookupConcurrency: env.MOVE_LOOKUP_CONCURRENCY,
    trendingDuration: '1h',
    windowsSec: { '1h': 3_600, '6h': 21_600, '24h': 86_400 },
    seenFile: 'detector-seen.json',
  } as const;
}
