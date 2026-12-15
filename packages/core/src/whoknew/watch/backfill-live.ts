import { type NewsLog, newsEventReader } from '../../arrival/index.ts';
import { type Config, ConfigError } from '../../config/config.ts';
import { fromApiItem } from '../../sources/angler/index.ts';
import { fetchNewsPage } from '../../sources/angler/live.ts';
import { countCalls, createCoingeckoSource, liveTransport } from '../../sources/coingecko/index.ts';
import { once } from '../../util/once.ts';
import { createAnalyzer } from '../analysis/analyzer.ts';
import { createWhoKnewStore, type WhoKnewStore } from '../note-store.ts';
import { type BackfillResult, backfillWhoKnew } from './backfill.ts';

/** The store, calling `onNote` after each save. */
function withHook(store: WhoKnewStore, onNote: (() => Promise<void>) | undefined): WhoKnewStore {
  if (!onNote) return store;
  return {
    ...store,
    save: async (note) => {
      await store.save(note);
      await onNote();
    },
  };
}

export interface BackfillOptions {
  /** Days of news to read; `WHOKNEW_BACKFILL_DAYS` when absent. */
  days?: number | undefined;
  /** CoinGecko calls after which the run stops; `WHOKNEW_BACKFILL_MAX_CALLS` when absent. */
  maxCalls?: number | undefined;
  /** Stops the run between two news items. */
  signal?: AbortSignal | undefined;
  /** Called after each note is stored. */
  onNote?: (() => Promise<void>) | undefined;
}

/**
 * The backfill on the live APIs: every CoinGecko request goes through one counting transport, so
 * the result states the calls it cost. It needs live mode and an Angler key.
 */
export function runBackfill(
  config: Config,
  log: NewsLog,
  {
    days = config.whoKnew.backfillDays,
    maxCalls = config.whoKnew.backfillMaxCalls,
    signal,
    onNote,
  }: BackfillOptions = {},
): Promise<BackfillResult> {
  if (config.demoMode) throw new ConfigError('The backfill reads live data: set DEMO_MODE=false');
  const { apiKey, baseUrl, newsLimit, retryDelayMs } = config.angler;
  if (!apiKey) throw new ConfigError('ANGLER_API_KEY is empty: the backfill reads the Angler news');
  const counter = countCalls(liveTransport(config));
  const live = createCoingeckoSource(config, counter.transport);
  // The same coin and the same token's pools come up for each of its news items: ask once per run.
  const source = {
    ...live,
    search: once(live.search, (symbol) => symbol),
    coin: once(live.coin, (id) => id),
    tokenPools: once(live.tokenPools, (mint, options) => `${mint}:${options?.withToken === true}`),
  };
  // One line for each kind of failure: the same refusal comes back for every note of a run.
  const printed = new Set<string>();
  const warn = (message: string) => {
    if (printed.has(message)) return;
    printed.add(message);
    log.warn(message);
  };
  return newsEventReader(config, log, source).then((readEvents) =>
    backfillWhoKnew(
      {
        config,
        source,
        calls: counter.count,
        news: (symbol, from, to) =>
          fetchNewsPage(
            { baseUrl, apiKey, newsLimit, timeoutMs: config.httpTimeoutMs, retryDelayMs },
            symbol,
            from,
            to,
          ),
        fromApiItem,
        readEvents,
        analyzer: createAnalyzer(config, source, warn),
        store: withHook(createWhoKnewStore(config, warn), onNote),
        log,
        now: Date.now,
      },
      { days, maxCalls, signal },
    ),
  );
}
