import { join } from 'node:path';
import type { Config } from '../config/config.ts';
import { type Note, noteSchema } from '../data-model.ts';
import { withCurrentSectionTitle } from '../evidence/silent/section.ts';
import { withTwoDecimalHeldOutRates } from '../grade/calls/held-out-rates.ts';
import type { Results } from '../grade/schema/results-schema.ts';
import { createJsonDir, type JsonDir, storedKeys } from './json-dir.ts';

export { idSchema as noteIdSchema, newestFirst } from './json-dir.ts';

const NOTES_SUBDIR = 'notes';

export type NoteStore = JsonDir<Note>;

/**
 * One JSON file per note in `<dataDir>/notes`, validated with `noteSchema` on every read. A read
 * gives a stored note the section titles of the current wording and, with the results file, the
 * held-out rates with two decimals, so every view shows them the same way.
 */
export function createNoteStore(
  config: Pick<Config, 'dataDir'> & { grade?: { readonly results: Results } },
  warn: (message: string) => void = console.warn,
): NoteStore {
  const current = (note: Note): Note => {
    const titled = withCurrentSectionTitle(note);
    return config.grade ? withTwoDecimalHeldOutRates(titled, config.grade.results) : titled;
  };
  const dir = createJsonDir(
    join(config.dataDir, NOTES_SUBDIR),
    noteSchema,
    warn,
    storedKeys('move'),
    'notes',
  );
  return {
    ...dir,
    list: async () => (await dir.list()).map(current),
    listAllFormats: async () => (await dir.listAllFormats()).map(current),
    get: async (id) => {
      const note = await dir.get(id);
      return note && current(note);
    },
  };
}
