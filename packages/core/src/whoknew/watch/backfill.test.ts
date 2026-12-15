import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import type { NewsEvent } from '../../arrival/index.ts';
import { loadConfig } from '../../config/config.ts';
import type { ArrivedNews } from '../../sources/angler/index.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import type { Analyzer } from '../analysis/analyzer.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import type { WhoKnewStore } from '../note-store.ts';
import { type BackfillDeps, backfillWhoKnew } from './backfill.ts';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'backfill-'));
});
afterEach(() => rm(dir, { recursive: true, force: true }));

const news = (id: number, hoursAgo: number): ArrivedNews => ({
  id,
  title: `News ${id}`,
  url: `https://news.test/${id}`,
  publishedAt: new Date(Date.parse('2026-12-11T12:00:00Z') - hoursAgo * 3_600_000).toISOString(),
  coins: ['AAA'],
});
const eventOf = (item: ArrivedNews): NewsEvent => ({
  newsId: item.id,
  title: item.title,
  url: item.url,
  publishedAt: item.publishedAt,
  mint: 'MintA',
  symbol: 'AAA',
});

function harness(maxItems = 3) {
  const items = [news(3, 5), news(1, 50), news(2, 20)].slice(0, maxItems);
  let calls = 0;
  const written: string[] = [];
  const analysed: number[] = [];
  const stored = new Map<string, WhoKnewNote>();
  const config = loadConfig({
    DEMO_MODE: 'false',
    COINGECKO_API_KEY: 'k',
    LLM_API_KEY: 'x',
    LLM_MODEL: 'x',
    MOVERS_DATA_DIR: dir,
  });
  const deps: BackfillDeps = {
    config,
    source: { markets: async () => ({ data: [{ symbol: 'aaa' }] }) } as unknown as CoingeckoSource,
    calls: () => calls,
    news: async () => ({ items: items.map((i) => ({ id: i.id })) }) as never,
    fromApiItem: (item) => items.find((i) => i.id === (item as { id: number }).id),
    readEvents: async (item) => {
      calls += 2;
      return [eventOf(item)];
    },
    analyzer: {
      analyze: async (event: NewsEvent, onSkip?: (reason: string) => void) => {
        calls += 5;
        analysed.push(event.newsId);
        if (event.newsId === 2) {
          onSkip?.('no pool of AAA holds trades that could be read');
          return null;
        }
        return { id: `${event.newsId}-MintA` } as WhoKnewNote;
      },
    } as unknown as Analyzer,
    store: {
      get: async (id: string) => stored.get(id),
      save: async (note: WhoKnewNote) => {
        written.push(note.id);
        stored.set(note.id, note);
      },
    } as unknown as WhoKnewStore,
    log: { info: () => undefined, warn: () => undefined, debug: () => undefined },
    now: () => Date.parse('2026-12-11T12:00:00Z'),
  };
  return { deps, written, analysed, calls: () => calls };
}

describe('backfillWhoKnew', () => {
  it('writes the notes of the last hours first, oldest first within them, says why an event has none, and counts the calls', async () => {
    const h = harness();
    const result = await backfillWhoKnew(h.deps, { days: 30, maxCalls: 1_000 });
    // News 2 (20 h) and 3 (5 h) are within the last 48 hours; news 1 (50 h) comes after them.
    expect(h.analysed).toEqual([2, 3, 1]);
    expect(h.written).toEqual(['3-MintA', '1-MintA']);
    expect(result).toMatchObject({
      items: 3,
      events: 3,
      written: 2,
      calls: 21,
      stoppedByBudget: false,
      alreadyStored: 0,
      unwritten: [
        { newsId: 2, symbol: 'AAA', reason: 'no pool of AAA holds trades that could be read' },
      ],
    });
  });

  it('counts the events whose note is already stored, so every event is either written, stored or listed', async () => {
    const h = harness();
    await h.deps.store.save({ id: '1-MintA' } as WhoKnewNote);
    const result = await backfillWhoKnew(h.deps, { days: 30, maxCalls: 1_000 });
    expect(h.analysed).toEqual([2, 3]);
    expect(result).toMatchObject({ events: 3, written: 1, alreadyStored: 1 });
    expect(result.unwritten).toHaveLength(1);
  });

  it('stops at the call limit, and a rerun goes on after the last item it finished and reads nothing twice', async () => {
    const h = harness();
    const first = await backfillWhoKnew(h.deps, { days: 30, maxCalls: 8 });
    expect(first.stoppedByBudget).toBe(true);
    expect(h.analysed).toEqual([2]);
    const second = await backfillWhoKnew(h.deps, { days: 30, maxCalls: 1_000 });
    expect(second).toMatchObject({ alreadyDone: 1, stoppedByBudget: false });
    expect(h.analysed).toEqual([2, 3, 1]);
    expect(h.written).toEqual(['3-MintA', '1-MintA']);
  });

  it('decides the news items again when its progress was kept under earlier linking rules', async () => {
    const h = harness();
    const file = join(dir, h.deps.config.whoKnew.backfillFile);
    await writeFile(file, JSON.stringify({ news: [1, 2, 3], format: NOTE_FORMATS.whoknew }));
    const result = await backfillWhoKnew(h.deps, { days: 30, maxCalls: 1_000 });
    expect(result.alreadyDone).toBe(0);
    expect(h.analysed).toEqual([2, 3, 1]);
  });

  it('decides the news items again when its progress was kept under an earlier format', async () => {
    const h = harness();
    const file = join(dir, h.deps.config.whoKnew.backfillFile);
    await writeFile(file, JSON.stringify({ news: [1, 2, 3], format: 7 }));
    const result = await backfillWhoKnew(h.deps, { days: 30, maxCalls: 1_000 });
    expect(result).toMatchObject({ alreadyDone: 0, written: 2 });
    expect(h.analysed).toEqual([2, 3, 1]);
  });

  it('stops between two news items when its signal aborts', async () => {
    const h = harness();
    const result = await backfillWhoKnew(h.deps, {
      days: 30,
      maxCalls: 1_000,
      signal: AbortSignal.abort(),
    });
    expect(h.analysed).toEqual([]);
    expect(result.written).toBe(0);
  });
});
