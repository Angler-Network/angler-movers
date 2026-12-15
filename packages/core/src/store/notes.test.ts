import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import type { Note } from '../data-model.ts';
import { tempDir } from '../testing/temp-dir.ts';
import { NOTE_FORMATS, noCurrentNotesLine, olderLine } from './format.ts';
import { createNoteStore } from './notes.ts';

async function tempStore(warn: (message: string) => void = () => undefined) {
  const dataDir = await tempDir('movers-store-');
  return { dataDir, store: createNoteStore({ dataDir }, warn) };
}

function note(id: string, createdAt: string): Note {
  const source = {
    provider: 'coingecko' as const,
    url: 'https://www.coingecko.com/en/coins/abc',
    endpoint: '/coins/markets',
    fetchedAt: createdAt,
  };
  return {
    id,
    move: {
      token: { symbol: 'ABC', name: 'Alpha', mint: 'A'.repeat(44) },
      trigger: 'followed',
      changePct: 12,
      window: '24h',
      detectedAt: createdAt,
    },
    draft: { headline: 'Alpha {e1}', sentences: [{ text: 'It moved {e1}.', evidence: ['e1'] }] },
    evidence: [{ id: 'e1', kind: 'price_change', label: 'Change', value: 12, unit: 'pct', source }],
    format: NOTE_FORMATS.move,
    createdAt,
    demo: true,
  };
}

describe('note store', () => {
  it('lists nothing before the first save, then reads a note back by id, newest first in the list', async () => {
    const { store } = await tempStore();
    expect(await store.list()).toEqual([]);
    const older = note('a', '2026-12-08T10:00:00.000Z');
    const newer = note('b', '2026-12-08T11:00:00.000Z');
    await store.save(older);
    await store.save(newer);
    expect(await store.get('a')).toEqual(older);
    expect((await store.list()).map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('skips a file that is not a valid note and names it', async () => {
    const warnings: string[] = [];
    const { dataDir, store } = await tempStore((message) => warnings.push(message));
    await store.save(note('good', '2026-12-08T10:00:00.000Z'));
    const bad = { ...note('bad', '2026-12-08T10:00:00.000Z'), evidence: 'nope' };
    await writeFile(join(dataDir, 'notes', 'bad.json'), JSON.stringify(bad));
    await writeFile(join(dataDir, 'notes', 'broken.json'), '{');
    expect((await store.list()).map((n) => n.id)).toEqual(['good']);
    expect(warnings).toEqual([
      'notes: skipped bad.json: not valid',
      'notes: skipped broken.json: not valid',
    ]);
  });

  it('never turns an id into a path outside the notes folder', async () => {
    const { dataDir, store } = await tempStore();
    await mkdir(join(dataDir, 'notes'), { recursive: true });
    await writeFile(
      join(dataDir, 'secret.json'),
      JSON.stringify(note('x', '2026-12-08T10:00:00.000Z')),
    );
    expect(await store.get('../secret')).toBeUndefined();
    await expect(store.save(note('../escape', '2026-12-08T10:00:00.000Z'))).rejects.toThrow();
  });

  it('leaves a note of an earlier format on disk but out of the list and the lookup, and counts it', async () => {
    const { dataDir, store } = await tempStore();
    await store.save(note('current', '2026-12-08T10:00:00.000Z'));
    const { format: _, ...unversioned } = note('unversioned', '2026-12-08T09:00:00.000Z');
    await writeFile(join(dataDir, 'notes', 'unversioned.json'), JSON.stringify(unversioned));
    await store.save({
      ...note('zero', '2026-12-08T08:00:00.000Z'),
      format: NOTE_FORMATS.move - 1,
    });
    expect((await store.list()).map((n) => n.id)).toEqual(['current']);
    expect(await store.get('unversioned')).toBeUndefined();
    expect(await store.get('zero')).toBeUndefined();
    expect(await store.olderCount()).toBe(2);
    expect(JSON.parse(await readFile(join(dataDir, 'notes', 'unversioned.json'), 'utf8')).id).toBe(
      'unversioned',
    );
  });

  it('reads the section title of a note stored before the rename as "No matching Angler news"', async () => {
    const { dataDir, store } = await tempStore();
    const sentences = [{ text: 'No news in the Angler feed in {e1}.', evidence: ['e1'] }];
    const stored = {
      ...note('old', '2026-12-08T10:00:00.000Z'),
      sections: [
        { title: 'Silent move', sentences },
        { title: 'News that only mentions the token', sentences },
      ],
    };
    await store.save(stored);
    const titles = (read?: Note) => read?.sections?.map(({ title }) => title);
    const expected = ['No matching Angler news', 'News that only mentions the token'];
    expect(titles(await store.get('old'))).toEqual(expected);
    expect(titles((await store.list())[0])).toEqual(expected);
    expect(titles((await store.listAllFormats())[0])).toEqual(expected);
    expect(JSON.parse(await readFile(join(dataDir, 'notes', 'old.json'), 'utf8'))).toEqual(stored);
  });

  it('says how many older notes are not shown, and nothing when there are none', () => {
    expect(olderLine(0)).toBeUndefined();
    expect(olderLine(1)).toBe('1 older note written by an earlier version is not shown.');
    expect(olderLine(26)).toBe('26 older notes written by an earlier version are not shown.');
    expect(noCurrentNotesLine(0)).toBeUndefined();
    expect(noCurrentNotesLine(232)).toBe(
      'No move note of the current version yet: 232 older notes written by an earlier version are not shown.',
    );
  });
});
