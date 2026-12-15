import { loadConfig } from '../config/config.ts';
import type { Evidence, Move } from '../data-model.ts';
import type { Candle, GradeSettings } from '../grade/grading/grade.ts';
import type { Expectation, ThreeCalls } from '../grade/schema/expectation-schema.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';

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

export const MOVE: Move = {
  token: { symbol: 'AAA', name: 'Aaa', mint: POOL },
  trigger: 'gainers_losers',
  changePct: 40,
  window: '6h',
  detectedAt: NOTED_AT,
};

/** A random walk of 5-minute candles with gaps, from three days before the note to a day after it. */
function walk(): Candle[] {
  let state = 7;
  const random = () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
  const from = NOTED_SEC - 3 * 86_400;
  const slots = (4 * 86_400) / candleSec;
  let price = 1;
  const candles: Candle[] = [];
  for (let i = 0; i < slots; i++) {
    const open = price;
    price *= 1 + (random() - 0.5) * 0.06;
    if (random() < 0.15) continue;
    const high = Math.max(open, price) * 1.01;
    const low = Math.min(open, price) * 0.99;
    candles.push([from + i * candleSec, open, high, low, price, 100 + random() * 400]);
  }
  return candles;
}

/**
 * The CoinGecko routes the calls read, over one pool: its candles as the route serves them (the
 * newest that opened before `beforeTimestamp`, newest first) and a trades route that fails, as it does
 * for a move the route no longer reaches.
 */
export function walkingSource(): Pick<
  CoingeckoSource,
  'ohlcv' | 'trades' | 'tokenPools' | 'poolPageUrl'
> {
  const candles = walk();
  return {
    poolPageUrl: (pool) => `https://www.geckoterminal.com/solana/pools/${pool}`,
    ohlcv: async (_pool, { limit, beforeTimestamp }) =>
      ({
        data: {
          data: {
            attributes: {
              ohlcv_list: candles
                .filter((c) => c[0] < (beforeTimestamp ?? Number.POSITIVE_INFINITY))
                .sort((a, b) => b[0] - a[0])
                .slice(0, limit),
            },
          },
        },
        endpoint: '/ohlcv',
        pageUrl: '',
        fixture: `ohlcv/${POOL}.minute.5.json`,
      }) as Awaited<ReturnType<CoingeckoSource['ohlcv']>>,
    trades: async () => {
      throw new Error('no trades');
    },
    tokenPools: async () =>
      ({
        data: {
          data: [{ attributes: { address: POOL, pool_created_at: '2026-11-01T00:00:00.000Z' } }],
        },
      }) as unknown as Awaited<ReturnType<CoingeckoSource['tokenPools']>>,
  };
}

/** The evidence a move of the pool holds: the price change, from the page of the pool. */
export const moveEvidence = (): Evidence[] => [
  evidenceItem('e1', 'price_change', 'Price change of the top pool over the window', 40, 'pct'),
];
