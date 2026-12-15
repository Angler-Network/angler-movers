import { type Move, moveSchema, type TokenRef } from '../../data-model.ts';
import type { Candidate } from '../../detect/candidates.ts';
import type { SeenEntry } from '../../detect/seen.ts';
import { exceedsThreshold, reportedEntries, selectMoves } from '../../detect/select.ts';
import { MS_PER_SEC, SEC_PER_DAY } from '../../util/time.ts';
import { windowChange } from '../table/features.ts';
import { type Series, sumOver } from './series.ts';

type Window = Move['window'];

export interface ReplaySettings {
  thresholdPct: number;
  windowsSec: Record<Window, number>;
  scanSec: number;
  minVolume24hUsd: number;
}

export interface FoundMove {
  window: Window;
  moveSec: number;
  changePct: number;
}

const WINDOWS = moveSchema.shape.window.options;

/**
 * The scans a watcher would have made over `[fromSec, toSec]`, one every `scanSec`, on the candles of
 * one pool. It runs the live selection (`selectMoves`) and the live seen-state (`reportedEntries`), so a
 * move is one per scan, the largest window, and a window stays quiet for its length. A move on a pool
 * that traded less than the volume floor in the 24 hours before it is dropped, and recorded as seen, as
 * the live detector records a move it skipped.
 */
export function replayMoves(
  series: Series,
  token: TokenRef,
  { thresholdPct, windowsSec, scanSec, minVolume24hUsd }: ReplaySettings,
  fromSec: number,
  toSec: number,
): FoundMove[] {
  const found: FoundMove[] = [];
  let seen: SeenEntry[] = [];
  const start = Math.ceil(fromSec / scanSec) * scanSec;
  for (let sec = start; sec <= toSec; sec += scanSec) {
    const candidates: Candidate[] = [];
    for (const window of WINDOWS) {
      const change = windowChange(series, sec, windowsSec[window]);
      if (change && exceedsThreshold(change.pct, thresholdPct)) {
        candidates.push({ trigger: 'trending_pool', token, window, changePct: change.pct });
      }
    }
    if (candidates.length === 0) continue;
    const options = { thresholdPct, windowsSec, seen, now: new Date(sec * MS_PER_SEC) };
    const [move] = selectMoves(candidates, options);
    if (!move) continue;
    seen = [
      ...seen.filter((e) => Date.parse(e.reportedAt) / MS_PER_SEC + windowsSec[e.window] > sec),
      ...reportedEntries([move], candidates, options),
    ];
    const volume24h = sumOver(series.volumeSum, series, sec - SEC_PER_DAY, sec);
    if (volume24h === undefined || volume24h < minVolume24hUsd) continue;
    found.push({ window: move.window, moveSec: sec, changePct: move.changePct });
  }
  return found;
}

/** At most `cap` of the moves, evenly spaced by order in time, always the first and the last. */
export function spreadMoves<T>(moves: readonly T[], cap: number): T[] {
  if (moves.length <= cap) return [...moves];
  if (cap === 1) return [moves[0] as T];
  return Array.from(
    { length: cap },
    (_, i) => moves[Math.round((i * (moves.length - 1)) / (cap - 1))] as T,
  );
}
