import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NewsEvent } from '../../arrival/feed/event.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { SEC, T } from '../../testing/prenews.ts';
import { event, liveConfig } from '../../testing/whoknew.ts';
import { iso } from '../../util/time.ts';
import type { Analyzer } from '../analysis/analyzer.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { createWhoKnewStore } from '../note-store.ts';
import { openPending } from './pending.ts';
import { createWatcher } from './watcher.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'movers-watcher-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const noteOf = (e: NewsEvent): WhoKnewNote => ({
  id: `${e.newsId}-${e.mint}`,
  news: { id: e.newsId, title: e.title, url: e.url, publishedAt: e.publishedAt },
  token: { symbol: e.symbol, mint: e.mint },
  draft: { headline: '{e1}', sentences: [{ text: '{e1}', evidence: ['e1'] }] },
  evidence: [
    {
      id: 'e1',
      kind: 'trades',
      label: 'Token',
      value: e.symbol,
      unit: 'text',
      source: {
        provider: 'coingecko',
        url: 'https://example.com/t',
        endpoint: '/t',
        fetchedAt: e.publishedAt,
      },
    },
  ],
  format: NOTE_FORMATS.whoknew,
  createdAt: e.publishedAt,
  demo: false,
});

/** An analyzer that counts its calls and writes a note for any event. */
function fakeAnalyzer() {
  const calls = { prepare: 0, finish: 0, refresh: 0 };
  const analyzer: Analyzer = {
    async prepare() {
      calls.prepare++;
      return {
        refs: [],
        tokenPage: { url: 'https://example.com/t', endpoint: '/t' },
      };
    },
    async finish(e) {
      calls.finish++;
      return noteOf(e);
    },
    async refresh(note) {
      calls.refresh++;
      return note;
    },
    firstPublication: async () => undefined,
    analyze: async (e) => noteOf(e),
  };
  return { analyzer, calls };
}

async function watcherAt(
  now: number,
  signal: AbortSignal,
  analyzer: Analyzer,
  over: {
    maxPerHour?: number;
    delaySec?: number;
    tries?: number;
    onNote?: () => void;
    accept?: () => Promise<true | string>;
  } = {},
) {
  const notes: WhoKnewNote[] = [];
  const log: string[] = [];
  const watcher = createWatcher({
    analyzer,
    store: createWhoKnewStore({ dataDir: dir, whoKnew: liveConfig.whoKnew }),
    pending: await openPending(join(dir, 'pending.json')),
    log: {
      info: (m) => void log.push(m),
      warn: (m) => void log.push(m),
      debug: (m) => void log.push(m),
    },
    signal,
    delaySec: over.delaySec ?? 3600,
    refreshLagSec: 30,
    refreshTries: over.tries ?? 3,
    refreshRetrySec: 60,
    demo: false,
    maxPerHour: over.maxPerHour ?? 30,
    accept: over.accept ?? (async () => true),
    onNote: (n) => {
      notes.push(n);
      over.onNote?.();
    },
    now: () => now,
  });
  return { watcher, notes, log };
}

describe('watcher', () => {
  it('says why an event it does not analyse has no note, and reads nothing for it', async () => {
    const { analyzer, calls } = fakeAnalyzer();
    const { watcher, notes, log } = await watcherAt(T, new AbortController().signal, analyzer, {
      accept: async () => 'no recorded trades in demo mode',
    });
    watcher.handle(event);
    await watcher.idle();
    expect(log).toEqual([
      `whoknew: news ${event.newsId} ${event.symbol}: no note, no recorded trades in demo mode`,
    ]);
    expect(notes).toEqual([]);
    expect(calls).toEqual({ prepare: 0, finish: 0, refresh: 0 });
  });

  it('does not lose an event when the process stops during the wait: the next run writes its note', async () => {
    const { analyzer, calls } = fakeAnalyzer();
    const stop = new AbortController();
    const first = await watcherAt(T, stop.signal, analyzer);
    first.watcher.handle(event);
    await new Promise((resolve) => setTimeout(resolve, 20));
    stop.abort();
    await first.watcher.idle();
    expect(first.notes).toHaveLength(0);

    // Two hours later the event is due: it is written at once, without reading the pools again.
    const second = await watcherAt(T + 7200 * SEC, new AbortController().signal, analyzer);
    second.watcher.resume();
    await second.watcher.idle();
    expect(second.notes.map((n) => n.news.id)).toEqual([event.newsId]);
    expect(calls).toEqual({ prepare: 1, finish: 1, refresh: 0 });

    // A note that is written leaves nothing pending.
    const third = await watcherAt(T + 7200 * SEC, new AbortController().signal, analyzer);
    third.watcher.resume();
    await third.watcher.idle();
    expect(third.notes).toHaveLength(0);
  });

  describe('the price after the horizon', () => {
    const horizonEndsAt = new Date(T + 3600 * SEC).toISOString();
    const partial = (e: NewsEvent): WhoKnewNote => ({
      ...noteOf(e),
      createdAt: new Date(T + 600 * SEC).toISOString(),
      priceAfter: { horizonEndsAt, complete: false, pools: [] },
    });
    /** Fails the first `failures` reads, then gives the note a complete price after. */
    function analyzerFailing(failures: number) {
      const { analyzer, calls } = fakeAnalyzer();
      const timed: Analyzer = {
        ...analyzer,
        async finish(e) {
          calls.finish++;
          return partial(e);
        },
        async refresh(note) {
          calls.refresh++;
          if (calls.refresh <= failures) return undefined;
          return {
            ...note,
            priceAfter: {
              horizonEndsAt,
              complete: true,
              pools: [],
              refreshedAt: iso(T + 4000 * SEC),
            },
          };
        },
      };
      return { timed, calls };
    }
    const storeOf = () => createWhoKnewStore({ dataDir: dir, whoKnew: liveConfig.whoKnew });

    it('replaces the note once, keeps it across a stop, and posts it once', async () => {
      const { timed, calls } = analyzerFailing(0);
      const stop = new AbortController();
      const first = await watcherAt(T + 700 * SEC, stop.signal, timed, { delaySec: 600 });
      first.watcher.handle(event);
      await vi.waitFor(() => expect(first.notes).toHaveLength(1));
      expect(first.notes.map((n) => n.priceAfter?.complete)).toEqual([false]);
      stop.abort();
      await first.watcher.idle();

      const second = await watcherAt(T + 4000 * SEC, new AbortController().signal, timed);
      second.watcher.resume();
      await second.watcher.idle();
      expect(second.notes).toHaveLength(0);
      const [stored] = await storeOf().list();
      expect(stored?.priceAfter).toMatchObject({ complete: true });
      expect(stored?.priceAfter?.refreshedAt).toBeDefined();
      expect(calls.finish).toBe(1);

      const third = await watcherAt(T + 4000 * SEC, new AbortController().signal, timed);
      third.watcher.resume();
      await third.watcher.idle();
      expect(calls.refresh).toBe(1);
    });

    it('keeps the stored note when the read fails, tries again a bounded number of times, and then gives up', async () => {
      const failing = analyzerFailing(99);
      const stop = new AbortController();
      const first = await watcherAt(T + 700 * SEC, stop.signal, failing.timed, { delaySec: 600 });
      first.watcher.handle(event);
      await vi.waitFor(async () => expect(await storeOf().list()).toHaveLength(1));
      stop.abort();
      await first.watcher.idle();

      const second = await watcherAt(T + 4000 * SEC, new AbortController().signal, failing.timed, {
        tries: 1,
      });
      second.watcher.resume();
      await second.watcher.idle();
      expect(failing.calls.refresh).toBe(1);
      expect(second.log.join()).toContain('the note is kept as it is');
      const [stored] = await storeOf().list();
      expect(stored?.priceAfter?.complete).toBe(false);
      expect(stored?.priceAfter?.refreshedAt).toBeUndefined();
    });

    it('does not cancel the refresh when posting the note fails', async () => {
      const { timed, calls } = analyzerFailing(0);
      const stop = new AbortController();
      const first = await watcherAt(T + 4000 * SEC, stop.signal, timed, {
        delaySec: 600,
        onNote: () => {
          throw new Error('channel down');
        },
      });
      first.watcher.handle(event);
      await first.watcher.idle();
      expect(calls.refresh).toBe(1);
      expect(first.log.join()).toContain('post failed');
      const [stored] = await storeOf().list();
      expect(stored?.priceAfter?.complete).toBe(true);
    });
  });

  it('writes no note past the cap of analyses an hour, and says so', async () => {
    const { analyzer } = fakeAnalyzer();
    const { watcher, notes, log } = await watcherAt(T, new AbortController().signal, analyzer, {
      maxPerHour: 2,
      delaySec: 0,
    });
    for (const newsId of [1, 2, 3])
      watcher.handle({ ...event, newsId, publishedAt: new Date(T - 1000 * SEC).toISOString() });
    await watcher.idle();
    expect(notes).toHaveLength(2);
    expect(log.join()).toContain('over 2 analyses an hour');
  });

  it('posts a new note, and stores without posting a note written again after a format change', async () => {
    const { analyzer } = fakeAnalyzer();
    const due = new Date(T - 1000 * SEC).toISOString();
    const rewritten = { ...event, newsId: 1, publishedAt: due };
    const fresh = { ...event, newsId: 2, publishedAt: due };
    const store = createWhoKnewStore({ dataDir: dir, whoKnew: liveConfig.whoKnew });
    await store.save({ ...noteOf(rewritten), format: NOTE_FORMATS.whoknew - 1 });

    const { watcher, notes } = await watcherAt(T, new AbortController().signal, analyzer, {
      delaySec: 0,
    });
    watcher.handle(rewritten);
    watcher.handle(fresh);
    await watcher.idle();

    expect(notes.map((n) => n.news.id)).toEqual([2]);
    expect((await store.list()).map((n) => n.news.id).sort()).toEqual([1, 2]);
  });
});
