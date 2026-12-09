import { z } from 'zod';
import { CLASSES } from './calls.ts';

const count = z.number().int().nonnegative();

/**
 * What one call did on moves that came after every move its model was fitted on, as integers a reader
 * can check. There is no train-split figure on purpose: a rate on the data a model was fitted on says
 * how well it memorized, not how well it predicts.
 */
const heldOutSchema = z.object({
  /** The time span of the held-out moves. */
  from: z.iso.datetime(),
  to: z.iso.datetime(),
  /** The held-out moves by what their hour turned out to be, in the classes of the call. */
  counts: z.record(z.string(), count),
  /** The most common class of the train rows: the always-majority baseline calls it on every move. */
  majorityClass: z.string(),
  /** Moves the call was stated for: all of them, except a direction the model was not sure of. */
  called: count,
  /** Stated calls that came true. */
  hits: count,
});
export type HeldOut = z.infer<typeof heldOutSchema>;

const checked = (kind: keyof typeof CLASSES) =>
  heldOutSchema.superRefine((held, ctx) => {
    const classes: readonly string[] = CLASSES[kind];
    const moves = Object.values(held.counts).reduce((sum, n) => sum + n, 0);
    const issue = (message: string) =>
      ctx.addIssue({ code: 'custom', message: `${kind}: ${message}` });
    for (const name of [held.majorityClass, ...Object.keys(held.counts)]) {
      if (!classes.includes(name)) issue(`${name} is not a class of this call`);
    }
    if (held.hits > held.called) issue('hits cannot exceed called');
    if (held.called > moves) issue('called cannot exceed the moves counted');
  });

const trainedSchema = z.looseObject({
  status: z.literal('trained'),
  /** Names the models in the calls and grades they make. */
  id: z.string().min(1),
  heldOut: z.object({
    size: checked('size'),
    risk: checked('risk'),
    direction: checked('direction'),
  }),
});

/**
 * The file `GRADE_MODEL_FILE` names. `none` until the models of the backtest (docs/backtest.md) are
 * trained and committed: notes then state no calls and nothing is graded. A trained file carries the
 * held-out record of each call, which the track record page shows; the coefficients are its other keys.
 */
export const callModelFileSchema = z.discriminatedUnion('status', [
  z.object({ status: z.literal('none') }),
  trainedSchema,
]);
export type CallModelFile = z.infer<typeof callModelFileSchema>;
