import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { callsExpectation, NOTED_AT, POOL } from '../../testing/grade.ts';
import { baselines, gainOver } from '../schema/calls.ts';
import type { CallsGrade } from '../schema/grade-schema.ts';
import { callReport, headlineCall, heldOutReports, liveTallies, trackRecord } from './report.ts';

const result = (
  rows: number,
  classShare: Record<string, number>,
  hits: number | null,
  majority: string,
) => ({
  rows,
  classShare,
  rate: hits === null ? null : { hits, n: rows, rate: hits / rows, low: 0.5, high: 0.6 },
  majority: { class: majority, rate: classShare[majority] ?? 0 },
});

/** The held-out test of 9 December 2026 (989 moves): the class that was most common in train is not the one in test. */
const results = {
  edges: { sizeFlatPct: 2.87, sizeLargePct: 10, crashPct: 28.79 },
  train: { from: '2026-10-25T09:15:00.000Z' },
  test: {
    rows: 989,
    from: '2026-12-01T11:45:00.000Z',
    to: '2026-12-09T08:05:00.000Z',
    distinctDays: 9,
  },
  asOf: {
    size: result(989, { flat: 0.2376, small: 0.2993, large: 0.4631 }, 570, 'small'),
    risk: result(989, { no_crash: 0.8504, crash: 0.1496 }, 876, 'no_crash'),
    continuation: {
      ...result(989, { flat: 0.2376, reversed: 0.3862, continued: 0.3761 }, null, 'reversed'),
      threshold: null,
    },
  },
};

describe('the held-out reports', () => {
  const [size, risk, direction] = heldOutReports(results);

  it('measures a call against the stricter of the train majority, the held-out majority and a coin flip', () => {
    expect(size?.trainMajority).toBeCloseTo(0.2993, 3);
    expect(size?.heldOutMajority).toBeCloseTo(0.4631, 3);
    expect(size?.majority).toBeCloseTo(0.4631, 3);
    // 57.6% is 28 points over the train majority, but only 11 over always calling "large".
    expect(size?.rate).toBeCloseTo(0.5763, 3);
    expect(size?.gain).toBeCloseTo(0.1132, 3);
    expect(risk?.gain).toBeCloseTo(0.0354, 3);
    expect(risk?.interval).toEqual({ low: 0.5, high: 0.6 });
  });

  it('leads with the call of the largest gain, and has no rate for a direction that was never stated', () => {
    expect(headlineCall([size, risk, direction].flatMap((r) => (r ? [r] : [])))?.kind).toBe('size');
    expect(direction).toMatchObject({ rate: null, gain: null, coverage: 0, coinFlip: 0.5 });
  });
});

describe('the committed results file', () => {
  it('stores the gain the page shows, against the highest of the three baselines', () => {
    const { grade } = loadConfig({});
    const stored = JSON.parse(
      readFileSync(new URL('../../../../../backtest/results.json', import.meta.url), 'utf8'),
    ).asOf;
    const [size, risk] = heldOutReports(grade.results);
    expect(stored.size.gain).toBeCloseTo(size?.gain ?? Number.NaN, 6);
    expect(stored.risk.gain).toBeCloseTo(risk?.gain ?? Number.NaN, 6);
  });
});

describe('baselines and gain', () => {
  it('takes the train majority class and the held-out one, and a coin flip over the classes a call chooses between', () => {
    const counts = { flat: 10, small: 60, large: 30 };
    expect(baselines('size', counts, 'large')).toMatchObject({
      trainMajority: 0.3,
      heldOutMajority: 0.6,
      majority: 0.6,
    });
    // A flat hour is not a stated direction, so a coin flip is one of two.
    expect(baselines('direction', { continued: 4, reversed: 4, flat: 2 }, 'flat').coinFlip).toBe(
      0.5,
    );
  });

  it('counts a gain only above the best baseline', () => {
    const base = { n: 10, trainMajority: 0.3, heldOutMajority: 0.6, majority: 0.6, coinFlip: 0.5 };
    expect(gainOver(0.7, base)).toBeCloseTo(0.1);
    expect(gainOver(0.55, base)).toBeCloseTo(-0.05);
  });
});

describe('callReport', () => {
  it('leads with the call that gains most, not the one with the highest rate', () => {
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

  it('has no headline and no rate when nothing was stated', () => {
    const none = callReport('risk', { counts: {}, called: 0, hits: 0 }, 'no_crash');
    expect(none).toMatchObject({ rate: null, gain: null, coverage: null });
    expect(headlineCall([none])).toBeUndefined();
  });
});

/** A graded note that stated the three calls, with what each call turned out to be. */
const grade = (calls: Extract<CallsGrade['outcome'], { calls: unknown }>['calls']): CallsGrade => ({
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

describe('liveTallies', () => {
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

describe('trackRecord', () => {
  const MIN_RATED = 10;
  /** A live note whose size and risk calls were both right or both wrong, and whose direction was unclear. */
  const note = (hit: boolean) =>
    grade({
      size: { realized: 'large', hit },
      risk: { realized: 'no_crash', hit },
      direction: { realized: 'continued' },
    });
  const notes = (hits: number, misses: number) => [
    ...Array.from({ length: hits }, () => note(true)),
    ...Array.from({ length: misses }, () => note(false)),
  ];

  it('pairs the held-out rate and the live rate of each published call, each with its count and its own baseline', () => {
    const record = trackRecord(results, notes(9, 3), MIN_RATED);
    expect(record.pairs.map(({ kind }) => kind)).toEqual(['size', 'risk']);
    const [size, risk] = record.pairs;
    expect(size?.heldOut.sample).toBe(989);
    expect(size?.heldOut.rated?.rate).toBeCloseTo(570 / 989, 6);
    // Always calling "large", the most common class of the held-out moves.
    expect(size?.heldOut.rated?.baseline).toBeCloseTo(0.4631, 3);
    expect(size?.heldOut.rated?.gain).toBeGreaterThan(0);
    // 9 of 12 graded notes right; every live hour was large and had no crash, so always calling that scores 100%.
    expect(size?.live).toEqual({ sample: 12, rated: { rate: 0.75, baseline: 1, gain: -0.25 } });
    expect(risk?.heldOut.rated?.baseline).toBeCloseTo(0.8504, 3);
    expect(risk?.live.rated).toEqual({ rate: 0.75, baseline: 1, gain: -0.25 });
  });

  it('keeps a live sample under the minimum next to the held-out rate, with its count and no rate', () => {
    // An ungraded note (here a price jump) never counts in the sample or the rate.
    const jumped: CallsGrade = {
      ...note(true),
      outcome: { status: 'ungraded', reason: 'price_jump' },
    };
    const [size, risk] = trackRecord(results, [...notes(2, 2), jumped], MIN_RATED).pairs;
    expect(size?.heldOut.rated).not.toBeNull();
    expect(size?.live).toEqual({ sample: 4, rated: null });
    expect(risk?.live).toEqual({ sample: 4, rated: null });
    expect(trackRecord(results, [], MIN_RATED).pairs[0]?.live).toEqual({ sample: 0, rated: null });
  });

  it('does not publish a direction the model never stated, and says on how many held-out moves', () => {
    const record = trackRecord(results, notes(9, 3), MIN_RATED);
    expect(record.pairs.some(({ kind }) => kind === 'direction')).toBe(false);
    expect(record.directionWithheld).toEqual({ moves: 989, stated: 0 });
  });

  it('publishes the direction beside the others once the model states one', () => {
    const stated = {
      ...results,
      asOf: {
        ...results.asOf,
        continuation: {
          ...result(989, { flat: 0.2376, reversed: 0.3862, continued: 0.3761 }, 120, 'reversed'),
          rate: { hits: 120, n: 200, rate: 0.6, low: 0.53, high: 0.67 },
          threshold: 0.6,
        },
      },
    };
    const record = trackRecord(stated, notes(9, 3), MIN_RATED);
    expect(record.directionWithheld).toBeNull();
    const direction = record.pairs.find(({ kind }) => kind === 'direction');
    expect(direction?.heldOut).toMatchObject({ sample: 200, rated: { rate: 0.6 } });
    // Every live note called the direction unclear: no stated call to rate.
    expect(direction?.live).toEqual({ sample: 0, rated: null });
  });
});
