import { setTimeout as sleep } from 'node:timers/promises';
import type { NewsEvent, NewsEventHandler, NewsLog } from '../arrival/event.ts';
import { errorName } from '../error-name.ts';
import { createHourCap } from '../hour-cap.ts';
import { MS_PER_SEC } from '../time.ts';
import type { Analyzer } from './analyzer.ts';
import { type WhoKnewNote, whoKnewNoteId } from './model.ts';
import type { PendingEntry, PendingStore } from './pending.ts';
import type { WhoKnewStore } from './store.ts';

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
  demo: boolean;
  /** Analyses that may start in an hour: each costs CoinGecko calls. */
  maxPerHour: number;
  /** Events it returns false for are not analysed. */
  accept: (event: NewsEvent) => Promise<boolean>;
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
   * Reads the candles again once the horizon of the price after has passed, and stores the note it
   * gives in place of the first one, which keeps its time. The note is not posted again. If the stop
   * comes first the entry stays pending.
   */
  async function refreshAfter(event: NewsEvent, saved: PendingEntry): Promise<void> {
    await waitUntil(saved.dueAt);
    if (signal.aborted) return;
    const first = await store.get(whoKnewNoteId(event.newsId, event.mint));
    const prepared = saved.prepared;
    const again = first && prepared ? await analyzer.finish(event, prepared) : null;
    if (again?.priceAfter) {
      await store.save({
        ...again,
        createdAt: first?.createdAt ?? again.createdAt,
        priceAfter: { ...again.priceAfter, refreshedAt: again.createdAt },
      });
    } else {
      log.warn(`whoknew: news ${event.newsId} ${event.symbol}: price after not read again`);
    }
    await pending.remove(event);
  }

  async function analyse(event: NewsEvent, saved?: PendingEntry): Promise<void> {
    if (saved?.refresh) return refreshAfter(event, saved);
    if (!(await accept(event))) return;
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
    const note = await analyzer.finish(event, prepared);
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
    await store.save(note);
    await onNote(note);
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
