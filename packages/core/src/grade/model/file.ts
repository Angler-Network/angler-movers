import { z } from 'zod';
import type { Trained } from './train.ts';

const logisticSchema = z.object({ intercept: z.number(), weights: z.array(z.number()) });

const callModelSchema = z.object({
  features: z.array(z.string()),
  means: z.array(z.number()),
  stds: z.array(z.number()),
  heads: z.record(z.string(), logisticSchema),
});

const filterRuleSchema = z.object({
  feature: z.string(),
  side: z.enum(['above', 'below']),
  cut: z.number(),
});

const callSchema = z.object({
  lambda: z.number(),
  model: callModelSchema,
  filter: z.array(filterRuleSchema),
});

/**
 * `backtest/model.json`: the coefficients of the three calls, as trained on the train rows of the
 * table. It holds no rate. The rates measured on the held-out rows are in `results.json`.
 */
export const modelFileSchema = z.object({
  schemaVersion: z.literal(1),
  /** The figures of the recording day are not part of this model. */
  asOfOnly: z.literal(true),
  trainRows: z.number().int(),
  trainUntil: z.iso.datetime(),
  size: callSchema,
  risk: callSchema,
  continuation: callSchema.extend({
    /** A direction is stated at or above this confidence; below it the note says "direction unclear". Null: never stated. */
    threshold: z.number().nullable(),
  }),
});
export type ModelFile = z.infer<typeof modelFileSchema>;

export function toModelFile(trained: Trained): ModelFile {
  const call = ({ pipeline, lambda }: Trained['size']) => ({
    lambda,
    model: pipeline.model,
    filter: pipeline.filter,
  });
  return {
    schemaVersion: 1,
    asOfOnly: true,
    trainRows: trained.train.rows,
    trainUntil: trained.train.to,
    size: call(trained.size),
    risk: call(trained.risk),
    continuation: { ...call(trained.continuation), threshold: trained.continuation.threshold },
  };
}
