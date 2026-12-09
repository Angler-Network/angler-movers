import { z } from 'zod';
import { base58Address } from '../address.ts';
import { directionCallSchema, edgesSchema, riskSchema, sizeSchema } from './calls.ts';

export const directionSchema = z.enum(['up', 'down', 'flat']);
export type Direction = z.infer<typeof directionSchema>;

export const bandSchema = z.enum(['flat', 'small', 'large']);
export type Band = z.infer<typeof bandSchema>;

/** Where the band edges lie, in percent of price. Stored with the expectation, so a later config change never re-grades a note. */
const bandEdgesSchema = z.object({
  flatPct: z.number().positive(),
  largePct: z.number().positive(),
});
export type BandEdges = z.infer<typeof bandEdgesSchema>;

/** What the rule of before 9 December 2026 read from config, stored with its expectation and grade. */
export const legacyThresholdsSchema = bandEdgesSchema.extend({
  confirmShare: z.number(),
  minTrades: z.number().int(),
});
export type LegacyThresholds = z.infer<typeof legacyThresholdsSchema>;

/** The evidence items a figure of the rule comes from. */
const evidenceIds = z.array(z.string()).min(1);

/**
 * The rule of notes before 9 December 2026: the move goes on at its own pace when the latest trades
 * agree with it. No new note gets it; stored notes and grades keep it.
 */
const momentumFlowSchema = z.object({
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
  evidence: evidenceIds,
  thresholds: legacyThresholdsSchema,
});

const driverSchema = z.object({
  feature: z.string(),
  /** How much the feature pushed the score of the stated class up. */
  contribution: z.number(),
  /** The evidence items the feature was read from. */
  evidence: evidenceIds,
  /** How a note names the feature: a phrase whose figures are placeholders of those items. */
  phrase: z.string(),
});
export type Driver = z.infer<typeof driverSchema>;

const stated = <T extends z.ZodType>(call: T) =>
  z.object({
    predicted: call,
    confidence: z.number().min(0).max(1),
    drivers: z.array(driverSchema),
  });

/**
 * The three calls of a note about the next hour, each graded on its own (docs/backtest.md). A call
 * is absent when the evidence lacks a feature of its model. The direction is `unclear` when the model
 * is not strong enough on it; size and risk always stand.
 */
export const threeCallsSchema = z
  .object({
    rule: z.literal('three_calls'),
    at: z.iso.datetime(),
    pool: base58Address,
    /** The id of the model file that made the calls. */
    model: z.string().min(1),
    /** The way the move went: the direction call is graded against it. */
    moveDirection: z.enum(['up', 'down']),
    /** The edges of the labels, as in config when the note was written. */
    edges: edgesSchema,
    size: stated(sizeSchema).optional(),
    risk: stated(riskSchema).optional(),
    direction: z
      .object({
        call: directionCallSchema,
        confidence: z.number().min(0).max(1),
        drivers: z.array(driverSchema),
      })
      .optional(),
    evidence: evidenceIds,
  })
  .refine(({ size, risk, direction }) => size || risk || direction, 'states no call');
export type ThreeCalls = z.infer<typeof threeCallsSchema>;

/**
 * What the agent expects the price to do in the hour after a note, and the inputs of the rule that
 * said so. It is derived from the note's evidence only; a note whose evidence does not support
 * an expectation has none and is not graded.
 */
export const expectationSchema = z.discriminatedUnion('rule', [
  momentumFlowSchema,
  threeCallsSchema,
]);
export type Expectation = z.infer<typeof expectationSchema>;
