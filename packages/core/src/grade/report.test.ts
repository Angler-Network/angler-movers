import { describe, expect, it } from 'vitest';
import { baselines, gainOver } from './calls.ts';
import type { CallsGrade } from './grade-schema.ts';
import { callReport, headlineCall, liveTallies } from './report.ts';
import { callsExpectation, NOTED_AT, POOL } from './testing.ts';

describe('baselines and gain', () => {
  it('takes the majority class from the train split, and a coin flip over the classes a call chooses between', () => {
    const counts = { flat: 10, small: 60, large: 30 };
    expect(baselines('size', counts, 'small')).toEqual({ n: 100, majority: 0.6, coinFlip: 1 / 3 });
    // The train majority is not the held-out majority: the baseline calls the class the train rows chose.
    expect(baselines('size', counts, 'large').majority).toBe(0.3);
    // A flat hour is not a stated direction, so a coin flip is one of two.
    expect(baselines('direction', { continued: 4, reversed: 4, flat: 2 }, 'flat').coinFlip).toBe(
      0.5,
    );
  });

  it('counts a gain only above the better of the two baselines', () => {
    expect(gainOver(0.7, { n: 10, majority: 0.6, coinFlip: 0.5 })).toBeCloseTo(0.1);
    expect(gainOver(0.55, { n: 10, majority: 0.6, coinFlip: 0.5 })).toBeCloseTo(-0.05);
  });
});

describe('headlineCall', () => {
  it('leads with the call that gains most over its baseline, not the one with the highest rate', () => {
    const risk = callReport(
      'risk',
      { counts: { no_crash: 95, crash: 5 }, called: 100, hits: 96 },
      'no_crash',
    );
    const size = callReport(
      'size',
      { counts: { flat: 20, small: 40, large: 40 }, called: 100, hits: 60 },
      'small',
    );
    expect(risk.rate).toBeGreaterThan(size.rate ?? 0);
    expect(headlineCall([risk, size])?.kind).toBe('size');
  });

  it('reports coverage for a direction the model was not always sure of', () => {
    const direction = callReport(
      'direction',
      { counts: { continued: 30, reversed: 50, flat: 20 }, called: 25, hits: 20 },
      'reversed',
    );
    expect(direction).toMatchObject({ coverage: 0.25, rate: 0.8, majority: 0.5 });
    expect(direction.gain).toBeCloseTo(0.3);
  });

  it('has no headline and no rate when nothing was stated', () => {
    const none = callReport('risk', { counts: {}, called: 0, hits: 0 }, 'no_crash');
    expect(none).toMatchObject({ rate: null, gain: null, coverage: null });
    expect(headlineCall([none])).toBeUndefined();
  });
});

describe('liveTallies', () => {
  const grade = (
    calls: Extract<CallsGrade['outcome'], { calls: unknown }>['calls'],
  ): CallsGrade => ({
    noteId: 'n',
    token: { symbol: 'AAA', name: 'Aaa', mint: POOL },
    pool: POOL,
    notedAt: NOTED_AT,
    gradedHour: NOTED_AT,
    gradedAt: NOTED_AT,
    candleSec: 300,
    source: {
      provider: 'coingecko',
      url: `https://www.geckoterminal.com/solana/pools/${POOL}`,
      endpoint: '/x',
      fetchedAt: NOTED_AT,
    },
    outcome: {
      status: 'graded',
      start: { candleTime: NOTED_AT, usd: 1 },
      end: { candleTime: NOTED_AT, usd: 1 },
      returnPct: 0,
      maxDropPct: 0,
      calls,
    },
    format: 10,
    expected: { ...callsExpectation(), size: 'small', risk: 'no_crash', direction: 'continued' },
  });

  it('counts a direction the note called unclear among the moves, not among the calls', () => {
    const tallies = liveTallies([
      grade({
        size: { realized: 'small', hit: true },
        direction: { realized: 'continued', hit: true },
      }),
      grade({ size: { realized: 'large', hit: false }, direction: { realized: 'reversed' } }),
    ]);
    expect(tallies.size).toEqual({ counts: { small: 1, large: 1 }, called: 2, hits: 1 });
    expect(tallies.direction).toEqual({
      counts: { continued: 1, reversed: 1 },
      called: 1,
      hits: 1,
    });
    expect(tallies.risk).toEqual({ counts: {}, called: 0, hits: 0 });
  });
});
