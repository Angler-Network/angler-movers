import { ohlcvSchema, tokenInfoSchema, tradesSchema } from '../../sources/coingecko/schemas.ts';
import { mapLimit } from '../../util/concurrency.ts';
import { errorName } from '../../util/error-name.ts';
import { HttpError } from '../../util/net/http.ts';
import { replayMoves } from '../replay/replay.ts';
import { buildSeries } from '../replay/series.ts';
import { scanSettings } from '../replay/settings.ts';
import { BudgetExhaustedError } from './budget.ts';
import { candlesFileSchema, type PoolRef, universeFileSchema } from './raw.ts';
import type { Recorder } from './recorder.ts';
import { readUniverse } from './universe.ts';

const NOT_FOUND = 404;
const LOG_EVERY = 100;

/** Pages of the 5-minute candles of a pool, newest first, until the first trade of the pool or the cut of the recording. */
async function readCandles(
  { config, client, raw }: Recorder,
  pool: PoolRef,
  endSec: number,
  cutSec: number,
) {
  const { candlesPerCall } = config.backtest;
  const candles: [number, number, number, number, number, number][] = [];
  let before = endSec;
  let complete = false;
  while (!complete) {
    const page = await client.get(
      `/onchain/networks/${config.coingecko.network}/pools/${pool.pool}/ohlcv/minute`,
      {
        aggregate: config.grade.candleMinutes,
        limit: candlesPerCall,
        before_timestamp: before,
        currency: config.coingecko.vsCurrency,
      },
      ohlcvSchema,
    );
    const list = page.data.attributes.ohlcv_list;
    candles.push(...list);
    complete = list.length < candlesPerCall;
    const oldest = Math.min(...list.map((c) => c[0]));
    if (!complete && oldest <= cutSec) break;
    before = oldest;
  }
  await raw.write(`candles/${pool.pool}`, { complete, candles });
}

/** A token CoinGecko has no info for is a fact to keep, not a failure to retry on every run. */
async function readTokenInfo({ config, client, raw }: Recorder, mint: string) {
  const info = await client
    .get(`/onchain/networks/${config.coingecko.network}/tokens/${mint}/info`, {}, tokenInfoSchema)
    .catch((error: unknown) => {
      if (error instanceof HttpError && error.status === NOT_FOUND) return null;
      throw error;
    });
  await raw.write(`token-info/${mint}`, { info });
}

async function readTrades({ config, client, raw }: Recorder, pool: string) {
  const trades = await client.get(
    `/onchain/networks/${config.coingecko.network}/pools/${pool}/trades`,
    {},
    tradesSchema,
  );
  await raw.write(`trades/${pool}`, { ...trades, fetchedAt: new Date().toISOString() });
}

/** Reads each item that has no recording yet. One that fails is reported and left for the next run. */
async function readMissing(
  rec: Recorder,
  label: string,
  names: readonly string[],
  task: (name: string) => Promise<void>,
): Promise<void> {
  const todo: string[] = [];
  for (const name of names) if (!(await rec.raw.has(`${label}/${name}`))) todo.push(name);
  rec.log(`${label}: ${todo.length} to read, ${names.length - todo.length} recorded already`);
  let done = 0;
  await mapLimit(todo, rec.config.backtest.concurrency, async (name) => {
    try {
      await task(name);
    } catch (error) {
      if (error instanceof BudgetExhaustedError) throw error;
      rec.log(`${label}: skipped ${name}: ${errorName(error)}`);
    }
    if (++done % LOG_EVERY === 0)
      rec.log(`${label}: ${done}/${todo.length}, ${rec.budget.calls()} calls`);
  });
}

/**
 * Records the universe, the candles of every pool, the token info of every token with a move and the
 * trades of every pool with a move in the last day. Each step skips what is on disk, so a stopped run
 * resumes where it was. The budget stops it before the call limit.
 */
export async function record(rec: Recorder): Promise<void> {
  const { raw, config, log, budget } = rec;
  const settings = scanSettings(config, budget.recordedAt);

  let universe = (await raw.read('pools', universeFileSchema))?.pools;
  if (!universe) {
    universe = await readUniverse(config, rec.client, log);
    await raw.write('pools', { pools: universe });
  }
  const byPool = new Map(universe.map((p) => [p.pool, p]));

  await readMissing(rec, 'candles', [...byPool.keys()], (pool) =>
    readCandles(rec, byPool.get(pool) as PoolRef, settings.recordedSec, settings.cutSec),
  );

  const withMoves = await poolsWithMoves(rec, universe, settings);
  await readMissing(rec, 'token-info', [...new Set(withMoves.map((p) => p.mint))], (mint) =>
    readTokenInfo(rec, mint),
  );
  const lookbackFrom = settings.recordedSec - config.coingecko.tradesLookbackSec;
  const recent = withMoves.filter((p) => p.lastMoveSec >= lookbackFrom).map((p) => p.pool);
  await readMissing(rec, 'trades', recent, (pool) => readTrades(rec, pool));
  log(`recorded: ${budget.calls()} CoinGecko calls in total (limit ${config.backtest.maxCalls})`);
}

async function poolsWithMoves(
  { raw, config }: Recorder,
  universe: readonly PoolRef[],
  settings: ReturnType<typeof scanSettings>,
) {
  const out: { pool: string; mint: string; lastMoveSec: number }[] = [];
  for (const ref of universe) {
    const file = await raw.read(`candles/${ref.pool}`, candlesFileSchema);
    const series = file && buildSeries(file.candles, config.grade.candleSec, file.complete);
    if (!series) continue;
    const token = { symbol: ref.symbol, name: ref.name, mint: ref.mint };
    const moves = replayMoves(series, token, settings.replay, settings.fromSec, settings.toSec);
    const last = moves.at(-1);
    if (last) out.push({ pool: ref.pool, mint: ref.mint, lastMoveSec: last.moveSec });
  }
  return out;
}
