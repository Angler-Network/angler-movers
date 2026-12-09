import { describe, expect, it } from 'vitest';
import { callSpecs } from './features.ts';
import { learnFilter, rugSigns } from './filter.ts';
import { fitLogistic, probability } from './logistic.ts';
import type { Scored } from './pipeline.ts';
import { rate } from './report.ts';
import type { ModelRow } from './row.ts';
import { forwardFolds } from './split.ts';
import { chooseThreshold } from './threshold.ts';
import { type TrainSettings, trainAndEvaluate } from './train.ts';

const MINUTE_MS = 60_000;
const START = Date.parse('2026-12-01T00:00:00Z');

/** A seeded generator: the tests must give the same rows every run. */
function random(seed: number) {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 2 ** 32;
  };
}

type Continuation = ModelRow['classes']['continuation'];

const row = (i: number, continuation: Continuation, features: Record<string, number> = {}) => ({
  id: String(i),
  at: new Date(START + i * MINUTE_MS).toISOString(),
  features: { moveUp: 1, ...features } as Record<string, number>,
  classes: {
    size: continuation === 'flat' ? ('flat' as const) : ('small' as const),
    risk: 'no_crash' as const,
    continuation,
  },
});

/** Informative: a large `signal` makes the move go on (positive) or turn (negative) 95% of the time. Otherwise the classes ignore every feature. */
function market(n: number, seed: number, informative: boolean): ModelRow[] {
  const next = random(seed);
  return Array.from({ length: n }, (_, i) => {
    const signal = next() * 4 - 2;
    const coin = next() < 0.5 ? 'continued' : 'reversed';
    const strong = informative && Math.abs(signal) > 1 && next() < 0.95;
    const continuation = strong
      ? signal > 0
        ? 'continued'
        : 'reversed'
      : next() < 0.5
        ? 'flat'
        : coin;
    return row(i, continuation, { signal, noise: next() });
  });
}

const settings: TrainSettings = {
  filterSpecs: [],
  filter: { quantiles: [0.9], maxContinuedShare: 0.3, minRows: 20 },
  fit: { maxIterations: 50, tolerance: 1e-6 },
  lambdas: [1, 10],
  folds: 4,
  embargoMs: 60 * MINUTE_MS,
  targetPrecision: 0.9,
  minCalls: 30,
  coverages: [0.2, 0.4],
  ciZ: 1.96,
};
/** The earlier 70% and the later 30%; the real split is `splitByTime` of the table. */
const chronological = (rows: ModelRow[]) => ({
  train: rows.slice(0, 2100),
  test: rows.slice(2100),
});
const specs = callSpecs(['signal', 'noise']);

describe('folds inside the train rows', () => {
  const rows = Array.from({ length: 100 }, (_, i) => row(i, 'flat'));

  it('never fits a fold on a row at or after the rows it tests', () => {
    for (const { fit, test } of forwardFolds(rows, 4, 5 * MINUTE_MS)) {
      const firstTest = Math.min(...test.map((r) => Date.parse(r.at)));
      expect(Math.max(...fit.map((r) => Date.parse(r.at)))).toBeLessThanOrEqual(
        firstTest - 5 * MINUTE_MS,
      );
    }
  });
});

describe('confidence threshold', () => {
  const scored = (confidence: number, hit: boolean): Scored => ({
    label: hit ? 'continued' : 'reversed',
    scores: { continued: confidence, reversed: 0 },
    predicted: 'continued',
    confidence,
    blocked: false,
  });
  // Ten calls at 0.9 or more (all hits), then ten at 0.6 (half hits).
  const outOfFold = [
    ...Array.from({ length: 10 }, (_, i) => scored(0.9 + i / 1000, true)),
    ...Array.from({ length: 10 }, (_, i) => scored(0.6, i % 2 === 0)),
  ];

  it.each([
    { name: 'the lowest confidence that holds the target', min: 5, target: 0.9, at: 0.9 },
    { name: 'no threshold when the target is out of reach', min: 15, target: 0.99, at: null },
    { name: 'no threshold when too few calls exist', min: 50, target: 0.9, at: null },
  ])('takes $name', ({ min, target, at }) => {
    expect(chooseThreshold(outOfFold, { targetPrecision: target, minCalls: min })).toBe(at);
  });
});

describe('reported rate', () => {
  it('is an interval that does not claim 90% from 10 calls', () => {
    const { low, high } = rate(9, 10, 1.96);
    expect(low).toBeCloseTo(0.596, 2);
    expect(high).toBeCloseTo(0.982, 2);
  });
});

describe('logistic regression', () => {
  it('learns the side of a feature and keeps a class with no signal at its rate', () => {
    const x = Array.from({ length: 40 }, (_, i) => [i < 20 ? -1 : 1]);
    const y = x.map((v) => (v[0] ?? 0) > 0);
    const model = fitLogistic(x, y, 1, { maxIterations: 50, tolerance: 1e-8 });
    expect(probability(model, [1])).toBeGreaterThan(0.8);
    expect(probability(model, [-1])).toBeLessThan(0.2);
    const never = fitLogistic(
      x,
      y.map(() => false),
      1,
      { maxIterations: 50, tolerance: 1e-8 },
    );
    expect(probability(never, [1])).toBeLessThan(0.02);
  });
});

describe('rug and exhaustion filter', () => {
  const pumps = [
    ...Array.from({ length: 60 }, (_, i) => row(i, 'continued', { pump: i % 10 })),
    ...Array.from({ length: 40 }, (_, i) =>
      row(100 + i, i % 5 === 0 ? 'continued' : 'reversed', { pump: 50 + i }),
    ),
  ];
  const filterSettings = { quantiles: [0.5, 0.7, 0.9], maxContinuedShare: 0.3, minRows: 20 };

  it('cuts where the up moves turn, and nowhere a feature shows no reversal', () => {
    const rules = learnFilter(
      pumps,
      [
        { feature: 'pump', side: 'above' },
        { feature: 'quiet', side: 'above' },
      ],
      filterSettings,
    );
    expect(rules.map((r) => r.feature)).toEqual(['pump']);
    const dried = learnFilter(
      pumps.map((r) => ({
        ...r,
        features: { ...r.features, volume: 100 - (r.features.pump ?? 0) },
      })),
      [{ feature: 'volume', side: 'below' }],
      filterSettings,
    );
    expect(dried[0]?.cut).toBeLessThan(50);
    expect(rugSigns(rules, row(0, 'continued', { pump: 70 }))).toBe(true);
    expect(rugSigns(rules, row(0, 'continued', { pump: 3 }))).toBe(false);
    expect(rugSigns(rules, row(0, 'continued'))).toBe(false);
  });
});

describe('train and evaluate', () => {
  it('states a direction at high precision on held-out rows when the features carry the signal', () => {
    const trained = trainAndEvaluate(chronological(market(3000, 7, true)), specs, settings);
    const { report } = trained.continuation;
    expect(trained.continuation.threshold).not.toBeNull();
    expect(report.rate?.rate).toBeGreaterThan(0.85);
    expect(report.coverage).toBeGreaterThan(0.1);
    expect(report.gainLow).toBeGreaterThan(0);
  });

  it('shows no gain over its baselines on held-out rows when the features carry nothing', () => {
    const trained = trainAndEvaluate(chronological(market(3000, 11, false)), specs, settings);
    for (const point of trained.continuation.report.atCoverage) {
      expect(point.rate?.rate ?? 0).toBeLessThan(0.7);
    }
    for (const call of [trained.size.report, trained.risk.report]) {
      expect(call.gainLow ?? 0).toBeLessThanOrEqual(0);
    }
  });
});
