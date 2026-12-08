import { describe, expect, it } from 'vitest';
import type { Grade } from './grade-schema.ts';
import { summarize, thresholdsOf } from './summary.ts';
import { NOTED_AT, POOL } from './testing.ts';

const base = {
  token: { symbol: 'AAA', name: 'Aaa', mint: POOL },
  pool: POOL,
  notedAt: NOTED_AT,
  gradedHour: '2026-12-08T12:00:00.000Z',
  gradedAt: '2026-12-08T12:10:00.000Z',
  expected: {
    direction: 'up',
    band: 'small',
    flatPct: 0.5,
    largePct: 3,
    confirmShare: 0.6,
    minTrades: 10,
  },
  candleSec: 300,
  source: {
    provider: 'coingecko',
    url: `https://www.geckoterminal.com/solana/pools/${POOL}`,
    endpoint: '/x',
    fetchedAt: '2026-12-08T12:10:00.000Z',
  },
} as const;

const price = { candleTime: NOTED_AT, usd: 1 };
type Direction = 'up' | 'down' | 'flat';

/** A graded note that expected `expected` and saw `realized`; the hits follow from the two. */
const graded = (id: string, expected: Direction, realized: Direction, bandHit = false): Grade => ({
  ...base,
  noteId: id,
  expected: { ...base.expected, direction: expected },
  outcome: {
    status: 'graded',
    start: price,
    end: price,
    returnPct: 1,
    realizedDirection: realized,
    realizedBand: 'small',
    directionHit: expected === realized,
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
      graded('a', 'up', 'up', true),
      graded('b', 'up', 'down'),
      graded('c', 'down', 'down'),
      ungraded,
    ]);
    expect(summary).toMatchObject({ graded: 3, ungraded: 1, directionHits: 2, bandHits: 1 });
    expect(summary.directionRate).toBeCloseTo(2 / 3);
    expect(summary.period).toEqual({ from: NOTED_AT, to: '2026-12-08T12:00:00.000Z' });
  });

  it('reports flat expectations apart from up and down calls, with the always-flat baseline', () => {
    const summary = summarize([
      graded('a', 'flat', 'flat'),
      graded('b', 'flat', 'flat'),
      graded('c', 'up', 'flat'),
      graded('d', 'up', 'up'),
    ]);
    expect(summary.flat).toEqual({ graded: 2, hits: 2 });
    expect(summary.moving).toEqual({ graded: 2, hits: 1 });
    expect(summary.directionRate).toBeCloseTo(3 / 4);
    expect(summary.alwaysFlatRate).toBeCloseTo(3 / 4);
  });

  it('has no rate and no period before the first graded note', () => {
    expect(summarize([])).toMatchObject({
      graded: 0,
      directionRate: null,
      alwaysFlatRate: null,
      period: null,
    });
  });
});

describe('thresholdsOf', () => {
  it('lists each distinct set of thresholds once, as stored with the grades', () => {
    const other = {
      ...graded('b', 'up', 'up'),
      expected: { ...base.expected, flatPct: 1, direction: 'up' as const },
    };
    expect(thresholdsOf([graded('a', 'up', 'up'), graded('c', 'up', 'up'), other])).toHaveLength(2);
  });
});
