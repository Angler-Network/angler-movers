import type { Config } from '../../config/config.ts';
import { type CoingeckoSource, isMissing } from '../../sources/coingecko/index.ts';
import { mapLimit } from '../../util/concurrency.ts';
import { errorName } from '../../util/error-name.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import { observe, type Series, type SeriesRules } from '../analysis/series.ts';
import { type Trade, toTrades } from '../analysis/trade.ts';
import type { BufferState, PoolBuffer } from './buffer-file.ts';
import type { PoolRef } from './scope.ts';

type TradeSource = Pick<CoingeckoSource, 'trades' | 'largeTrades'>;

export interface PollDeps {
  source: TradeSource;
  config: Config;
  warn: (message: string) => void;
  now: () => number;
  /** Keep every trade a response holds. The span limits what the rolling buffer stores, not what one read may use. */
  keepAll?: boolean;
}

export function seriesRules({ coingecko, prenews }: Config): SeriesRules {
  return {
    lookbackMs: coingecko.tradesLookbackSec * MS_PER_SEC,
    pageMax: coingecko.tradesPageMax,
    resolutionMs: MS_PER_SEC,
    spanMs: prenews.bufferSpanSec * MS_PER_SEC,
  };
}

const FRESH = { fresh: true } as const;

/**
 * What a poll may claim to cover. Live: up to just before the call, less the index lag, because the
 * route can trail the chain. Demo: a recorded file has no fetch time, so it is read up to its newest
 * trade and keeps every trade it holds, but `fetchInto` gives it no range at all: a recording never
 * proves a window was complete.
 */
function observation(trades: readonly Trade[], startedAt: number, deps: PollDeps) {
  const rules = seriesRules(deps.config);
  const keep = deps.keepAll ? Number.POSITIVE_INFINITY : undefined;
  if (!deps.config.demoMode) {
    return {
      at: startedAt - deps.config.prenews.indexLagSec * MS_PER_SEC,
      rules: { ...rules, spanMs: keep ?? rules.spanMs },
    };
  }
  const newest = trades.reduce((max, trade) => Math.max(max, trade.at), -Infinity);
  return { at: newest, rules: { ...rules, spanMs: keep ?? rules.lookbackMs } };
}

/** One call. A failure keeps the series as it was: the hole shows in the coverage of the next poll. A trade page nobody recorded (demo mode) is skipped without a warning. */
async function fetchInto(
  previous: Series | undefined,
  deps: PollDeps,
  call: string,
  run: () => ReturnType<TradeSource['trades']>,
): Promise<Series | undefined> {
  const startedAt = deps.now();
  try {
    const response = await run();
    const trades = toTrades(response.data);
    if (deps.config.demoMode && trades.length === 0) return previous;
    const { at, rules } = observation(trades, startedAt, deps);
    const series = observe(previous, { trades, at, endpoint: response.endpoint }, rules);
    return deps.config.demoMode ? { ...series, from: series.to } : series;
  } catch (error) {
    if (!isMissing(error)) {
      deps.warn(`Trade buffer: ${call} failed (${errorName(error)})`);
    }
    return previous;
  }
}

async function pollPool(ref: PoolRef, previous: PoolBuffer | undefined, deps: PollDeps) {
  const { source, config } = deps;
  const [all, large] = await Promise.all([
    fetchInto(previous?.all, deps, 'trades', () => source.trades(ref.pool, FRESH)),
    fetchInto(previous?.large, deps, 'large trades', () =>
      source.largeTrades(ref.pool, config.prenews.largeTradeUsd, FRESH),
    ),
  ]);
  const next: PoolBuffer = { mint: ref.mint, ...(all && { all }), ...(large && { large }) };
  return next;
}

const lastPollOf = (buffer: PoolBuffer) => Math.max(buffer.all?.to ?? 0, buffer.large?.to ?? 0);

/**
 * Reads the trades of every pool in scope and returns the new buffer. A pool that left the scope
 * stays until its data is older than the span, so a failed scope lookup does not empty the buffer.
 */
export async function pollOnce(
  state: BufferState,
  scope: readonly PoolRef[],
  deps: PollDeps,
): Promise<BufferState> {
  const { pollConcurrency } = deps.config.prenews;
  const oldest = deps.now() - seriesRules(deps.config).spanMs;
  const polled = await mapLimit(scope, pollConcurrency, async (ref) => [
    ref.pool,
    await pollPool(ref, state.pools[ref.pool], deps),
  ]);
  const kept = Object.entries(state.pools).filter(([, buffer]) => lastPollOf(buffer) >= oldest);
  return { pools: { ...Object.fromEntries(kept), ...Object.fromEntries(polled) } };
}
