import type { Candle } from '../grade/grading/grade.ts';

export const STEP_SEC = 300;

/** Candles from `startSec`, one for each close; a `null` close is a gap (no candle). */
export function candlesFrom(
  startSec: number,
  closes: readonly (number | null)[],
  volume = 100,
): Candle[] {
  return closes.flatMap((close, i): Candle[] => {
    if (close === null) return [];
    const open = i === 0 ? close : (closes.slice(0, i).findLast((c) => c !== null) ?? close);
    return [
      [startSec + i * STEP_SEC, open, Math.max(open, close), Math.min(open, close), close, volume],
    ];
  });
}
