import type { Config } from '../config.ts';
import { MS_PER_SEC, SEC_PER_DAY } from '../time.ts';
import type { ReplaySettings } from './replay.ts';

/** The span of scans and the settings of the replay, from the config and the instant the recording ends at. */
export function scanSettings(config: Config, recordedAt: Date) {
  const { grade, detector, backtest } = config;
  const recordedSec = Math.floor(recordedAt.getTime() / MS_PER_SEC);
  const replay: ReplaySettings = {
    thresholdPct: detector.thresholdPct,
    windowsSec: detector.windowsSec,
    scanSec: backtest.scanSec,
    minVolume24hUsd: backtest.minVolume24hUsd,
  };
  return {
    replay,
    recordedSec,
    /** Candles are read from one day before the first scan, so that the 24 hour window is full at it. */
    cutSec: recordedSec - (backtest.historyDays + 1) * SEC_PER_DAY,
    fromSec: recordedSec - backtest.historyDays * SEC_PER_DAY,
    /** A move younger than this is not graded yet, so it is not in the table. */
    toSec: recordedSec - grade.delaySec - grade.settleSec,
  };
}
export type ScanSettings = ReturnType<typeof scanSettings>;
