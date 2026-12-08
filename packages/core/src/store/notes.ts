import { mkdir, readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import { writeFileAtomic } from '../atomic-file.ts';
import type { Config } from '../config.ts';
import { type Note, noteSchema } from '../model.ts';

const NOTES_SUBDIR = 'notes';
const EXTENSION = '.json';

/** An id becomes a file name, so it may hold only characters that cannot leave the folder. */
const noteIdSchema = z.string().regex(/^[A-Za-z0-9_-]{1,64}$/);

export interface NoteStore {
  save(note: Note): Promise<void>;
  /** Newest first. A file that is not a valid note is skipped and reported by name. */
  list(): Promise<Note[]>;
  get(id: string): Promise<Note | undefined>;
}

/** Newest first; notes of the same moment keep the order of their ids. */
export function newestFirst(notes: readonly Note[]): Note[] {
  return [...notes].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
}

async function readNote(path: string): Promise<Note | undefined> {
  try {
    const parsed = noteSchema.safeParse(JSON.parse(await readFile(path, 'utf8')));
    return parsed.success ? parsed.data : undefined;
  } catch {
    return undefined;
  }
}

/** One JSON file per note in `<dataDir>/notes`, validated with `noteSchema` on every read. */
export function createNoteStore(
  config: Pick<Config, 'dataDir'>,
  warn: (message: string) => void = console.warn,
): NoteStore {
  const dir = join(config.dataDir, NOTES_SUBDIR);
  const fileOf = (id: string) => join(dir, `${id}${EXTENSION}`);

  return {
    async save(note) {
      const parsed = noteSchema.parse(note);
      noteIdSchema.parse(parsed.id);
      await mkdir(dir, { recursive: true });
      await writeFileAtomic(fileOf(parsed.id), `${JSON.stringify(parsed, null, 2)}\n`);
    },

    async list() {
      let names: string[];
      try {
        names = (await readdir(dir)).filter((name) => name.endsWith(EXTENSION));
      } catch {
        return [];
      }
      const notes = await Promise.all(
        names.map(async (name) => {
          const note = await readNote(join(dir, name));
          if (!note) warn(`store: skipped ${name}: not a valid note`);
          return note;
        }),
      );
      return newestFirst(notes.filter((note) => note !== undefined));
    },

    async get(id) {
      if (!noteIdSchema.safeParse(id).success) return undefined;
      return readNote(fileOf(id));
    },
  };
}
