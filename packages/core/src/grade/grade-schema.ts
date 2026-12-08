import { z } from 'zod';
import { base58Address } from '../address.ts';
import { sourceSchema } from '../model.ts';
import { formatSchema } from '../store/format.ts';
import { bandSchema, directionSchema, thresholdsSchema } from './expectation-schema.ts';

/** The price at one moment: the close of the last candle that ended at or before it. */
const priceSchema = z.object({
  /** Opening time of the candle. */
  candleTime: z.iso.datetime(),
  usd: z.number().positive(),
});
export type GradedPrice = z.infer<typeof priceSchema>;

const UNGRADED_REASONS = [
  'start_missing',
  'start_too_old',
  'end_missing',
  'end_too_old',
  /** CoinGecko answered 404 for the pool: it is gone. */
  'pool_not_found',
  /** The candles could not be read in `GRADE_MAX_ATTEMPTS` runs. */
  'read_failed',
] as const;

const gradedOutcome = z.object({
  status: z.literal('graded'),
  start: priceSchema,
  end: priceSchema,
  returnPct: z.number(),
  realizedDirection: directionSchema,
  realizedBand: bandSchema,
  directionHit: z.boolean(),
  bandHit: z.boolean(),
});

const ungradedOutcome = z.object({
  status: z.literal('ungraded'),
  reason: z.enum(UNGRADED_REASONS),
});

const outcomeSchema = z.discriminatedUnion('status', [gradedOutcome, ungradedOutcome]);
export type Outcome = z.infer<typeof outcomeSchema>;
export type GradedOutcome = z.infer<typeof gradedOutcome>;

/** One note's grade. It keeps what it needs to be read alone: the expectation, both prices with their candle times, and the source. */
export const gradeSchema = z.object({
  noteId: z.string(),
  token: z.object({ symbol: z.string(), name: z.string(), mint: base58Address }),
  pool: base58Address,
  /** The start of the graded hour. */
  notedAt: z.iso.datetime(),
  /** The end of the graded hour. */
  gradedHour: z.iso.datetime(),
  gradedAt: z.iso.datetime(),
  expected: thresholdsSchema.extend({ direction: directionSchema, band: bandSchema }),
  candleSec: z.number().int().positive(),
  /** CoinGecko pool candles: the endpoint, the pool page and the read time. */
  source: sourceSchema,
  outcome: outcomeSchema,
  format: formatSchema,
});
export type Grade = z.infer<typeof gradeSchema>;
