import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Candle } from '../../grade/grading/grade.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { candlesFrom, STEP_SEC } from '../../testing/backtest.ts';
import { buildSeries } from '../replay/series.ts';
import { featuresAt } from './features.ts';
import { liveFeatures } from './live.ts';
import { buildRow } from './row.ts';

const config = loadConfig({ DEMO_MODE: 'true' });
const START = 1_800_000_000;
const POOL = '5rCf1DM8LjKTw4YqhnoLcngyZYeNnQqztScTogYHAS6';
const MINT = 'So11111111111111111111111111111111111111112';

function lcg(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1_664_525 + 1_013_904_223) % 4_294_967_296;
    return state / 4_294_967_296;
  };
}

/** A random walk with gaps and a jump near the end, so every feature has something to measure. */
function walk(slots: number, seed: number): Candle[] {
  const random = lcg(seed);
  let price = 1;
  const closes = Array.from({ length: slots }, (_, i) => {
    price *= 1 + (random() - 0.5) * 0.04 + (i === slots - 20 ? 0.3 : 0);
    return random() < 0.2 ? null : price;
  });
  return candlesFrom(START, closes, 500);
}

/** The route as CoinGecko serves it: the newest candles that opened before `beforeTimestamp`, newest first. */
function sourceOf(candles: readonly Candle[], tradeTimes: readonly number[]) {
  return {
    ohlcv: async (
      _pool: string,
      { limit, beforeTimestamp }: { limit: number; beforeTimestamp?: number },
    ) => ({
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
    }),
    trades: async () => ({
      data: {
        data: tradeTimes.map((sec, i) => ({
          attributes: {
            block_timestamp: new Date(sec * 1000).toISOString(),
            tx_hash: `tx${i}`,
            tx_from_address: `wallet${i % 7}`,
            kind: i % 3 === 0 ? ('sell' as const) : ('buy' as const),
            from_token_address: 'a',
            to_token_address: 'b',
            from_token_amount: 1,
            to_token_amount: 1,
            volume_in_usd: 10 + i,
          },
        })),
      },
    }),
  } as unknown as Pick<CoingeckoSource, 'ohlcv' | 'trades'>;
}

describe('live features', () => {
  // A pool older than the lookback, and a young one whose history starts inside the 24 hour window.
  const cases: [string, number, '6h' | '24h', boolean][] = [
    ['an old pool', 900, '6h', false],
    ['a pool younger than the window', 150, '24h', true],
  ];

  it.each(cases)(
    'are the ones of the recorder on the same candles: %s',
    async (_label, slots, window, sinceOpen) => {
      const candles = walk(slots, 11);
      const lastSec = START + (slots - 1) * STEP_SEC;
      const tradeTimes = Array.from({ length: 40 }, (_, i) => lastSec - 3_000 + i * 60);
      const source = sourceOf(candles, tradeTimes);
      const createdAt = new Date((START - 600) * 1000).toISOString();
      // On a candle edge and in the middle of a candle.
      for (const atSec of [lastSec + STEP_SEC, lastSec + 130]) {
        const live = await liveFeatures(source, config, {
          pool: POOL,
          window,
          at: new Date(atSec * 1000),
          createdAt,
        });

        const reference = featuresAt({
          series:
            buildSeries(candles, STEP_SEC, slots < 600) ??
            (() => {
              throw new Error('no series');
            })(),
          atSec,
          windowSec: config.detector.windowsSec[window],
          createdAt,
          minTrades: config.backtest.minTrades,
          trades: await source.trades(POOL).then((r) => r.data),
        });
        expect(live).toEqual(reference);
        expect(live?.asOf.sinceOpen).toBe(sinceOpen);
        expect(live?.trades?.count).toBeGreaterThan(0);
        expect(live?.asOf.volumeUsd.h24).not.toBeNull();

        // The row of the table holds the same figures: the recorder goes through the same function.
        const series = buildSeries(candles, STEP_SEC, slots < 600);
        if (!series) throw new Error('no series');
        const row = buildRow({
          pool: {
            pool: POOL,
            mint: MINT,
            symbol: 'T',
            name: 'T / SOL',
            createdAt,
            reserveUsd: null,
            fdvUsd: null,
            marketCapUsd: null,
            list: 'test',
          },
          series,
          move: { window, moveSec: atSec, changePct: 20 },
          windowsSec: config.detector.windowsSec,
          grade: config.grade,
          minTrades: config.backtest.minTrades,
          trades: {
            ...(await source.trades(POOL).then((r) => r.data)),
            fetchedAt: new Date().toISOString(),
          },
        });
        expect(row?.asOf).toEqual(live?.asOf);
        expect(row?.trades).toEqual(live?.trades);
      }
    },
  );
});
