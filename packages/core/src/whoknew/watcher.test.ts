import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewsEvent } from '../arrival/event.ts';
import { SEC, T } from '../prenews/testing.ts';
import type { Analyzer } from './analyzer.ts';
import type { WhoKnewNote } from './model.ts';
import { openPending } from './pending.ts';
import { createWhoKnewStore } from './store.ts';
import { event, liveConfig } from './testing.ts';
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
  createdAt: e.publishedAt,
  demo: false,
});

/** An analyzer that counts its calls and writes a note for any event. */
function fakeAnalyzer() {
  const calls = { prepare: 0, finish: 0 };
  const analyzer: Analyzer = {
    async prepare() {
      calls.prepare++;
      return {
        refs: [],
        tokenPage: { url: 'https://example.com/t', endpoint: '/t' },
        snapshot: {},
      };
    },
    async finish(e) {
      calls.finish++;
      return noteOf(e);
    },
    analyze: async (e) => noteOf(e),
  };
  return { analyzer, calls };
}

async function watcherAt(
  now: number,
  signal: AbortSignal,
  analyzer: Analyzer,
  over: { maxPerHour?: number; delaySec?: number } = {},
) {
  const notes: WhoKnewNote[] = [];
  const log: string[] = [];
  const watcher = createWatcher({
    analyzer,
    store: createWhoKnewStore({ dataDir: dir, whoKnew: liveConfig.whoKnew }),
    pending: await openPending(join(dir, 'pending.json')),
    log: { info: (m) => void log.push(m), warn: (m) => void log.push(m) },
    signal,
    delaySec: over.delaySec ?? 3600,
    refreshLagSec: 30,
    demo: false,
    maxPerHour: over.maxPerHour ?? 30,
    accept: async () => true,
    onNote: (n) => void notes.push(n),
    now: () => now,
  });
  return { watcher, notes, log };
}

describe('watcher', () => {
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
    expect(calls).toEqual({ prepare: 1, finish: 1 });

    // A note that is written leaves nothing pending.
    const third = await watcherAt(T + 7200 * SEC, new AbortController().signal, analyzer);
    third.watcher.resume();
    await third.watcher.idle();
    expect(third.notes).toHaveLength(0);
  });

  it('reads the price after again once the horizon has passed: the first note is replaced, not posted twice, and a stop in between loses nothing', async () => {
    const { analyzer, calls } = fakeAnalyzer();
    const horizonEndsAt = new Date(T + 3600 * SEC).toISOString();
    const timed: Analyzer = {
      ...analyzer,
      async finish(e) {
        calls.finish++;
        return {
          ...noteOf(e),
          createdAt: new Date(T + calls.finish * 1000).toISOString(),
          priceAfter: { horizonEndsAt, complete: calls.finish > 1 },
        };
      },
    };
    const stop = new AbortController();
    const first = await watcherAt(T + 700 * SEC, stop.signal, timed, { delaySec: 600 });
    first.watcher.handle(event);
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(first.notes.map((n) => n.priceAfter?.complete)).toEqual([false]);
    stop.abort();
    await first.watcher.idle();

    const second = await watcherAt(T + 4000 * SEC, new AbortController().signal, timed, {
      delaySec: 600,
    });
    second.watcher.resume();
    await second.watcher.idle();
    expect(second.notes).toHaveLength(0);
    const stored = await createWhoKnewStore({ dataDir: dir, whoKnew: liveConfig.whoKnew }).list();
    expect(stored).toHaveLength(1);
    expect(stored[0]?.priceAfter).toMatchObject({ complete: true });
    expect(stored[0]?.priceAfter?.refreshedAt).toBeDefined();
    expect(stored[0]?.createdAt).toBe(new Date(T + 1000).toISOString());
    expect(calls.finish).toBe(2);

    const third = await watcherAt(T + 4000 * SEC, new AbortController().signal, timed);
    third.watcher.resume();
    await third.watcher.idle();
    expect(calls.finish).toBe(2);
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
});
