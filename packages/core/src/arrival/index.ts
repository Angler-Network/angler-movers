import { join } from 'node:path';
import { type Config, ConfigError } from '../config/config.ts';
import {
  type ArrivedNews,
  fetchNewsItem,
  fixtureNewsFeed,
  mintTicket,
} from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { isKeyRejected } from '../util/failure.ts';
import { fixturesRoot } from '../util/fixtures.ts';
import { stablecoinCategory } from '../util/stablecoin.ts';
import { MS_PER_HOUR, MS_PER_SEC } from '../util/time.ts';
import { type Activity, openActivity } from './activity.ts';
import type { NewsEvent, NewsEventHandler, NewsLog } from './event.ts';
import { backfill, runPoll, skippedLine } from './poll.ts';
import {
  createProcessor,
  type Decision,
  type NewsProcessor,
  type ProcessorDeps,
  reason,
} from './process.ts';
import { listenRealtime } from './realtime.ts';
import { openSeenStore, type SeenStore } from './seen.ts';

export {
  type Activity,
  type ActivityReport,
  NOT_ABOUT,
  NOT_SOLANA,
  openActivity,
  readActivity,
} from './activity.ts';
export { soleSubject } from './entities.ts';
export type { NewsEvent, NewsEventHandler, NewsLog } from './event.ts';
export { titleKind } from './kind.ts';
export { type NewsTitles, newsTitles, newsTitleText } from './translation.ts';

/** What decides whether a news item is an event, the same for the watcher and for an item asked for by hand. */
const rulesOf = (config: Config, source: CoingeckoSource) => ({
  source,
  network: config.coingecko.network,
  nativeCoin: config.coingecko.nativeCoin,
  stablecoin: stablecoinCategory(config.coingecko.stablecoinCategorySuffix),
  lookupConcurrency: config.detector.lookupConcurrency,
  subjectFields: config.arrival.subjectFields,
  titleRules: config.arrival.titleRules,
  duplicateWindowSec: config.arrival.duplicateWindowSec,
});

/** The processor, with each decision it makes counted for the status line. */
const counting =
  (process: NewsProcessor, activity: Activity): NewsProcessor =>
  async (news) => {
    const decisions = await process(news);
    await activity.decided(decisions);
    return decisions;
  };

export interface NewsArrival {
  /** Demo mode replays the recorded news and returns. Live mode runs until `signal` aborts. */
  run(signal: AbortSignal): Promise<void>;
}

/**
 * Turns news about coins into events about Solana tokens and hands each to `emit`, the one plug-in
 * point of the "Who knew?" analysis. Keep one instance per process: the CoinGecko source caches.
 */
export function createNewsArrival(
  config: Config,
  emit: NewsEventHandler,
  log: NewsLog,
  source: CoingeckoSource = coingeckoSource(config),
): NewsArrival {
  const { arrival } = config;
  const processor = (seen: SeenStore, detail?: ProcessorDeps['detail']): NewsProcessor =>
    createProcessor({ ...rulesOf(config, source), seen, emit, log, detail });

  async function replay(): Promise<void> {
    const process = processor(await openSeenStore(undefined, arrival.seenTtlHours, log));
    const decisions: Decision[] = [];
    for (const news of await fixtureNewsFeed(fixturesRoot(config))) {
      decisions.push(...(await process(news)));
    }
    const line = skippedLine(decisions);
    if (line) log.info(line);
  }

  async function listen(signal: AbortSignal): Promise<void> {
    const apiKey = config.angler.apiKey;
    if (!apiKey) throw new ConfigError('ANGLER_API_KEY is empty: live news arrival needs it');
    const angler = { baseUrl: config.angler.baseUrl, apiKey, timeoutMs: config.httpTimeoutMs };
    const seen = await openSeenStore(
      join(config.dataDir, arrival.seenFile),
      arrival.seenTtlHours,
      log,
    );
    const process = counting(
      processor(seen, (id) => fetchNewsItem(angler, id)),
      openActivity(config),
    );
    const halt = new AbortController();
    const stopSignal = AbortSignal.any([signal, halt.signal]);
    let rejected: unknown;
    const noteRejection = (error: unknown) => {
      if (!isKeyRejected(error)) return;
      rejected ??= error;
      halt.abort();
    };
    const stop = listenRealtime({
      url: arrival.wsUrl,
      reconnectMinMs: arrival.reconnectMinMs,
      reconnectMaxMs: arrival.reconnectMaxMs,
      mintTicket: () =>
        mintTicket(angler).catch((error: unknown) => {
          noteRejection(error);
          throw error;
        }),
      onNews: (news) => {
        process(news).catch((error) =>
          log.warn(`whoknew: news ${news.id} failed, retried next poll: ${reason(error)}`),
        );
      },
      log,
    });
    const poll = {
      angler,
      intervalMs: arrival.pollIntervalSec * MS_PER_SEC,
      lookbackMs: arrival.pollLookbackSec * MS_PER_SEC,
      limit: arrival.pollLimit,
      backfillMaxItems: arrival.backfillMaxItems,
      process,
      log,
    };
    try {
      if (arrival.backfillHours > 0) {
        await backfill(
          { ...poll, lookbackMs: arrival.backfillHours * MS_PER_HOUR },
          new Date(),
          stopSignal,
        ).catch((error: unknown) => {
          noteRejection(error);
          if (!stopSignal.aborted) log.warn(`whoknew: backfill failed: ${reason(error)}`);
        });
      }
      await runPoll(poll, stopSignal).catch(noteRejection);
    } finally {
      stop();
    }
    if (rejected) throw rejected;
  }

  return { run: (signal) => (config.demoMode ? replay() : listen(signal)) };
}

/**
 * The events of one news item that was asked for by hand, decided afresh: nothing is remembered,
 * so an item the arrival has seen gives its events again.
 */
export async function eventsOfNews(
  config: Config,
  news: ArrivedNews,
  log: NewsLog,
  source: CoingeckoSource = coingeckoSource(config),
): Promise<NewsEvent[]> {
  const events: NewsEvent[] = [];
  const process = createProcessor({
    ...rulesOf(config, source),
    seen: await openSeenStore(undefined, config.arrival.seenTtlHours, log),
    emit: (event) => void events.push(event),
    log,
  });
  await process(news);
  return events;
}

/**
 * Reads many items one after the other with the rules of `eventsOfNews` and one memory of the
 * stories it has seen, so a second item of a story is merged into the first. Feed it the items
 * oldest first.
 */
export async function newsEventReader(
  config: Config,
  log: NewsLog,
  source: CoingeckoSource = coingeckoSource(config),
): Promise<(news: ArrivedNews) => Promise<NewsEvent[]>> {
  let events: NewsEvent[] = [];
  const process = createProcessor({
    ...rulesOf(config, source),
    seen: await openSeenStore(undefined, config.arrival.seenTtlHours, log),
    emit: (event) => void events.push(event),
    log,
  });
  return async (news) => {
    events = [];
    await process(news);
    return events;
  };
}
