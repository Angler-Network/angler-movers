import { z } from 'zod';

export const sourceSchema = z.object({
  provider: z.enum(['coingecko', 'angler', 'solana']),
  /** Page a reader can open to check the value: a Coingecko page, an article, an explorer link. */
  url: z.httpUrl(),
  /** API route that returned the value, without the key. */
  endpoint: z.string(),
  fetchedAt: z.iso.datetime(),
  /** When the page behind the value was published; set for news, absent for market data. */
  publishedAt: z.iso.datetime().optional(),
});
export type Source = z.infer<typeof sourceSchema>;

export const unitSchema = z.enum(['usd', 'pct', 'count', 'tokens', 'text']);

/** One stored fact. A note may only state figures that are evidence values. */
export const evidenceSchema = z.object({
  id: z.string().regex(/^e\d+$/),
  kind: z.enum([
    'price',
    'price_change',
    'volume',
    'liquidity',
    'market_cap',
    'ohlcv',
    'trades',
    'holders',
    'supply',
    'authority',
    'news',
  ]),
  label: z.string(),
  value: z.union([z.number(), z.string()]),
  unit: unitSchema,
  source: sourceSchema,
});
export type Evidence = z.infer<typeof evidenceSchema>;

export const tokenRefSchema = z.object({
  symbol: z.string(),
  name: z.string(),
  mint: z.string(),
  coingeckoId: z.string().optional(),
});
export type TokenRef = z.infer<typeof tokenRefSchema>;

export const moveSchema = z.object({
  token: tokenRefSchema,
  trigger: z.enum(['gainers_losers', 'trending_pool', 'followed']),
  changePct: z.number(),
  window: z.enum(['1h', '6h', '24h']),
  detectedAt: z.iso.datetime(),
});
export type Move = z.infer<typeof moveSchema>;

/**
 * What the LLM returns. Figures appear only as `{eN}` placeholders that point to evidence;
 * the grounding check rejects a draft with a digit outside a placeholder or an unknown id.
 */
export const noteDraftSchema = z.object({
  headline: z.string(),
  sentences: z
    .array(
      z.object({
        text: z.string(),
        evidence: z.array(z.string()).min(1),
      }),
    )
    .min(1),
});
export type NoteDraft = z.infer<typeof noteDraftSchema>;

export const noteSchema = z.object({
  id: z.string(),
  move: moveSchema,
  draft: noteDraftSchema,
  evidence: z.array(evidenceSchema),
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
});
export type Note = z.infer<typeof noteSchema>;
