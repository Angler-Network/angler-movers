import { z } from 'zod';
import { csvList } from '../../config/env-schema.ts';

const numberList = (fallback: string) =>
  csvList(fallback)
    .transform((list) => list.map(Number))
    .pipe(z.array(z.number()));

/** Env variables of the backtest model: how it is trained on the earlier rows of the table (the split itself is `BACKTEST_TRAIN_SHARE`, shared with the recorder) and how the held-out rows are reported. */
export const backtestModelEnvShape = {
  // Forward-chaining folds inside the train split, to choose the penalty and the confidence threshold.
  BACKTEST_MODEL_CV_FOLDS: z.coerce.number().int().min(2).max(10).default(4),
  // Penalties on the squared weights to try; the one with the lowest out-of-fold log loss is kept.
  BACKTEST_MODEL_LAMBDAS: numberList('0.1,1,10,100').pipe(z.array(z.number().positive()).min(1)),
  // Precision the confidence threshold aims for, measured on the out-of-fold calls of the train split.
  BACKTEST_MODEL_TARGET_PRECISION: z.coerce.number().gt(0.5).lt(1).default(0.9),
  // A threshold that makes fewer calls than this in the train split is not trusted.
  BACKTEST_MODEL_MIN_CALLS: z.coerce.number().int().min(5).default(30),
  // The held-out split is also reported at these shares of all rows, ranked by confidence.
  BACKTEST_MODEL_COVERAGES: numberList('0.2,0.4,0.6').pipe(z.array(z.number().gt(0).lte(1)).min(1)),
  // Width of the interval on a reported rate, in standard errors (1.96: 95%).
  BACKTEST_MODEL_CI_Z: z.coerce.number().positive().default(1.96),
  // Candidate cuts of a rug or exhaustion sign: the value that leaves this share of the train rows on the safe side.
  BACKTEST_MODEL_FILTER_QUANTILES: numberList('0.7,0.8,0.9,0.95').pipe(
    z.array(z.number().gt(0).lt(1)).min(1),
  ),
  // A cut is kept only where, in the train split, at most this share of the up moves beyond it went on.
  BACKTEST_MODEL_FILTER_MAX_CONTINUED_SHARE: z.coerce.number().min(0).max(0.5).default(0.3),
  // ...and only where at least this many train rows lie beyond it.
  BACKTEST_MODEL_FILTER_MIN_ROWS: z.coerce.number().int().min(5).default(20),
  BACKTEST_MODEL_FIT_MAX_ITERATIONS: z.coerce.number().int().min(1).max(200).default(50),
  BACKTEST_MODEL_FIT_TOLERANCE: z.coerce.number().positive().default(1e-6),
};

type BacktestModelEnv = z.infer<z.ZodObject<typeof backtestModelEnvShape>>;

export function buildBacktestModelConfig(env: BacktestModelEnv) {
  return {
    folds: env.BACKTEST_MODEL_CV_FOLDS,
    lambdas: env.BACKTEST_MODEL_LAMBDAS,
    targetPrecision: env.BACKTEST_MODEL_TARGET_PRECISION,
    minCalls: env.BACKTEST_MODEL_MIN_CALLS,
    coverages: env.BACKTEST_MODEL_COVERAGES,
    ciZ: env.BACKTEST_MODEL_CI_Z,
    filter: {
      quantiles: env.BACKTEST_MODEL_FILTER_QUANTILES,
      maxContinuedShare: env.BACKTEST_MODEL_FILTER_MAX_CONTINUED_SHARE,
      minRows: env.BACKTEST_MODEL_FILTER_MIN_ROWS,
    },
    fit: {
      maxIterations: env.BACKTEST_MODEL_FIT_MAX_ITERATIONS,
      tolerance: env.BACKTEST_MODEL_FIT_TOLERANCE,
    },
  } as const;
}
