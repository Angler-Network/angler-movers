import { join } from 'node:path';
import type { Config } from '../config.ts';
import { type Note, noteSchema } from '../model.ts';
import { createJsonDir, type JsonDir, storedKeys } from './json-dir.ts';

export { idSchema as noteIdSchema, newestFirst } from './json-dir.ts';

const NOTES_SUBDIR = 'notes';

export type NoteStore = JsonDir<Note>;

/** One JSON file per note in `<dataDir>/notes`, validated with `noteSchema` on every read. */
export function createNoteStore(
  config: Pick<Config, 'dataDir'>,
  warn: (message: string) => void = console.warn,
): NoteStore {
  return createJsonDir(
    join(config.dataDir, NOTES_SUBDIR),
    noteSchema,
    warn,
    storedKeys('move'),
    'notes',
  );
}
