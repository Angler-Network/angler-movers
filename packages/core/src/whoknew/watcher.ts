import { setTimeout as sleep } from 'node:timers/promises';
import type { NewsEvent, NewsEventHandler, NewsLog } from '../arrival/event.ts';
import type { Analyzer } from './analyzer.ts';
import type { WhoKnewNote } from './model.ts';
import type { PendingEntry, PendingStore } from './pending.ts';
import type { WhoKnewStore } from './store.ts';

const MS_PER_SEC = 1000;
const MS_PER_HOUR = 3_600_000;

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
  demo: boolean;
  /** Analyses that may start in an hour: each costs Coingecko calls. */
  maxPerHour: number;
  /** Events it returns false for are not analysed. */
  accept: (event: NewsEvent) => Promise<boolean>;
  onNote: (note: WhoKnewNote) => void | Promise<void>;
  now?: () => number;
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.name : 'error');

/**
 * Analyses each event: the pools are read when the event arrives, the note is written once the
 * delay after the publication has passed, so the price after it has candles. The note is stored,
 * then handed to `onNote`. The event is kept in the pending file from its arrival to its note, so a
 * stop during the wait does not lose it: `resume` starts it again, and an event that came due while
 * the process was down is written at once.
 */
export function createWatcher(options: WatcherOptions): Watcher {
  const { analyzer, store, pending, log, signal, delaySec, demo, maxPerHour, accept, onNote } =
    options;
  const now = options.now ?? Date.now;
  const running = new Set<Promise<void>>();
  const startedAt: number[] = [];

  function overCap(): boolean {
    const since = now() - MS_PER_HOUR;
    while (startedAt.length > 0 && (startedAt[0] ?? 0) < since) startedAt.shift();
    if (startedAt.length >= maxPerHour) return true;
    startedAt.push(now());
    return false;
  }

  async function analyse(event: NewsEvent, saved?: PendingEntry): Promise<void> {
    if (!(await accept(event))) return;
    if (overCap()) {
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
    await sleep(demo ? 0 : Math.max(0, dueAt - now()), undefined, { signal }).catch(
      () => undefined,
    );
    if (signal.aborted) return;
    const note = await analyzer.finish(event, prepared);
    await pending.remove(event);
    if (!note) {
      log.warn(`whoknew: news ${event.newsId} ${event.symbol}: no trade data, no note written`);
      return;
    }
    await store.save(note);
    await onNote(note);
  }

  function start(event: NewsEvent, saved?: PendingEntry): void {
    const run = analyse(event, saved)
      .catch(async (error: unknown) => {
        log.warn(`whoknew: news ${event.newsId} ${event.symbol} failed: ${reasonOf(error)}`);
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
