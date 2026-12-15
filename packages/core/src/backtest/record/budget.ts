import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { z } from 'zod';

const stateSchema = z.object({
  /** The instant every pool history ends at, fixed by the first run so that a resumed run reads the same span. */
  recordedAt: z.iso.datetime(),
  /** CoinGecko calls over every run of this recording. */
  calls: z.number().int().min(0),
});
export type RecorderState = z.infer<typeof stateSchema>;

export class BudgetExhaustedError extends Error {
  override name = 'BudgetExhaustedError';
  constructor(max: number) {
    super(`The recorder stopped before call ${max + 1}: BACKTEST_MAX_CALLS is ${max}`);
  }
}

/**
 * Counts every CoinGecko call, retries and failures included, and keeps the count on disk after each
 * one: a crash or a kill never makes the next run believe that it has calls left.
 */
export function openBudget(path: string, max: number, now: Date) {
  let state: RecorderState;
  try {
    state = stateSchema.parse(JSON.parse(readFileSync(path, 'utf8')));
  } catch {
    state = { recordedAt: now.toISOString(), calls: 0 };
  }

  const save = () => {
    const temp = `${path}.tmp`;
    writeFileSync(temp, `${JSON.stringify(state)}\n`);
    renameSync(temp, path);
  };
  save();

  return {
    recordedAt: new Date(state.recordedAt),
    calls: () => state.calls,
    remaining: () => max - state.calls,
    spend(): void {
      if (state.calls >= max) throw new BudgetExhaustedError(max);
      state = { ...state, calls: state.calls + 1 };
      save();
    },
  };
}
export type Budget = ReturnType<typeof openBudget>;
