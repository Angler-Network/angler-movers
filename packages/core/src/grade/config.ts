import { z } from 'zod';
import { SEC_PER_MIN } from '../util/time.ts';

/** Env variables of self-grading: the expectation rule and the grader that checks it against the price. */
export const gradeEnvShape = {
  // Delay between the note and the price it is graded against.
  GRADE_DELAY_SEC: z.coerce.number().int().min(300).max(21_600).default(3_600),
  // Wait after the delay before grading, so the candles of the hour have been indexed.
  GRADE_SETTLE_SEC: z.coerce.number().int().min(0).max(3_600).default(300),
  // Minute candle size: CoinGecko serves 1, 5 or 15.
  GRADE_CANDLE_MINUTES: z.coerce
    .number()
    .int()
    .refine((v) => [1, 5, 15].includes(v), 'must be 1, 5 or 15')
    .default(5),
  // A price is the close of the last candle that ended at or before its time, if it ended at most this long before.
  GRADE_MAX_CANDLE_AGE_SEC: z.coerce.number().int().min(60).max(3_600).default(900),
  // A price that ends the hour this many times its start or more is not graded: one trade in a pool
  // whose liquidity was pulled makes such a jump, and nobody could sell at that price.
  GRADE_MAX_RISE_TIMES: z.coerce.number().min(2).max(100_000).default(100),
  // The coefficients of the three calls, as trained on the train rows of the backtest table, and the
  // held-out results of that training. Both are relative to the repo root.
  GRADE_MODEL_FILE: z.string().min(1).default('backtest/model.json'),
  GRADE_RESULTS_FILE: z.string().min(1).default('backtest/results.json'),
  // Where a reader opens the held-out results a note quotes, when NOTE_BASE_URL gives no track record page.
  GRADE_RESULTS_URL: z
    .url()
    .default('https://github.com/Angler-Network/angler-movers/blob/main/backtest/results.json'),
  // A call names this many of the signs that drove it.
  GRADE_CALL_DRIVERS: z.coerce.number().int().min(1).max(5).default(2),
  // The hit rate is shown as a rate only from this many graded notes; below it the page says the sample is too small.
  GRADE_MIN_RATED: z.coerce.number().int().min(1).max(1_000).default(10),
  // The track record page lists this many of the latest graded notes; the Method page lists them all.
  GRADE_LAST_SHOWN: z.coerce.number().int().min(1).max(100).default(10),
  // Candle reads per grading run. Notes beyond it wait for the next run.
  GRADE_MAX_PER_RUN: z.coerce.number().int().min(1).max(200).default(20),
  // A note whose candles cannot be read this many runs in a row is stored as ungraded.
  GRADE_MAX_ATTEMPTS: z.coerce.number().int().min(1).max(50).default(6),
};

type GradeEnv = z.infer<z.ZodObject<typeof gradeEnvShape>>;

export function buildGradeConfig(env: GradeEnv) {
  return {
    delaySec: env.GRADE_DELAY_SEC,
    settleSec: env.GRADE_SETTLE_SEC,
    candleSec: env.GRADE_CANDLE_MINUTES * SEC_PER_MIN,
    candleMinutes: env.GRADE_CANDLE_MINUTES,
    maxCandleAgeSec: env.GRADE_MAX_CANDLE_AGE_SEC,
    maxRiseTimes: env.GRADE_MAX_RISE_TIMES,
    resultsFile: env.GRADE_RESULTS_FILE,
    resultsUrl: env.GRADE_RESULTS_URL,
    callDrivers: env.GRADE_CALL_DRIVERS,
    minRated: env.GRADE_MIN_RATED,
    lastShown: env.GRADE_LAST_SHOWN,
    maxPerRun: env.GRADE_MAX_PER_RUN,
    maxAttempts: env.GRADE_MAX_ATTEMPTS,
    /** Candles read beyond the span of the hour and the age limit, so a boundary candle is never cut off. */
    candleLimitMargin: 3,
    gradesDir: 'grades',
  } as const;
}
export type GradeConfig = ReturnType<typeof buildGradeConfig>;
