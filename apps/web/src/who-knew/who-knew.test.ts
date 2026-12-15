import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, afterEach, describe, expect, it } from 'vitest';
import { createWhoKnew, fixturesRoot, loadConfig, readManifest, showsCoingecko } from '../core.ts';
import { forgetKept } from '../lib/cache/kept.ts';
import {
  getEarlierWhoKnew,
  getWhoKnew,
  listWhoKnew,
  noteIdOfNews,
  windowCoverage,
} from './who-knew.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'movers-web-whoknew-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));
const config = loadConfig({
  NODE_ENV: 'test',
  DEMO_MODE: 'true',
  WEB_HOME_CACHE_SEC: '0',
  MOVERS_DATA_DIR: dataDir,
});

describe('Who knew view data', () => {
  it('lists the recorded event in demo mode, finds it by id, and marks its window covered', async () => {
    const recorded = (await readManifest(fixturesRoot(config))).whoknew;
    const notes = await listWhoKnew(config);
    expect(notes.map((note) => note.news.id)).toEqual([recorded?.newsId]);
    const [note] = notes;
    expect(note && (await getWhoKnew(config, note.id))?.id).toBe(note?.id);
    expect(note && windowCoverage(note.evidence)).toBe('complete');
  });

  it('counts the recorded note as CoinGecko data, so a home page with no move note still carries the attribution (issue 264)', async () => {
    const [note] = await listWhoKnew(config);
    expect(note && showsCoingecko(note)).toBe(true);
  });

  it('finds a stored note of an earlier version by its id and its news id, and shows none of it in the lists (issue 268)', async () => {
    const [recorded] = await listWhoKnew(config);
    if (!recorded) throw new Error('no recorded note');
    const earlier = { ...recorded, id: `999-${recorded.token.mint}`, format: 0 };
    earlier.news = { ...recorded.news, id: 999 };
    await createWhoKnew(config).store.save(earlier);
    expect((await getEarlierWhoKnew(config, earlier.id))?.id).toBe(earlier.id);
    expect(await getEarlierWhoKnew(config, recorded.id)).toBeUndefined();
    expect(await getWhoKnew(config, earlier.id)).toBeUndefined();
    expect(await noteIdOfNews(config, '999')).toBe(earlier.id);
    expect((await listWhoKnew(config)).map((note) => note.id)).not.toContain(earlier.id);
  });

  it('finds nothing for an id that is not a note', async () => {
    expect(await getWhoKnew(config, 'nope')).toBeUndefined();
  });

  it('calls a note complete only when every series holds the whole window', () => {
    const cover = (...values: string[]) =>
      windowCoverage(values.map((value) => ({ label: 'Data covers the whole window (x)', value })));
    expect(cover('yes')).toBe('complete');
    expect(cover('yes', 'no')).toBe('partial');
    expect(cover()).toBe('partial');
  });
});

describe('Who knew lists kept between visits', () => {
  afterEach(forgetKept);

  it('finds a note written after the kept list was read, by its news id', async () => {
    const kept = loadConfig({ NODE_ENV: 'test', DEMO_MODE: 'true', MOVERS_DATA_DIR: dataDir });
    const [recorded] = await listWhoKnew(kept);
    if (!recorded) throw new Error('no recorded note');
    const fresh = {
      ...recorded,
      id: `998-${recorded.token.mint}`,
      news: { ...recorded.news, id: 998 },
    };
    await createWhoKnew(kept).store.save(fresh);
    expect((await listWhoKnew(kept)).map((note) => note.id)).not.toContain(fresh.id);
    expect(await noteIdOfNews(kept, '998')).toBe(fresh.id);
  });
});
