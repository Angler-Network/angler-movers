import { describe, expect, it } from 'vitest';
import { NOTE_FORMATS } from '../../store/format.ts';
import { NOTED_AT, POOL } from '../../testing/grade.ts';
import type { MomentumGrade } from '../schema/grade-schema.ts';
import { summarize } from './summary.ts';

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
  format: NOTE_FORMATS.move,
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
const graded = (
  id: string,
  expected: Direction,
  realized: Direction,
  bandHit = false,
): MomentumGrade => ({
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
    const ungraded: MomentumGrade = {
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
    expect(summary).toMatchObject({ graded: 3, ungraded: 1, bandHits: 1 });
    expect(summary.movingRate).toBeCloseTo(2 / 3);
    expect(summary.period).toEqual({ from: NOTED_AT, to: '2026-12-08T12:00:00.000Z' });
  });

  it('leads with the up and down calls: flat calls stay out of the rate, and the baseline covers the same notes', () => {
    const summary = summarize([
      graded('a', 'flat', 'flat'),
      graded('b', 'flat', 'flat'),
      graded('c', 'up', 'flat'),
      graded('d', 'up', 'up'),
    ]);
    expect(summary.flat).toEqual({ graded: 2, hits: 2 });
    expect(summary.moving).toEqual({ graded: 2, hits: 1 });
    expect(summary.movingRate).toBeCloseTo(1 / 2);
    expect(summary.alwaysFlatRate).toBeCloseTo(1 / 2);
  });

  it('has no rate and no period before the first graded note', () => {
    expect(summarize([])).toMatchObject({
      graded: 0,
      movingRate: null,
      alwaysFlatRate: null,
      period: null,
    });
  });
});
