import { cp, mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { llmFixturesDir, loadConfig, loadNoteFixtures, noteFixtureSchema } from './core.ts';
import { getNote, listNotes, newestFirst } from './notes.ts';

const config = loadConfig({ NODE_ENV: 'test' });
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

    const shown = await listNotes(loadConfig({ NODE_ENV: 'test', MOVERS_FIXTURES_DIR: root }));
    expect(shown).toHaveLength(files.length - 1);
    expect(shown.map((note) => note.id)).not.toContain(fixture.move.token.mint);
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
