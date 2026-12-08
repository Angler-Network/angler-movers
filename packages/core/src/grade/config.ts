import { z } from 'zod';
import { SEC_PER_MIN } from '../time.ts';

/** Env variables of self-grading: the expectation rule and the grader that checks it against the price. */
export const gradeEnvShape = {
  // Delay between the note and the price it is graded against.
  GRADE_DELAY_SEC: z.coerce.number().int().min(300).max(21_600).default(3_600),
  // Wait after the delay before grading, so the candles of the hour have been indexed.
  GRADE_SETTLE_SEC: z.coerce.number().int().min(0).max(3_600).default(300),
  // Minute candle size: Coingecko serves 1, 5 or 15.
  GRADE_CANDLE_MINUTES: z.coerce
    .number()
    .int()
    .refine((v) => [1, 5, 15].includes(v), 'must be 1, 5 or 15')
    .default(5),
  // A price is the close of the last candle that ended at or before its time, if it ended at most this long before.
  GRADE_MAX_CANDLE_AGE_SEC: z.coerce.number().int().min(60).max(3_600).default(900),
  // A price move below this size (percent) is "flat"; from the large threshold up it is "large".
  GRADE_FLAT_PCT: z.coerce.number().positive().default(0.5),
  GRADE_LARGE_PCT: z.coerce.number().positive().default(3),
  // Share of the latest trades that must agree with the direction of the move for the move to be expected to go on.
  GRADE_FLOW_CONFIRM_SHARE: z.coerce.number().gt(0.5).lt(1).default(0.6),
  // Fewer trades than this is too little flow to base an expectation on.
  GRADE_MIN_TRADES: z.coerce.number().int().min(1).max(300).default(10),
  // The hit rate is shown as a rate only from this many graded notes; below it the page says the sample is too small.
  GRADE_MIN_RATED: z.coerce.number().int().min(1).max(1_000).default(10),
  // Candle reads per grading run. Notes beyond it wait for the next run.
  GRADE_MAX_PER_RUN: z.coerce.number().int().min(1).max(200).default(20),
  // A note whose candles cannot be read this many runs in a row is stored as ungraded.
  GRADE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(6),
};

type GradeEnv = z.infer<z.ZodObject<typeof gradeEnvShape>>;

export const flatBelowLarge = (env: GradeEnv) => env.GRADE_FLAT_PCT < env.GRADE_LARGE_PCT;

export function buildGradeConfig(env: GradeEnv) {
  return {
    delaySec: env.GRADE_DELAY_SEC,
    settleSec: env.GRADE_SETTLE_SEC,
    candleSec: env.GRADE_CANDLE_MINUTES * SEC_PER_MIN,
    candleMinutes: env.GRADE_CANDLE_MINUTES,
    maxCandleAgeSec: env.GRADE_MAX_CANDLE_AGE_SEC,
    thresholds: {
      flatPct: env.GRADE_FLAT_PCT,
      largePct: env.GRADE_LARGE_PCT,
      confirmShare: env.GRADE_FLOW_CONFIRM_SHARE,
      minTrades: env.GRADE_MIN_TRADES,
    },
    minRated: env.GRADE_MIN_RATED,
    maxPerRun: env.GRADE_MAX_PER_RUN,
    maxAttempts: env.GRADE_MAX_ATTEMPTS,
    /** Candles read beyond the span of the hour and the age limit, so a boundary candle is never cut off. */
    candleLimitMargin: 3,
    gradesDir: 'grades',
  } as const;
}
export type GradeConfig = ReturnType<typeof buildGradeConfig>;
