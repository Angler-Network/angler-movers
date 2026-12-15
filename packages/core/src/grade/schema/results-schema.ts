import { z } from 'zod';

const callResult = z.object({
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
 * What `backtest/results.json` says of the models on the held-out moves (docs/backtest.md). The
 * objects are not loose on purpose: a key the page does not read, the train-split results above all
 * (`train`, `withToday`), is dropped here and never reaches the config or a page.
 */
export const resultsSchema = z.object({
  /** The edges the models were trained with. The agent refuses to score with others. */
  edges: z.object({
    sizeFlatPct: z.number(),
    sizeLargePct: z.number(),
    crashPct: z.number(),
  }),
  /** Only where the fitted moves start: the page shows no rate of the train split. */
  train: z.object({ from: z.iso.datetime() }),
  test: z.object({
    rows: z.number().int().positive(),
    from: z.iso.datetime(),
    to: z.iso.datetime(),
    distinctDays: z.number().int().positive(),
  }),
  asOf: z.object({
    size: callResult,
    risk: callResult,
    /** `threshold` is the confidence a direction is stated at; null: no confidence of the train rows made it beat its baselines, so none is stated. */
    continuation: callResult.extend({ threshold: z.number().nullable() }),
  }),
});
export type Results = z.infer<typeof resultsSchema>;
