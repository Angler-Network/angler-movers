import { join } from 'node:path';
import type { Config } from '../config.ts';
import { type Note, noteSchema } from '../model.ts';
import { withCurrentSectionTitle } from '../silent/section.ts';
import { createJsonDir, type JsonDir, storedKeys } from './json-dir.ts';

export { idSchema as noteIdSchema, newestFirst } from './json-dir.ts';

const NOTES_SUBDIR = 'notes';

export type NoteStore = JsonDir<Note>;

/**
 * One JSON file per note in `<dataDir>/notes`, validated with `noteSchema` on every read. A read
 * gives a stored note the section titles of the current wording, so every view shows them.
 */
export function createNoteStore(
  config: Pick<Config, 'dataDir'>,
  warn: (message: string) => void = console.warn,
): NoteStore {
  const dir = createJsonDir(
    join(config.dataDir, NOTES_SUBDIR),
    noteSchema,
    warn,
    storedKeys('move'),
    'notes',
  );
  return {
    ...dir,
    list: async () => (await dir.list()).map(withCurrentSectionTitle),
    listAllFormats: async () => (await dir.listAllFormats()).map(withCurrentSectionTitle),
    get: async (id) => {
      const note = await dir.get(id);
      return note && withCurrentSectionTitle(note);
    },
  };
}
