import { describe, expect, it } from 'vitest';
import type { BacktestRow } from '../../backtest/table/row-schema.ts';
import { modelRows } from './features.ts';

const edges = { sizeFlatPct: 1, sizeLargePct: 5, crashPct: 10 };

function table(moveDirection: 'up' | 'down', label: BacktestRow['label']): BacktestRow {
  const sign = moveDirection === 'up' ? 1 : -1;
  return {
    id: `pool:${moveDirection}`,
    pool: 'So11111111111111111111111111111111111111112',
    mint: 'So11111111111111111111111111111111111111112',
    symbol: 'T',
    window: '1h',
    moveDirection,
    moveAt: '2026-12-01T00:00:00.000Z',
    asOf: {
      priceUsd: 1,
      changePct: { h1: 20 * sign, h6: null, h24: null },
      recentChangePct: { m5: 2 * sign, m15: null, m30: null },
      volumeUsd: { h1: 100, h6: 100, h24: 1000 },
      volumeUsdPrior24h: null,
      activeCandles: { h1: 6, h24: 144 },
      volatilityPct: { h1: 1, h6: null },
      fromWindowHighPct: -4,
      fromWindowLowPct: 7,
      minutesSinceWindowHigh: 10,
      minutesSinceWindowLow: 50,
      sinceOpen: false,
      poolAgeHours: 48,
    },
    today: {
      reserveUsd: 5000,
      fdvUsd: null,
      marketCapUsd: null,
      holderCount: 10,
      top10SharePct: 50,
      mintAuthoritySet: false,
      freezeAuthoritySet: null,
    },
    trades: null,
    label,
  };
}

const graded = {
  status: 'graded',
  startUsd: 1,
  endUsd: 1.1,
  returnPct: 10,
  maxDropPct: -1,
  maxRisePct: 11,
} as const;

describe('model rows', () => {
  it('signs the figures so that positive is with the move, up or down', () => {
    const { rows } = modelRows([table('up', graded), table('down', graded)], edges, {
      includeToday: false,
    });
    const [up, down] = rows;
    expect(up?.features.change).toBe(20);
    expect(down?.features.change).toBe(20);
    expect(up?.features.change5m).toBe(2);
    expect(down?.features.change5m).toBe(2);
    // An up move gives back from its high, a down move bounces from its low.
    expect(up?.features.logGivenBack).toBeCloseTo(Math.log1p(4));
    expect(down?.features.logGivenBack).toBeCloseTo(Math.log1p(7));
    expect([up?.classes.continuation, down?.classes.continuation]).toEqual([
      'continued',
      'reversed',
    ]);
  });

  it('leaves out an ungraded row and the figures of the recording day unless asked', () => {
    const ungraded = { status: 'ungraded', reason: 'end_missing' } as const;
    const plain = modelRows([table('up', graded), table('up', ungraded)], edges, {
      includeToday: false,
    });
    expect(plain.rows).toHaveLength(1);
    expect(plain.ungraded).toBe(1);
    expect(plain.names.some((n) => n.startsWith('today'))).toBe(false);
    const leaky = modelRows([table('up', graded)], edges, { includeToday: true });
    expect(leaky.names).toContain('todayTop10Share');
  });
});
