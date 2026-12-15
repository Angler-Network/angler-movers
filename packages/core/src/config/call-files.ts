import { resolve } from 'node:path';
import type { BacktestConfig } from '../backtest/config.ts';
import { CallModelError, loadCallModel, loadResults } from '../grade/calls/call-model.ts';
import type { ModelFile } from '../grade/model/file.ts';
import type { Results } from '../grade/schema/results-schema.ts';
import { SEC_PER_MIN } from '../util/time.ts';
import { ConfigError } from './config-error.ts';
import type { Env } from './env.ts';
import { REPO_ROOT } from './repo-root.ts';

/** The variable that sets each edge, for an error that names it. */
const BACKTEST_VARIABLES = {
  sizeFlatPct: 'BACKTEST_SIZE_FLAT_PCT',
  sizeLargePct: 'BACKTEST_SIZE_LARGE_PCT',
  crashPct: 'BACKTEST_CRASH_PCT',
} as const;

/**
 * The models and their held-out results, read the first time a note or the page needs them. Training
 * reads the config too, and it must run when the file it writes is missing or out of date. A file that
 * cannot be used, or that was made with other edges or another candle size than the config holds,
 * stops the agent with a ConfigError: a live note is never labelled with edges the model was not
 * trained on.
 */
export function callFilesOf(
  env: Pick<Env, 'GRADE_RESULTS_FILE' | 'GRADE_MODEL_FILE' | 'GRADE_CANDLE_MINUTES'>,
  backtest: BacktestConfig,
) {
  let loaded: { model: ModelFile; results: Results } | undefined;
  function load() {
    if (loaded) return loaded;
    try {
      const results = loadResults(resolve(REPO_ROOT, env.GRADE_RESULTS_FILE));
      const model = loadCallModel(resolve(REPO_ROOT, env.GRADE_MODEL_FILE));
      const made = results.edges;
      const config = {
        sizeFlatPct: backtest.sizeFlatPct,
        sizeLargePct: backtest.sizeLargePct,
        crashPct: backtest.crashPct,
      };
      for (const [name, value] of Object.entries(config)) {
        const trained = made[name as keyof typeof config];
        if (trained !== value) {
          throw new CallModelError(
            `${BACKTEST_VARIABLES[name as keyof typeof config]} is ${value}, but the models in ${env.GRADE_RESULTS_FILE} were trained with ${trained}`,
          );
        }
      }
      // The features count candles (12 in an hour, 288 in a day): they hold for the candle size of the table only.
      if (SEC_PER_MIN * env.GRADE_CANDLE_MINUTES !== backtest.scanSec) {
        throw new CallModelError(
          `GRADE_CANDLE_MINUTES must be ${backtest.scanSec / SEC_PER_MIN}: the models were trained on candles of that size`,
        );
      }
      loaded = { model, results };
      return loaded;
    } catch (error) {
      if (error instanceof CallModelError) throw new ConfigError(error.message);
      throw error;
    }
  }
  return { load };
}
