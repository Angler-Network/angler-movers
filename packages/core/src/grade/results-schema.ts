import { z } from 'zod';

const callResult = z.looseObject({
  /** Held-out moves of the call. */
  rows: z.number().int().positive(),
  /** The share of each class among them. */
  classShare: z.record(z.string(), z.number().min(0).max(1)),
  /** The stated calls: hits over `n` with a Wilson interval; null when the call was never stated. */
  rate: z
    .object({
      hits: z.number().int().nonnegative(),
      n: z.number().int().nonnegative(),
      rate: z.number(),
      low: z.number(),
      high: z.number(),
    })
    .nullable(),
  /** The class most common in the train split, which the always-majority baseline calls. */
  majority: z.object({ class: z.string(), rate: z.number() }),
});

/**
 * What `backtest/results.json` says of the models on the held-out moves (docs/backtest.md). Only what
 * the track record page reads is checked; the file holds more. There is no train-split figure to read.
 */
export const resultsSchema = z.looseObject({
  test: z.looseObject({
    rows: z.number().int().positive(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    distinctDays: z.number().int().positive(),
  }),
  asOf: z.looseObject({ size: callResult, risk: callResult, continuation: callResult }),
});
export type Results = z.infer<typeof resultsSchema>;
