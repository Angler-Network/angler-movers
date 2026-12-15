import { z } from 'zod';

/** Env variables of the evidence a move note is built from: how much news it holds, which pools count. */
export const evidenceEnvShape = {
  EVIDENCE_NEWS_MAX_ITEMS: z.coerce.number().int().min(1).max(20).default(5),
  EVIDENCE_INSIGHT_MAX_ITEMS: z.coerce.number().int().min(0).max(10).default(3),
  EVIDENCE_HEADLINE_MAX_CHARS: z.coerce.number().int().min(20).max(500).default(200),
  // A market cap more than this many times the fully diluted value of the Solana mint is the value of the coin on all chains: the note shows the value of the mint instead.
  EVIDENCE_CAP_MAX_OVER_FDV: z.coerce.number().min(1).max(100).default(1.5),
  MOVE_MIN_RESERVE_USD: z.coerce.number().min(0).default(10_000),
  MOVE_MIN_VOLUME_SHARE: z.coerce.number().min(0).max(1).default(0.01),
  MOVE_MARKET_SHARE: z.coerce.number().min(0).max(1).default(0.5),
};

type EvidenceEnv = z.infer<z.ZodObject<typeof evidenceEnvShape>>;

export function buildEvidenceConfig(env: EvidenceEnv) {
  return {
    newsMaxItems: env.EVIDENCE_NEWS_MAX_ITEMS,
    insightMaxItems: env.EVIDENCE_INSIGHT_MAX_ITEMS,
    headlineMaxChars: env.EVIDENCE_HEADLINE_MAX_CHARS,
    capMaxOverFdv: env.EVIDENCE_CAP_MAX_OVER_FDV,
    poolMinReserveUsd: env.MOVE_MIN_RESERVE_USD,
    poolMinVolumeShare: env.MOVE_MIN_VOLUME_SHARE,
    marketShare: env.MOVE_MARKET_SHARE,
  } as const;
}
