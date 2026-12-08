import type { Move } from '../model.ts';
import type { Candidate } from './candidates.ts';
import { isSeen, type SeenEntry } from './seen.ts';

type Trigger = Move['trigger'];

/** When one token shows up from two triggers, the trigger the user asked for wins. */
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
 * Keeps the candidates over the threshold, one per token and window, skips what the seen-state
 * already reported, and ranks the rest by the size of the change.
 */
export function selectMoves(candidates: readonly Candidate[], options: SelectOptions): Move[] {
  const { thresholdPct, windowsSec, seen, now } = options;
  const ranked = candidates
    .filter((c) => exceedsThreshold(c.changePct, thresholdPct))
    .sort(
      (a, b) =>
        TRIGGER_RANK[a.trigger] - TRIGGER_RANK[b.trigger] ||
        Math.abs(b.changePct) - Math.abs(a.changePct),
    );

  const taken = new Set<string>();
  const moves: Move[] = [];
  for (const c of ranked) {
    const key = `${c.token.mint}:${c.window}`;
    if (taken.has(key) || isSeen(seen, c.token.mint, c.window, windowsSec, now)) continue;
    taken.add(key);
    moves.push({
      token: c.token,
      trigger: c.trigger,
      changePct: c.changePct,
      window: c.window,
      detectedAt: now.toISOString(),
    });
  }
  return moves.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
}
