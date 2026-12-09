import { describe, expect, it } from 'vitest';
import type { BacktestRow } from './row-schema.ts';
import { splitByTime } from './split.ts';

const row = (hour: number): BacktestRow =>
  ({
    id: String(hour),
    moveAt: new Date(Date.UTC(2026, 11, 1, hour)).toISOString(),
  }) as BacktestRow;

describe('splitByTime', () => {
  it('cuts by time and drops the train rows whose label hour runs into the test period', () => {
    const rows = Array.from({ length: 10 }, (_, i) => row(i * 2));
    const split = splitByTime(rows, 0.6, 3_600 * 3);
    // cut at row 6 (hour 12); a train row at hour 10 ends its label at 13, hour 8 at 11.
    expect(split?.testStart).toBe(rows[6]?.moveAt);
    expect(split?.train.map((r) => r.id)).toEqual(['0', '2', '4', '6', '8']);
    expect(split?.test.map((r) => r.id)).toEqual(['12', '14', '16', '18']);
  });
});
