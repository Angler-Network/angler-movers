import { z } from 'zod';
import { expectationSchema } from './grade/schema/expectation-schema.ts';
import { formatSchema } from './store/format.ts';

export const sourceSchema = z.object({
  provider: z.enum(['coingecko', 'angler', 'solana', 'backtest']),
  /** Page a reader can open to check the value: a CoinGecko page, an article, an explorer link. */
  url: z.httpUrl(),
  /** API route that returned the value, without the key. */
  endpoint: z.string(),
  fetchedAt: z.iso.datetime(),
  /** When the page behind the value was published; set for news, absent for market data. */
  publishedAt: z.iso.datetime().optional(),
  /** The post's own title, for a news headline that is Angler's English translation of it. */
  originalTitle: z.string().optional(),
  /** The language code of the post (`zh`), for a news headline that is in that language or translated from it. */
  lang: z.string().optional(),
});
export type Source = z.infer<typeof sourceSchema>;

/**
 * `address`: a wallet, a transaction or a pool, shown shortened and linked in full. `time`: an ISO
 * instant. `period`: two ISO instants, `<from> to <to>`. Both are shown in UTC without seconds; the
 * stored value keeps the full ISO text. `minutes`: a length of time, stored in minutes and shown in
 * the plain unit that fits it.
 */
export const unitSchema = z.enum([
  'usd',
  'pct',
  'count',
  'tokens',
  'minutes',
  'times',
  'text',
  'address',
  'time',
  'period',
]);

/** The id of one stored fact: `e` and a number. */
export const evidenceIdSchema = z.string().regex(/^e\d+$/);

/** One stored fact. A note may only state figures that are evidence values. */
export const evidenceSchema = z.object({
  id: evidenceIdSchema,
  kind: z.enum([
    'token',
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
    'news_check',
    'insight',
    'new_pool',
    'large_trades',
    'holder_concentration',
    'window',
    'pool',
    'track_record',
    'news_split',
    'top_holders',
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
  /** The token's picture from CoinGecko. Absent when it has none. */
  image: z.httpUrl().optional(),
});
export type TokenRef = z.infer<typeof tokenRefSchema>;

export const moveSchema = z.object({
  token: tokenRefSchema,
  trigger: z.enum(['gainers_losers', 'trending_pool', 'followed']),
  changePct: z.number(),
  window: z.enum(['1h', '6h', '24h']),
  /** The change is the one from the first candle of a pool younger than the window, not one over the window. */
  sinceOpen: z.literal(true).optional(),
  detectedAt: z.iso.datetime(),
});
export type Move = z.infer<typeof moveSchema>;

/** The span a move's change covers, as a list shows it next to the figure. */
export const moveSpan = ({ window, sinceOpen }: Pick<Move, 'window' | 'sinceOpen'>): string =>
  sinceOpen ? 'since first candle' : window;

/**
 * What the LLM returns. Figures appear only as `{eN}` placeholders that point to evidence;
 * the grounding check rejects a draft with a digit outside a placeholder or an unknown id.
 */
const sentenceSchema = z.object({
  text: z.string(),
  evidence: z.array(z.string()).min(1),
});

export const noteDraftSchema = z.object({
  headline: z.string(),
  sentences: z.array(sentenceSchema).min(1),
});
export type NoteDraft = z.infer<typeof noteDraftSchema>;

/**
 * Sentences the agent builds from evidence, not the model: the same grounding rules apply to them.
 * A section with a title and its own sentences, shown after the model's draft.
 */
export const noteSectionSchema = z.object({
  title: z.string(),
  sentences: z.array(sentenceSchema).min(1),
});
export type NoteSection = z.infer<typeof noteSectionSchema>;

/** What the one-hour check of a move with no matching Angler news found. The screen text of each is in `one-hour-check`. */
export const followUpOutcomeSchema = z.enum([
  'entered_later',
  'published_after',
  'check_first_match',
  'no_match',
  'unclear',
]);
export type FollowUpOutcome = z.infer<typeof followUpOutcomeSchema>;

/**
 * The one check of the Angler feed an hour after the first look of a note with no matching news.
 * Stored apart from the note: the note stays as it was written. Its sentences cite its own evidence.
 */
export const followUpSchema = z.object({
  noteId: z.string(),
  checkedAt: z.iso.datetime(),
  outcome: followUpOutcomeSchema,
  sentences: z.array(sentenceSchema).min(1),
  evidence: z.array(evidenceSchema).min(1),
});
export type FollowUp = z.infer<typeof followUpSchema>;

export const noteSchema = z.object({
  id: z.string(),
  move: moveSchema,
  draft: noteDraftSchema,
  /** Absent in notes stored before sections existed. */
  sections: z.array(noteSectionSchema).optional(),
  evidence: z.array(evidenceSchema),
  /** What the evidence says the price does after the note; absent when it does not support one. Graded later. */
  expectation: expectationSchema.optional(),
  format: formatSchema,
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
  /** The one-hour check of a note with no matching Angler news; absent until it ran. */
  followUp: followUpSchema.optional(),
});
export type Note = z.infer<typeof noteSchema>;
