import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { candlesFrom, STEP_SEC } from '../../testing/backtest.ts';
import { replayMoves } from './replay.ts';
import { buildSeries } from './series.ts';

const config = loadConfig({ DEMO_MODE: 'true' });
const settings = {
  thresholdPct: config.detector.thresholdPct,
  windowsSec: config.detector.windowsSec,
  scanSec: config.backtest.scanSec,
  minVolume24hUsd: 5_000,
};
const START = 1_800_000_000;
const HOUR = 12;
const token = { symbol: 'TKN', name: 'Token', mint: 'M' };

/** Flat price at 1, a jump of 20% at hour 30 that holds, a second one at hour 80. */
const closes = Array.from({ length: 100 * HOUR }, (_, i) =>
  i < 30 * HOUR ? 1 : i < 80 * HOUR ? 1.2 : 1.45,
);

describe('replayMoves', () => {
  it('reports each jump once, in the window with the largest change, and keeps the windows quiet', () => {
    const series = buildSeries(candlesFrom(START, closes, 100), STEP_SEC, false);
    if (!series) throw new Error('no series');
    const moves = replayMoves(series, token, settings, START, START + 100 * 3600);
    expect(moves.map((m) => [m.window, m.moveSec - START])).toEqual([
      // the first scan after the candle of the jump has ended
      ['1h', 30 * 3600 + STEP_SEC],
      ['1h', 80 * 3600 + STEP_SEC],
    ]);
  });

  it('drops a move of a pool that traded under the volume floor, as the live detector skips it', () => {
    const series = buildSeries(candlesFrom(START, closes, 1), STEP_SEC, false);
    if (!series) throw new Error('no series');
    expect(replayMoves(series, token, settings, START, START + 100 * 3600)).toEqual([]);
  });
});
