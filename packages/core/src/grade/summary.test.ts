import { describe, expect, it } from 'vitest';
import type { Grade } from './grade-schema.ts';
import { summarize } from './summary.ts';
import { NOTED_AT, POOL } from './testing.ts';

const base = {
  token: { symbol: 'AAA', name: 'Aaa', mint: POOL },
  pool: POOL,
  notedAt: NOTED_AT,
  gradedHour: '2026-12-08T12:00:00.000Z',
  gradedAt: '2026-12-08T12:10:00.000Z',
  expected: { direction: 'up', band: 'small', flatPct: 0.5, largePct: 3 },
  candleSec: 300,
  source: {
    provider: 'coingecko',
    url: `https://www.geckoterminal.com/solana/pools/${POOL}`,
    endpoint: '/x',
    fetchedAt: '2026-12-08T12:10:00.000Z',
  },
} as const;

const price = { candleTime: NOTED_AT, usd: 1 };
const graded = (id: string, directionHit: boolean, bandHit: boolean): Grade => ({
  ...base,
  noteId: id,
  outcome: {
    status: 'graded',
    start: price,
    end: price,
    returnPct: 1,
    realizedDirection: 'up',
    realizedBand: 'small',
    directionHit,
    bandHit,
  },
});

describe('summarize', () => {
  it('counts hits over graded notes only and leaves ungraded ones out of the rate', () => {
    const ungraded: Grade = {
      ...base,
      noteId: 'u',
      outcome: { status: 'ungraded', reason: 'end_missing' },
    };
    const summary = summarize([
      graded('a', true, true),
      graded('b', true, false),
      graded('c', false, false),
      ungraded,
    ]);
    expect(summary).toMatchObject({ graded: 3, ungraded: 1, directionHits: 2, bandHits: 1 });
    expect(summary.directionRate).toBeCloseTo(2 / 3);
    expect(summary.period).toEqual({ from: NOTED_AT, to: '2026-12-08T12:00:00.000Z' });
  });

  it('has no rate and no period before the first graded note', () => {
    expect(summarize([])).toMatchObject({ graded: 0, directionRate: null, period: null });
  });
});
