import { z } from 'zod';
import { csvList } from '../../config/env-schema.ts';

/** Env variables of the Angler news reader (the arrival of news has its own, in `arrival/env.ts`). */
export const anglerEnvShape = {
  ANGLER_API_BASE_URL: z.url().default('https://api.angler.network'),
  ANGLER_API_KEY: z.string().optional(),
  // The public page of the Angler feed: no page of one coin exists, so a source links this one.
  ANGLER_NEWS_PAGE_URL: z.url().default('https://news.angler.network/news'),
  ANGLER_NEWS_LIMIT: z.coerce.number().int().min(1).max(200).default(20),
  // A story that names a token without a coin tag counts only when the name is not common in the feed:
  // the name is searched over the days before the move, up to the limit, and dropped at or above the hits.
  ANGLER_NAME_BASELINE_DAYS: z.coerce.number().int().min(1).max(30).default(7),
  ANGLER_NAME_BASELINE_LIMIT: z.coerce.number().int().min(1).max(200).default(100),
  ANGLER_NAME_COMMON_HITS: z.coerce.number().int().min(1).max(200).default(20),
  ANGLER_NAME_CONTEXT_WORDS: csvList(
    'token,coin,crypto,cryptocurrency,solana,defi,dex,swap,swaps,perps,perpetuals,airdrop,staking,memecoin,blockchain,onchain,exchange,listing,stablecoin,wallet,dao',
  ),
  // The wait before the one retry of a news read that timed out or got HTTP 429 or 5xx.
  ANGLER_RETRY_DELAY_MS: z.coerce.number().int().min(0).max(30_000).default(2000),
};

type AnglerEnv = z.infer<z.ZodObject<typeof anglerEnvShape>>;

export function buildAnglerConfig(env: AnglerEnv) {
  return {
    baseUrl: env.ANGLER_API_BASE_URL,
    apiKey: env.ANGLER_API_KEY,
    newsLimit: env.ANGLER_NEWS_LIMIT,
    nameBaselineDays: env.ANGLER_NAME_BASELINE_DAYS,
    nameBaselineLimit: env.ANGLER_NAME_BASELINE_LIMIT,
    nameCommonHits: env.ANGLER_NAME_COMMON_HITS,
    nameContextWords: env.ANGLER_NAME_CONTEXT_WORDS,
    retryDelayMs: env.ANGLER_RETRY_DELAY_MS,
    newsPageUrl: env.ANGLER_NEWS_PAGE_URL,
  } as const;
}
