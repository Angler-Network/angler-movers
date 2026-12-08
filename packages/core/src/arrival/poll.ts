import { setTimeout as sleep } from 'node:timers/promises';
import type { ArrivedNews } from '../sources/angler/index.ts';
import { type ConnectOptions, fetchRecentNews } from '../sources/angler/index.ts';
import { MS_PER_HOUR } from '../time.ts';
import type { NewsLog } from './event.ts';
import { type NewsProcessor, reason } from './process.ts';

export interface PollOptions {
  angler: ConnectOptions;
  intervalMs: number;
  lookbackMs: number;
  limit: number;
  process: NewsProcessor;
  log: NewsLog;
}

/** One pass: the items published inside the window, oldest first, through the processor. */
export async function pollOnce(
  options: PollOptions,
  now: Date = new Date(),
  signal?: AbortSignal,
): Promise<void> {
  const { angler, lookbackMs, limit, process, log } = options;
  const recent = await fetchRecentNews(angler, new Date(now.getTime() - lookbackMs), limit, signal);
  if (recent.dropped > 0)
    log.warn(`whoknew: ${recent.dropped} poll items left out: unexpected shape`);
  if (recent.truncated) {
    log.warn(
      `whoknew: more than ${limit} items in the poll window; the realtime channel covers the rest`,
    );
  }
  await processAll(recent.items.reverse(), process, log, signal);
}

async function processAll(
  items: readonly ArrivedNews[],
  process: NewsProcessor,
  log: NewsLog,
  signal?: AbortSignal,
): Promise<void> {
  for (const news of items) {
    if (signal?.aborted) return;
    try {
      await process(news);
    } catch (error) {
      log.warn(`whoknew: news ${news.id} failed, retried next poll: ${reason(error)}`);
    }
  }
}

/**
 * Reads the items of the last `lookbackMs` once, a page at a time, newest first, so that the hourly
 * cap of analyses keeps the newest. A page that the limit cuts is followed by the page before its
 * oldest item. Decided items are skipped by the processor, so a restart repeats nothing.
 */
export async function backfill(
  options: PollOptions,
  now: Date = new Date(),
  signal?: AbortSignal,
): Promise<void> {
  const { angler, lookbackMs, limit, process, log } = options;
  const from = new Date(now.getTime() - lookbackMs);
  let to: Date | undefined;
  let read = 0;
  for (;;) {
    const page = await fetchRecentNews(angler, from, limit, signal, to);
    if (page.dropped > 0) log.warn(`whoknew: ${page.dropped} items left out: unexpected shape`);
    await processAll(page.items, process, log, signal);
    read += page.items.length;
    const oldest = page.items.at(-1);
    const before = oldest && new Date(oldest.publishedAt);
    if (signal?.aborted || !page.truncated || !before || (to && before >= to)) break;
    to = before;
  }
  log.info(
    `whoknew: backfill read ${read} news items of the last ${lookbackMs / MS_PER_HOUR} hours`,
  );
}

/** Polls until `signal` aborts. A failed pass is logged and the loop goes on. */
export async function runPoll(options: PollOptions, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    try {
      await pollOnce(options, new Date(), signal);
    } catch (error) {
      if (signal.aborted) return;
      options.log.warn(`whoknew: poll failed: ${reason(error)}`);
    }
    await sleep(options.intervalMs, undefined, { signal }).catch(() => undefined);
  }
}
