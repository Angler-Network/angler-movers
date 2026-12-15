import type { Config, MovingNow, Note } from '@angler-movers/core';
import { createMoveCardStore, movingNow } from '../core.ts';
import { kept } from '../lib/cache/kept.ts';

/** The moves of the last windows, newest first: from the detector's figures, with the model's note where there is one. */
export async function listMoving(config: Config, notes: readonly Note[]): Promise<MovingNow[]> {
  const cards = await kept('move-cards', config.webHomeCacheSec, () =>
    createMoveCardStore(config).list(),
  );
  return movingNow({
    notes,
    cards,
    windowsSec: config.detector.windowsSec,
    marketShare: config.evidence.marketShare,
    flatPct: config.backtest.sizeFlatPct,
    now: Date.now(),
  });
}

/** The newest move of a token, and how many moves it had in the list. */
export interface TokenMoves {
  item: MovingNow;
  /** Moves of the token in the list, the newest included. */
  count: number;
  /** When the oldest of them was recorded. */
  since: string;
}

/** One entry for each token, in the order of its newest move. `items` is newest first, as `movingNow` returns it. */
export function groupByToken(items: readonly MovingNow[]): TokenMoves[] {
  const groups = new Map<string, TokenMoves>();
  for (const item of items) {
    const group = groups.get(item.move.token.mint);
    if (!group) {
      groups.set(item.move.token.mint, { item, count: 1, since: item.at });
    } else {
      group.count += 1;
      if (item.at < group.since) group.since = item.at;
    }
  }
  return [...groups.values()];
}
