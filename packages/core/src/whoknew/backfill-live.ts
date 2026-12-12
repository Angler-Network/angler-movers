import { type NewsLog, newsEventReader } from '../arrival/index.ts';
import { type Config, ConfigError } from '../config.ts';
import { fromApiItem } from '../sources/angler/index.ts';
import { fetchNewsPage } from '../sources/angler/live.ts';
import { countCalls, createCoingeckoSource, liveTransport } from '../sources/coingecko/index.ts';
import { createAnalyzer } from './analyzer.ts';
import { type BackfillResult, backfillWhoKnew } from './backfill.ts';
import { createWhoKnewStore } from './store.ts';

/** The answers of `read`, by its argument, kept for the run. A failure is not kept. */
function once<A extends string, R>(read: (arg: A) => Promise<R>): (arg: A) => Promise<R> {
  const answers = new Map<A, Promise<R>>();
  return (arg) => {
    const known = answers.get(arg);
    if (known) return known;
    const next = read(arg).catch((error: unknown) => {
      answers.delete(arg);
      throw error;
    });
    answers.set(arg, next);
    return next;
  };
}

export interface BackfillOptions {
  /** Days of news to read; `WHOKNEW_BACKFILL_DAYS` when absent. */
  days?: number | undefined;
  /** CoinGecko calls after which the run stops; `WHOKNEW_BACKFILL_MAX_CALLS` when absent. */
  maxCalls?: number | undefined;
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
    search: once(live.search),
    coin: once(live.coin),
    tokenPools: once(live.tokenPools),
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
        store: createWhoKnewStore(config, warn),
        log,
        now: Date.now,
      },
      { days, maxCalls },
    ),
  );
}
