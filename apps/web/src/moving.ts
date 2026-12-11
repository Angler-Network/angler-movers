import type { Config, MovingNow, Note } from '@angler-movers/core';
import { createMoveCardStore, movingNow } from './core.ts';

/** The moves of the last windows, newest first: from the detector's figures, with the model's note where there is one. */
export async function listMoving(config: Config, notes: readonly Note[]): Promise<MovingNow[]> {
  const cards = await createMoveCardStore(config).list();
  return movingNow({
    notes,
    cards,
    windowsSec: config.detector.windowsSec,
    marketShare: config.evidence.marketShare,
    now: Date.now(),
  });
}
