import type { Config } from '../config.ts';
import type { Evidence, Move } from '../model.ts';
import type { ThreeCalls } from './expectation-schema.ts';

/**
 * The three calls of a note about the next hour, or none. No models are trained yet (docs/backtest.md,
 * #327), so no note states a call and nothing is claimed that no held-out test backs. The models and
 * their file (`GRADE_MODEL_FILE`) replace this body.
 */
export function expectCalls(
  _evidence: readonly Evidence[],
  _window: Move['window'],
  _config: Pick<Config, 'grade' | 'backtest'>,
): ThreeCalls | undefined {
  return undefined;
}
