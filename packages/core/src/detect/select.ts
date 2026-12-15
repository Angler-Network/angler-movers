import type { Move } from '../data-model.ts';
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

function eligible(candidates: readonly Candidate[], options: SelectOptions): Candidate[] {
  const { thresholdPct, windowsSec, seen, now } = options;
  return candidates.filter(
    (c) =>
      exceedsThreshold(c.changePct, thresholdPct) &&
      !isSeen(seen, c.token.mint, c.window, windowsSec, now),
  );
}

/**
 * Keeps the candidates over the threshold that the seen-state has not reported in their window,
 * and returns one move per token: its largest change. Moves are ranked by the size of the change.
 */
export function selectMoves(candidates: readonly Candidate[], options: SelectOptions): Move[] {
  const ranked = eligible(candidates, options).sort(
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
      detectedAt: options.now.toISOString(),
    });
  }
  return moves;
}

/**
 * What to record once `moves` are reported: every window of those tokens that is over the
 * threshold, so a token does not return on a later run with its next window.
 */
export function reportedEntries(
  moves: readonly Move[],
  candidates: readonly Candidate[],
  options: SelectOptions,
): SeenEntry[] {
  const reported = new Set(moves.map((m) => m.token.mint));
  const entries = new Map<string, SeenEntry>();
  for (const c of eligible(candidates, options)) {
    if (!reported.has(c.token.mint)) continue;
    entries.set(`${c.token.mint}:${c.window}`, {
      mint: c.token.mint,
      window: c.window,
      reportedAt: options.now.toISOString(),
    });
  }
  return [...entries.values()];
}
