import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { fixturesRoot, loadConfig, readManifest, showsCoingecko } from './core.ts';
import { getWhoKnew, listWhoKnew, windowCoverage } from './who-knew.ts';

const dataDir = await mkdtemp(join(tmpdir(), 'movers-web-whoknew-'));
afterAll(() => rm(dataDir, { recursive: true, force: true }));
const config = loadConfig({ NODE_ENV: 'test', DEMO_MODE: 'true', MOVERS_DATA_DIR: dataDir });

describe('Who knew view data', () => {
  it('lists the recorded event in demo mode, finds it by id, and marks it partial', async () => {
    const recorded = (await readManifest(fixturesRoot(config))).whoknew;
    const notes = await listWhoKnew(config);
    expect(notes.map((note) => note.news.id)).toEqual([recorded?.newsId]);
    const [note] = notes;
    expect(note && (await getWhoKnew(config, note.id))?.id).toBe(note?.id);
    expect(note && windowCoverage(note.evidence)).toBe('partial');
  });

  it('counts the recorded note as CoinGecko data, so a home page with no move note still carries the attribution (issue 264)', async () => {
    const [note] = await listWhoKnew(config);
    expect(note && showsCoingecko(note)).toBe(true);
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
