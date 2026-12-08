import { z } from 'zod';
import { base58Address } from '../address.ts';

export const directionSchema = z.enum(['up', 'down', 'flat']);
export type Direction = z.infer<typeof directionSchema>;

export const bandSchema = z.enum(['flat', 'small', 'large']);
export type Band = z.infer<typeof bandSchema>;

/** Where the band edges lie, in percent of price. Stored with the expectation, so a later config change never re-grades a note. */
export const bandEdgesSchema = z.object({
  flatPct: z.number().positive(),
  largePct: z.number().positive(),
});
export type BandEdges = z.infer<typeof bandEdgesSchema>;

/** Everything the rule and the grader read from config, stored with the expectation. */
export const thresholdsSchema = bandEdgesSchema.extend({
  confirmShare: z.number(),
  minTrades: z.number().int(),
});
export type Thresholds = z.infer<typeof thresholdsSchema>;

/**
 * What the agent expects the price to do in the hour after a note, and the inputs of the rule that
 * said so. It is derived from the note's evidence only; a note whose evidence does not support
 * an expectation has none and is not graded.
 */
export const expectationSchema = z.object({
  rule: z.literal('momentum_flow'),
  direction: directionSchema,
  band: bandSchema,
  /** Time of the data the rule read: the start of the graded hour. */
  at: z.iso.datetime(),
  /** The pool whose price is graded: the one the evidence was read from. */
  pool: base58Address,
  inputs: z.object({
    changePct: z.number(),
    windowHours: z.number().positive(),
    buys: z.number().int().nonnegative(),
    sells: z.number().int().nonnegative(),
    buyShare: z.number().min(0).max(1),
    expectedPct: z.number(),
  }),
  /** The evidence items the inputs come from. */
  evidence: z.array(z.string()).min(1),
  thresholds: thresholdsSchema,
});
export type Expectation = z.infer<typeof expectationSchema>;
