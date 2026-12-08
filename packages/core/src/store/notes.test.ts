import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import type { Note } from '../model.ts';
import { createNoteStore } from './notes.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function tempStore(warn: (message: string) => void = () => undefined) {
  const dataDir = await mkdtemp(join(tmpdir(), 'movers-store-'));
  dirs.push(dataDir);
  return { dataDir, store: createNoteStore({ dataDir }, warn) };
}

function note(id: string, createdAt: string): Note {
  const source = {
    provider: 'coingecko' as const,
    url: 'https://www.coingecko.com/en/coins/bonk',
    endpoint: '/coins/markets',
    fetchedAt: createdAt,
  };
  return {
    id,
    move: {
      token: { symbol: 'BONK', name: 'Bonk', mint: 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263' },
      trigger: 'followed',
      changePct: 12,
      window: '24h',
      detectedAt: createdAt,
    },
    draft: { headline: 'Bonk {e1}', sentences: [{ text: 'It moved {e1}.', evidence: ['e1'] }] },
    evidence: [{ id: 'e1', kind: 'price_change', label: 'Change', value: 12, unit: 'pct', source }],
    createdAt,
    demo: true,
  };
}

describe('note store', () => {
  it('saves a note and reads it back by id, newest first in the list', async () => {
    const { store } = await tempStore();
    const older = note('a', '2026-12-08T10:00:00.000Z');
    const newer = note('b', '2026-12-08T11:00:00.000Z');
    await store.save(older);
    await store.save(newer);
    expect(await store.get('a')).toEqual(older);
    expect((await store.list()).map((n) => n.id)).toEqual(['b', 'a']);
  });

  it('lists nothing before the first save', async () => {
    const { store } = await tempStore();
    expect(await store.list()).toEqual([]);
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
      'store: skipped bad.json: not a valid note',
      'store: skipped broken.json: not a valid note',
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
});
