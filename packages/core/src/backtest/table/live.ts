import type { Config } from '../../config/config.ts';
import type { Move } from '../../data-model.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { MS_PER_SEC, SEC_PER_DAY } from '../../util/time.ts';
import { buildSeries } from '../replay/series.ts';
import { featuresAt } from './features.ts';

/** Candles read beyond the two days the features look back over, so the partly closed newest one never cuts the span. */
const MARGIN_SLOTS = 3;
/** The prior-day volume reaches two days back. */
export const LOOKBACK_SEC = 2 * SEC_PER_DAY;

/** Candles one read holds: the two days the features look back over, and the margin. */
export function featureCandleLimit({
  backtest,
  grade,
}: Pick<Config, 'backtest' | 'grade'>): number {
  return Math.min(backtest.candlesPerCall, LOOKBACK_SEC / grade.candleSec + MARGIN_SLOTS);
}

export interface LiveMove {
  pool: string;
  window: Move['window'];
  /** The moment of the note: every feature is computed from what had happened by then. */
  at: Date;
  /** `pool_created_at` of the pool, from the pool data the note already holds. */
  createdAt: string | null;
}

/**
 * The `asOf` and `trades` features of a move that is happening now, from live 5-minute candles and the
 * recent trades of its pool: the same fields as a row of the backtest table, computed by the same
 * function (`featuresAt`) that the recorder calls. The trades are null when the route cannot be read or
 * holds too few trades before `at`, never guessed. Undefined when the pool has no candle.
 */
export async function liveFeatures(
  source: Pick<CoingeckoSource, 'ohlcv' | 'trades'>,
  config: Config,
  { pool, window, at, createdAt }: LiveMove,
) {
  const { candleSec, candleMinutes } = config.grade;
  const limit = featureCandleLimit(config);
  const atSec = Math.floor(at.getTime() / MS_PER_SEC);
  const candles = (
    await source.ohlcv(pool, {
      timeframe: 'minute',
      aggregate: candleMinutes,
      limit,
      beforeTimestamp: atSec,
    })
  ).data.data.attributes.ohlcv_list;
  const series = buildSeries(candles, candleSec, candles.length < limit);
  if (!series) return undefined;
  const trades = await source.trades(pool, { fresh: true }).then(
    (response) => response.data,
    () => undefined,
  );
  return featuresAt({
    series,
    atSec,
    windowSec: config.detector.windowsSec[window],
    createdAt,
    minTrades: config.backtest.minTrades,
    trades,
  });
}
