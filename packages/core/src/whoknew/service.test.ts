import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { loadConfig } from '../config/config.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { fixturesRoot } from '../util/files/fixtures.ts';
import { readManifest } from '../util/files/manifest.ts';
import { WhoKnewNotFoundError } from './lookup.ts';
import { createWhoKnew } from './service.ts';

let dataDir: string;
beforeEach(async () => {
  dataDir = await mkdtemp(join(tmpdir(), 'movers-whoknew-'));
});
afterEach(async () => {
  vi.unstubAllGlobals();
  await rm(dataDir, { recursive: true, force: true });
});

const live = () =>
  loadConfig({
    DEMO_MODE: 'false',
    MOVERS_DATA_DIR: dataDir,
    COINGECKO_API_KEY: 'cg-test',
    ANGLER_API_KEY: 'angler-test',
    LLM_API_KEY: 'x',
    LLM_MODEL: 'x',
  });

const item = (id: number, coins: string[]) => ({
  id,
  url: `https://example.com/${id}`,
  title: 'A press release',
  coins,
  importance_score: 5,
  published_at: '2026-12-08T11:29:31Z',
  ingested_at: '2026-12-08T11:30:10Z',
});

const demo = loadConfig({});

describe('whoKnew.find for a news id with no stored note', () => {
  it('says that Angler has no such news item', async () => {
    vi.stubGlobal('fetch', async () => new Response('{}', { status: 404 }));
    const whoKnew = createWhoKnew(live(), {} as CoingeckoSource);
    const error = await whoKnew.find('99999999').catch((e) => e);
    expect(error).toBeInstanceOf(WhoKnewNotFoundError);
    expect(error.message).toBe('Angler has no news item 99999999.');
  });

  it('names the one recorded news event in demo mode, where no other id can be analysed', async () => {
    const whoKnew = createWhoKnew(demo, coingeckoSource(demo));
    const { whoknew } = await readManifest(fixturesRoot(demo));
    const error = await whoKnew.find('99999').catch((e) => e);
    expect(error).toBeInstanceOf(WhoKnewNotFoundError);
    expect(error.message).toContain(`movers whoknew ${whoknew?.newsId}`);
    expect(error.message).not.toContain('analyses one news item now');
  });

  it('says that a news item with no coin tag has nothing to analyse', async () => {
    vi.stubGlobal('fetch', async () => Response.json(item(1243000, [])));
    const whoKnew = createWhoKnew(live(), {} as CoingeckoSource);
    await expect(whoKnew.find('1243000')).rejects.toThrow(
      'News item 1243000 is tagged with no coin, so there is nothing to analyse.',
    );
  });

  it('gives the reason the arrival skipped the tag, not a guess', async () => {
    vi.stubGlobal('fetch', async () => Response.json(item(1243001, ['SOL'])));
    const whoKnew = createWhoKnew(live(), {} as CoingeckoSource);
    await expect(whoKnew.find('1243001')).rejects.toThrow(
      'News item 1243001 gave no token to analyse: SOL skipped: Angler names no coin for the tag.',
    );
  });
});

describe('whoKnew.list', () => {
  it('orders by the time the news was published, not by the time the note was written, flow first', async () => {
    const [recorded] = await createWhoKnew(demo, coingeckoSource(demo)).list();
    if (!recorded) throw new Error('no recorded note');
    const whoKnew = createWhoKnew(live(), {} as CoingeckoSource);
    // Written in the reverse of the order they were published.
    const rows = [
      { id: 1, published: '2026-12-09T04:32:00Z', written: '2026-12-09T04:40:00Z', flow: true },
      { id: 2, published: '2026-12-08T15:10:00Z', written: '2026-12-09T04:49:00Z', flow: true },
      { id: 3, published: '2026-12-09T01:34:00Z', written: '2026-12-09T04:41:00Z', flow: true },
      { id: 4, published: '2026-12-09T05:00:00Z', written: '2026-12-09T05:01:00Z', flow: false },
    ];
    for (const row of rows) {
      await whoKnew.store.save({
        ...recorded,
        id: `${row.id}-${recorded.token.mint}`,
        news: { ...recorded.news, id: row.id, publishedAt: row.published },
        createdAt: row.written,
        summary: recorded.summary?.map((pool) => ({ ...pool, empty: !row.flow })),
        demo: false,
      });
    }
    expect((await whoKnew.list()).map((note) => note.news.id)).toEqual([1, 3, 2, 4]);
  });
});
