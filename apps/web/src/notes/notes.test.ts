import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  createNoteStore,
  llmFixturesDir,
  loadConfig,
  loadNoteFixtures,
  newestFirst,
  noteFixtureSchema,
} from '../core.ts';
import { forgetKept } from '../lib/cache/kept.ts';
import { getNote, listNotes } from './notes.ts';

/** No note store under this folder, so the view falls back to the recorded fixtures. */
const EMPTY_STORE = join(tmpdir(), 'movers-web-no-store');
const config = loadConfig({
  NODE_ENV: 'test',
  WEB_HOME_CACHE_SEC: '0',
  MOVERS_DATA_DIR: EMPTY_STORE,
});
const temp: string[] = [];

afterEach(async () => {
  vi.restoreAllMocks();
  await Promise.all(temp.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

/** A fixtures root with a copy of the recorded notes, so a test can break one. */
async function copyOfFixtures(): Promise<{ root: string; files: string[] }> {
  const root = await mkdtemp(join(tmpdir(), 'movers-web-'));
  temp.push(root);
  const dir = join(root, 'llm');
  await mkdir(dir);
  await cp(llmFixturesDir(config), dir, { recursive: true });
  return { root, files: (await readdir(dir)).sort() };
}

describe('listNotes', () => {
  it('returns one note per recorded fixture, found by its id', async () => {
    const fixtures = await loadNoteFixtures(llmFixturesDir(config));
    const notes = await listNotes(config);
    expect(notes).toHaveLength(fixtures.length);
    for (const note of notes) {
      expect((await getNote(config, note.id))?.id).toBe(note.id);
    }
    expect(await getNote(config, 'missing')).toBeUndefined();
  });

  it('does not show a note whose text carries a figure without a source', async () => {
    const { root, files } = await copyOfFixtures();
    const broken = join(root, 'llm', files[0] ?? '');
    const fixture = noteFixtureSchema.parse(JSON.parse(await readFile(broken, 'utf8')));
    fixture.draft.headline = `${fixture.draft.headline} 99`;
    await writeFile(broken, JSON.stringify(fixture));
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);

    const shown = await listNotes(
      loadConfig({
        NODE_ENV: 'test',
        MOVERS_DATA_DIR: EMPTY_STORE,
        MOVERS_FIXTURES_DIR: root,
      }),
    );
    expect(shown).toHaveLength(files.length - 1);
    expect(shown.map((note) => note.id)).not.toContain(fixture.move.token.mint);
  });
});

describe('listNotes with a stored note', () => {
  it('shows the store instead of the fixtures', async () => {
    const [base] = await listNotes(config);
    if (!base) throw new Error('no fixture');
    const dataDir = await mkdtemp(join(tmpdir(), 'movers-web-store-'));
    temp.push(dataDir);
    await createNoteStore({ dataDir }).save({ ...base, id: 'stored-1' });

    const stored = loadConfig({
      NODE_ENV: 'test',
      WEB_HOME_CACHE_SEC: '0',
      MOVERS_DATA_DIR: dataDir,
    });
    expect((await listNotes(stored)).map((note) => note.id)).toEqual(['stored-1']);
    expect((await getNote(stored, 'stored-1'))?.id).toBe('stored-1');
  });
});

describe('newestFirst', () => {
  it('sorts by time, newest first, and keeps ties in the order of their ids', async () => {
    const [base] = await listNotes(config);
    if (!base) throw new Error('no fixture');
    const at = (id: string, createdAt: string) => ({ ...base, id, createdAt });
    const sorted = newestFirst([
      at('b', '2026-12-08T10:00:00.000Z'),
      at('old', '2026-12-07T10:00:00.000Z'),
      at('a', '2026-12-08T10:00:00.000Z'),
      at('new', '2026-12-09T10:00:00.000Z'),
    ]);
    expect(sorted.map((note) => note.id)).toEqual(['new', 'a', 'b', 'old']);
  });
});

describe('listNotes kept between visits', () => {
  afterEach(forgetKept);

  it('opens a note written after the kept list was read', async () => {
    const [base] = await listNotes(config);
    if (!base) throw new Error('no fixture');
    const dataDir = await mkdtemp(join(tmpdir(), 'movers-web-kept-'));
    temp.push(dataDir);
    const kept = loadConfig({ NODE_ENV: 'test', MOVERS_DATA_DIR: dataDir });
    const before = await listNotes(kept);
    await createNoteStore({ dataDir }).save({ ...base, id: 'written-after' });
    expect((await listNotes(kept)).map((note) => note.id)).toEqual(before.map((note) => note.id));
    expect((await getNote(kept, 'written-after'))?.id).toBe('written-after');
  });
});
