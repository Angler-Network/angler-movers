import { setTimeout as sleep } from 'node:timers/promises';
import { type ConnectOptions, fetchRecentNews } from '../sources/angler/index.ts';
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
  for (const news of recent.items.reverse()) {
    if (signal?.aborted) return;
    try {
      await process(news);
    } catch (error) {
      log.warn(`whoknew: news ${news.id} failed, retried next poll: ${reason(error)}`);
    }
  }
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
