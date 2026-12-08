import type { Config } from '../config.ts';
import { mapLimit } from '../detect/concurrency.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import type { BufferState, PoolBuffer } from './buffer-file.ts';
import type { PoolRef } from './scope.ts';
import { observe, type Series, type SeriesRules } from './series.ts';
import { MS_PER_SEC } from './time.ts';
import { toTrades } from './trade.ts';

type TradeSource = Pick<CoingeckoSource, 'trades' | 'largeTrades'>;

export interface PollDeps {
  source: TradeSource;
  config: Config;
  warn: (message: string) => void;
  now: () => number;
}

export function seriesRules({ coingecko, prenews }: Config): SeriesRules {
  return {
    lookbackMs: coingecko.tradesLookbackSec * MS_PER_SEC,
    pageMax: coingecko.tradesPageMax,
    resolutionMs: MS_PER_SEC,
    spanMs: prenews.bufferSpanSec * MS_PER_SEC,
  };
}

/** One call. A failure keeps the series as it was: the hole shows in the coverage of the next poll. A trade page nobody recorded (demo mode) is skipped without a warning. */
async function fetchInto(
  previous: Series | undefined,
  deps: PollDeps,
  call: string,
  run: () => ReturnType<TradeSource['trades']>,
): Promise<Series | undefined> {
  const at = deps.now();
  try {
    const response = await run();
    return observe(
      previous,
      { trades: toTrades(response.data), at, endpoint: response.endpoint },
      seriesRules(deps.config),
    );
  } catch (error) {
    if (!isMissing(error)) {
      deps.warn(`Trade buffer: ${call} failed (${error instanceof Error ? error.name : 'error'})`);
    }
    return previous;
  }
}

async function pollPool(ref: PoolRef, previous: PoolBuffer | undefined, deps: PollDeps) {
  const { source, config } = deps;
  const [all, large] = await Promise.all([
    fetchInto(previous?.all, deps, 'trades', () => source.trades(ref.pool)),
    fetchInto(previous?.large, deps, 'large trades', () =>
      source.largeTrades(ref.pool, config.prenews.largeTradeUsd),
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
