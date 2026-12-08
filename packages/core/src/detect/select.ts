import type { Move } from '../model.ts';
import type { Candidate } from './candidates.ts';
import { isSeen, type SeenEntry } from './seen.ts';

type Trigger = Move['trigger'];

/** When two triggers report the same change, the trigger the user asked for wins. */
const TRIGGER_RANK: Record<Trigger, number> = { followed: 0, trending_pool: 1, gainers_losers: 2 };

export interface SelectOptions {
  thresholdPct: number;
  windowsSec: Record<Move['window'], number>;
  seen: readonly SeenEntry[];
  now: Date;
}

export function exceedsThreshold(changePct: number, thresholdPct: number): boolean {
  return Math.abs(changePct) >= thresholdPct;
}

/**
 * Keeps the candidates over the threshold that the seen-state has not reported in their window,
 * and returns one move per token: its largest change. Moves are ranked by the size of the change.
 */
export function selectMoves(candidates: readonly Candidate[], options: SelectOptions): Move[] {
  const { thresholdPct, windowsSec, seen, now } = options;
  const ranked = candidates
    .filter(
      (c) =>
        exceedsThreshold(c.changePct, thresholdPct) &&
        !isSeen(seen, c.token.mint, c.window, windowsSec, now),
    )
    .sort(
      (a, b) =>
        Math.abs(b.changePct) - Math.abs(a.changePct) ||
        TRIGGER_RANK[a.trigger] - TRIGGER_RANK[b.trigger],
    );

  const taken = new Set<string>();
  const moves: Move[] = [];
  for (const c of ranked) {
    if (taken.has(c.token.mint)) continue;
    taken.add(c.token.mint);
    moves.push({
      token: c.token,
      trigger: c.trigger,
      changePct: c.changePct,
      window: c.window,
      detectedAt: now.toISOString(),
    });
  }
  return moves;
}
