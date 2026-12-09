import { setTimeout as sleep } from 'node:timers/promises';
import { isKeyRejected } from '../failure.ts';
import type { ArrivedNews } from '../sources/angler/index.ts';
import { type ConnectOptions, fetchRecentNews } from '../sources/angler/index.ts';
import { MS_PER_HOUR } from '../time.ts';
import type { NewsLog } from './event.ts';
import { type Decision, type NewsProcessor, reason } from './process.ts';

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

export interface BackfillOptions extends PollOptions {
  /** The most items one backfill reads, newest first. */
  backfillMaxItems: number;
}

async function processAll(
  items: readonly ArrivedNews[],
  process: NewsProcessor,
  log: NewsLog,
  signal?: AbortSignal,
): Promise<Decision[]> {
  const decisions: Decision[] = [];
  for (const news of items) {
    if (signal?.aborted) break;
    try {
      decisions.push(...(await process(news)));
    } catch (error) {
      log.warn(`whoknew: news ${news.id} failed, retried next poll: ${reason(error)}`);
    }
  }
  return decisions;
}

/** The one line a start prints: what was read and how far back, what became of it, and whether the cap stopped it. */
export function backfillSummary(
  decisions: readonly Decision[],
  read: number,
  { hours, maxItems, oldest }: { hours: number; maxItems: number; oldest?: string | undefined },
): string {
  const skipped = new Map<string, number>();
  let events = 0;
  let known = 0;
  for (const decision of decisions) {
    if (decision.kind === 'event') events++;
    else if (decision.kind === 'known') known++;
    else skipped.set(decision.reason, (skipped.get(decision.reason) ?? 0) + 1);
  }
  const total = [...skipped.values()].reduce((sum, count) => sum + count, 0);
  const reasons = [...skipped]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .map(([why, count]) => `${why} ${count}`)
    .join(', ');
  const capped =
    read >= maxItems ? `; stopped at the cap of ${maxItems} items, older ones not read` : '';
  const reach = oldest ? `, the oldest published ${oldest}` : '';
  return `whoknew: backfill read ${read} news items of the last ${hours} hours${reach}: ${events} events sent to analysis (each is analysed after WHOKNEW_ANALYSIS_DELAY_SEC), ${known} items already decided, ${total} tags skipped${reasons ? ` (${reasons})` : ''}${capped}`;
}

/**
 * Reads the items of the last `lookbackMs` once, a page at a time, newest first, so that the hourly
 * cap of analyses keeps the newest. A page that the limit cuts is followed by the page before its
 * oldest item, until `backfillMaxItems` items are read. Decided items are skipped by the processor,
 * so a restart repeats nothing. It logs one summary line at the end.
 */
export async function backfill(
  options: BackfillOptions,
  now: Date = new Date(),
  signal?: AbortSignal,
): Promise<void> {
  const { angler, lookbackMs, limit, backfillMaxItems, process, log } = options;
  const from = new Date(now.getTime() - lookbackMs);
  let to: Date | undefined;
  let read = 0;
  let oldestRead: string | undefined;
  const decisions: Decision[] = [];
  for (;;) {
    const page = await fetchRecentNews(angler, from, limit, signal, to);
    if (page.dropped > 0) log.warn(`whoknew: ${page.dropped} items left out: unexpected shape`);
    const items = page.items.slice(0, backfillMaxItems - read);
    decisions.push(...(await processAll(items, process, log, signal)));
    read += items.length;
    oldestRead = items.at(-1)?.publishedAt ?? oldestRead;
    const oldest = page.items.at(-1);
    const before = oldest && new Date(oldest.publishedAt);
    if (
      signal?.aborted ||
      read >= backfillMaxItems ||
      !page.truncated ||
      !before ||
      (to && before >= to)
    )
      break;
    to = before;
  }
  log.info(
    backfillSummary(decisions, read, {
      hours: lookbackMs / MS_PER_HOUR,
      maxItems: backfillMaxItems,
      oldest: oldestRead,
    }),
  );
}

/** Polls until `signal` aborts. A failed pass is logged and the loop goes on, except a rejected key. */
export async function runPoll(options: PollOptions, signal: AbortSignal): Promise<void> {
  while (!signal.aborted) {
    try {
      await pollOnce(options, new Date(), signal);
    } catch (error) {
      if (signal.aborted) return;
      if (isKeyRejected(error)) throw error;
      options.log.warn(`whoknew: poll failed: ${reason(error)}`);
    }
    await sleep(options.intervalMs, undefined, { signal }).catch(() => undefined);
  }
}
