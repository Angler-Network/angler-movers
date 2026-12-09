import { join } from 'node:path';
import type { Config } from '../config.ts';
import { createJsonDir, type JsonDir, storedKeys } from '../store/json-dir.ts';
import { type WhoKnewNote, whoKnewNoteSchema } from './model.ts';

export type WhoKnewStore = JsonDir<WhoKnewNote>;

/** One JSON file per note in `<dataDir>/whoknew`, validated on every read. */
export function createWhoKnewStore(
  config: Pick<Config, 'dataDir' | 'whoKnew'>,
  warn: (message: string) => void = console.warn,
): WhoKnewStore {
  return createJsonDir(
    join(config.dataDir, config.whoKnew.storeSubdir),
    whoKnewNoteSchema,
    warn,
    storedKeys('whoknew'),
    'whoknew',
  );
}
