import { z } from 'zod';
import { base58Address } from '../address.ts';
import { sourceSchema } from '../model.ts';
import { formatSchema } from '../store/format.ts';
import { bandSchema, directionSchema } from './band-schema.ts';
import {
  continuationSchema,
  directionCallSchema,
  edgesSchema,
  riskSchema,
  sizeSchema,
} from './calls.ts';
import { legacyThresholdsSchema } from './expectation-schema.ts';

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
  /** The price ended the hour `GRADE_MAX_RISE_TIMES` its start or more: a jump in a near-empty pool. */
  'price_jump',
] as const;

const hourSchema = {
  status: z.literal('graded'),
  start: priceSchema,
  end: priceSchema,
  returnPct: z.number(),
};

const gradedOutcome = z.object({
  ...hourSchema,
  realizedDirection: directionSchema,
  realizedBand: bandSchema,
  directionHit: z.boolean(),
  bandHit: z.boolean(),
});

const ungradedOutcome = z.object({
  status: z.literal('ungraded'),
  reason: z.enum(UNGRADED_REASONS),
  /** The prices that were read, kept for a `price_jump` so the row can show them. */
  start: priceSchema.optional(),
  end: priceSchema.optional(),
});

/** The hour of a note that stated the three calls: each call is judged on its own class. */
const callsOutcome = z.object({
  ...hourSchema,
  /** The deepest drop of the candles of the hour against the start price; null when none opened. */
  maxDropPct: z.number().max(0).nullable(),
  calls: z.object({
    size: z.object({ realized: sizeSchema, hit: z.boolean() }).optional(),
    risk: z.object({ realized: riskSchema, hit: z.boolean() }).optional(),
    /** `hit` is absent when the note said the direction was unclear: nothing was claimed. */
    direction: z.object({ realized: continuationSchema, hit: z.boolean().optional() }).optional(),
  }),
});

const outcomeSchema = z.union([gradedOutcome, callsOutcome, ungradedOutcome]);
export type Outcome = z.infer<typeof outcomeSchema>;
export type GradedOutcome = z.infer<typeof gradedOutcome>;
export type CallsOutcome = z.infer<typeof callsOutcome>;

const gradeBase = {
  noteId: z.string(),
  token: z.object({ symbol: z.string(), name: z.string(), mint: base58Address }),
  pool: base58Address,
  /** The start of the graded hour. */
  notedAt: z.iso.datetime(),
  /** The end of the graded hour. */
  gradedHour: z.iso.datetime(),
  gradedAt: z.iso.datetime(),
  candleSec: z.number().int().positive(),
  /** CoinGecko pool candles: the endpoint, the pool page and the read time. */
  source: sourceSchema,
  outcome: outcomeSchema,
  format: formatSchema,
};

/** A grade of the first rule: one direction and size band. Stored before 9 December 2026. */
const momentumGrade = z.object({
  ...gradeBase,
  expected: legacyThresholdsSchema.extend({ direction: directionSchema, band: bandSchema }),
});

/** A grade of a note with the three calls. It keeps what it needs to be read alone: what was stated and the edges of the labels. */
const callsGrade = z.object({
  ...gradeBase,
  expected: z.object({
    rule: z.literal('three_calls'),
    model: z.string(),
    moveDirection: z.enum(['up', 'down']),
    edges: edgesSchema,
    size: sizeSchema.optional(),
    risk: riskSchema.optional(),
    direction: directionCallSchema.optional(),
  }),
});

/** One note's grade, of the first rule or of the three calls. */
export const gradeSchema = z.union([momentumGrade, callsGrade]);
export type Grade = z.infer<typeof gradeSchema>;
export type MomentumGrade = z.infer<typeof momentumGrade>;
export type CallsGrade = z.infer<typeof callsGrade>;

export const isCallsGrade = (grade: Grade): grade is CallsGrade => 'rule' in grade.expected;
