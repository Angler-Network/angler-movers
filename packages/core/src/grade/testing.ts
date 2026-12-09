import { loadConfig } from '../config.ts';
import type { Evidence } from '../model.ts';
import type { Expectation, ThreeCalls } from './expectation-schema.ts';
import type { Candle, GradeSettings } from './grade.ts';

export const POOL = '6qUUCwD9fyRafora8XVmdApQBxCkbUiZTMkcYD47rWsS';
export const NOTED_AT = '2026-12-08T11:00:00.000Z';
export const NOTED_SEC = Date.parse(NOTED_AT) / 1000;

export const config = loadConfig({});
export const settings: GradeSettings = config.grade;
export const { candleSec } = settings;

type FirstRule = Extract<Expectation, { rule: 'momentum_flow' }>;

export function expectation(overrides: Partial<FirstRule> = {}): FirstRule {
  return {
    rule: 'momentum_flow',
    direction: 'up',
    band: 'small',
    at: NOTED_AT,
    pool: POOL,
    inputs: { changePct: 12, windowHours: 6, buys: 15, sells: 5, buyShare: 0.75, expectedPct: 2 },
    evidence: ['e4', 'e8', 'e9'],
    thresholds: { flatPct: 0.5, largePct: 3, confirmShare: 0.6, minTrades: 10 },
    ...overrides,
  };
}

/** A note that states the three calls: a large rise that goes on, no crash, a large move. */
export function callsExpectation(overrides: Partial<ThreeCalls> = {}): ThreeCalls {
  const driver = {
    feature: 'flowImbalance',
    contribution: 1,
    evidence: ['e8', 'e9'],
    phrase: '{e8} buys against {e9} sells',
  };
  return {
    rule: 'three_calls',
    at: NOTED_AT,
    pool: POOL,
    model: 'test-model',
    moveDirection: 'up',
    edges: { flatPct: 0.5, largePct: 3, crashPct: 10 },
    size: { predicted: 'large', confidence: 0.7, drivers: [driver] },
    risk: { predicted: 'no_crash', confidence: 0.9, drivers: [] },
    direction: { call: 'continued', confidence: 0.8, drivers: [driver] },
    evidence: ['e4', 'e8', 'e9'],
    ...overrides,
  };
}

/** A candle that opens `offsetSec` after the note and closes at `close`. */
export function candle(offsetSec: number, close: number): Candle {
  return [NOTED_SEC + offsetSec, close, close, close, close, 1];
}

/** Candles that end exactly at the note time and at the end of its hour, with the given closes. */
export function around(startClose: number, endClose: number): Candle[] {
  const { delaySec } = settings;
  return [candle(-candleSec, startClose), candle(delaySec - candleSec, endClose)];
}

const SOURCE = {
  provider: 'coingecko' as const,
  url: `https://www.geckoterminal.com/solana/pools/${POOL}`,
  endpoint: '/onchain/networks/solana/pools/x',
  fetchedAt: NOTED_AT,
};

export function evidenceItem(
  id: string,
  kind: Evidence['kind'],
  label: string,
  value: number,
  unit: Evidence['unit'],
  url = SOURCE.url,
): Evidence {
  return { id, kind, label, value, unit, source: { ...SOURCE, url } };
}
