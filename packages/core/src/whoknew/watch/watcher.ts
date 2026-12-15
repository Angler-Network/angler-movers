import { setTimeout as sleep } from 'node:timers/promises';
import type { NewsEvent, NewsEventHandler, NewsLog } from '../../arrival/feed/event.ts';
import { errorName } from '../../util/error-name.ts';
import { createHourCap } from '../../util/hour-cap.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { Analyzer } from '../analysis/analyzer.ts';
import { type WhoKnewNote, whoKnewNoteId } from '../note-schema.ts';
import type { WhoKnewStore } from '../note-store.ts';
import type { PendingEntry, PendingStore } from './pending.ts';

export interface Watcher {
  /** Starts the analysis of one event and returns at once: the arrival must not wait for it. */
  handle: NewsEventHandler;
  /** Starts the events a stopped run left pending. Call it once, before the arrival starts. */
  resume(): void;
  /** Resolves when every analysis started so far is done. */
  idle(): Promise<void>;
}

export interface WatcherOptions {
  analyzer: Analyzer;
  store: WhoKnewStore;
  pending: PendingStore;
  log: NewsLog;
  signal: AbortSignal;
  /** Wait after the publication before the note is written; demo mode waits for nothing. */
  delaySec: number;
  /** Wait after the horizon of the price after has ended before its candles are read again. */
  refreshLagSec: number;
  /** How many times the price after is read after the horizon, and the wait between two reads. */
  refreshTries: number;
  refreshRetrySec: number;
  demo: boolean;
  /** Analyses that may start in an hour: each costs CoinGecko calls. */
  maxPerHour: number;
  /** True to analyse the event. A string is the reason it is not analysed: it is logged, so the event does not end in silence. */
  accept: (event: NewsEvent) => Promise<true | string>;
  /**
   * Reads the item again when the note is due: Angler adds the English title of a post in another
   * language some minutes after it arrives. Returns the event with that title, or the reason the
   * title now rules the item out.
   */
  retitle?: (event: NewsEvent) => Promise<NewsEvent | string>;
  onNote: (note: WhoKnewNote) => void | Promise<void>;
  now?: () => number;
}

/**
 * Analyses each event: the pools are read when the event arrives, the note is written once the
 * delay after the publication has passed, so the price after it has candles. The note is stored,
 * then handed to `onNote`. The event is kept in the pending file from its arrival to its note, so a
 * stop during the wait does not lose it: `resume` starts it again, and an event that came due while
 * the process was down is written at once.
 */
export function createWatcher(options: WatcherOptions): Watcher {
  const {
    analyzer,
    store,
    pending,
    log,
    signal,
    delaySec,
    refreshLagSec,
    refreshTries,
    refreshRetrySec,
    demo,
    maxPerHour,
    accept,
    onNote,
  } = options;
  const now = options.now ?? Date.now;
  const running = new Set<Promise<void>>();
  const cap = createHourCap(maxPerHour, now);

  const waitUntil = (dueAt: number) =>
    sleep(demo ? 0 : Math.max(0, dueAt - now()), undefined, { signal }).catch(() => undefined);

  /**
   * Reads the price after again once the horizon has passed, and replaces only that part of the
   * stored note, which keeps everything else it was posted with. A read that fails leaves the note as
   * it is and is tried again, `refreshTries` times in all. The note is not posted again. If the stop
   * comes first the entry stays pending.
   */
  async function refreshAfter(event: NewsEvent, saved: PendingEntry): Promise<void> {
    await waitUntil(saved.dueAt);
    if (signal.aborted) return;
    const first = await store.get(whoKnewNoteId(event.newsId, event.mint));
    const again = first ? await analyzer.refresh(first).catch(() => undefined) : undefined;
    if (again) {
      await store.save(again);
      await pending.remove(event);
      return;
    }
    const tries = (saved.tries ?? 0) + 1;
    if (!first || tries >= refreshTries) {
      log.warn(
        `whoknew: news ${event.newsId} ${event.symbol}: price after not read again, the note is kept as it is`,
      );
      await pending.remove(event);
      return;
    }
    const next = { ...saved, tries, dueAt: now() + refreshRetrySec * MS_PER_SEC };
    await pending.put(next);
    return refreshAfter(event, next);
  }

  async function analyse(event: NewsEvent, saved?: PendingEntry): Promise<void> {
    if (saved?.refresh) return refreshAfter(event, saved);
    const verdict = await accept(event);
    if (verdict !== true) {
      log.warn(`whoknew: news ${event.newsId} ${event.symbol}: no note, ${verdict}`);
      return;
    }
    if (!cap.take()) {
      log.warn(
        `whoknew: news ${event.newsId} ${event.symbol}: over ${maxPerHour} analyses an hour, no note`,
      );
      await pending.remove(event);
      return;
    }
    const dueAt = saved?.dueAt ?? Date.parse(event.publishedAt) + delaySec * MS_PER_SEC;
    await pending.put({ event, dueAt, ...(saved?.prepared && { prepared: saved.prepared }) });
    const prepared = saved?.prepared ?? (await analyzer.prepare(event));
    if (!saved?.prepared) await pending.put({ event, dueAt, prepared });
    await waitUntil(dueAt);
    if (signal.aborted) return;
    const titled = options.retitle ? await options.retitle(event).catch(() => event) : event;
    if (typeof titled === 'string') {
      await pending.remove(event);
      log.warn(`whoknew: news ${event.newsId} ${event.symbol}: no note, ${titled}`);
      return;
    }
    const note = await analyzer.finish(titled, prepared);
    if (!note) {
      await pending.remove(event);
      log.warn(`whoknew: news ${event.newsId} ${event.symbol}: no trade data, no note written`);
      return;
    }
    const horizonEndsAt =
      note.priceAfter && !note.priceAfter.complete && !demo
        ? Date.parse(note.priceAfter.horizonEndsAt)
        : undefined;
    if (horizonEndsAt === undefined) await pending.remove(event);
    else
      await pending.put({
        event,
        dueAt: horizonEndsAt + refreshLagSec * MS_PER_SEC,
        prepared,
        refresh: true,
      });
    const written = await store.exists(note.id);
    await store.save(note);
    if (!written) {
      await Promise.resolve()
        .then(() => onNote(note))
        .catch((error: unknown) => {
          log.warn(
            `whoknew: news ${event.newsId} ${event.symbol}: post failed: ${errorName(error)}`,
          );
        });
    }
    if (horizonEndsAt !== undefined) {
      await refreshAfter(event, {
        event,
        dueAt: horizonEndsAt + refreshLagSec * MS_PER_SEC,
        prepared,
        refresh: true,
      });
    }
  }

  function start(event: NewsEvent, saved?: PendingEntry): void {
    const run = analyse(event, saved)
      .catch(async (error: unknown) => {
        log.warn(`whoknew: news ${event.newsId} ${event.symbol} failed: ${errorName(error)}`);
        await pending.remove(event).catch(() => undefined);
      })
      .finally(() => running.delete(run));
    running.add(run);
  }

  return {
    handle: (event) => start(event),
    resume() {
      for (const entry of pending.list()) start(entry.event, entry);
    },
    async idle() {
      while (running.size > 0) await Promise.allSettled([...running]);
    },
  };
}
