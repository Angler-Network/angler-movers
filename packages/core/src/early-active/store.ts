import { join } from 'node:path';
import type { Config } from '../config/config.ts';
import { createJsonDir, type JsonDir, storedKeys } from '../store/json-dir.ts';
import { type EarlyActiveNote, earlyActiveNoteSchema } from './note/note-schema.ts';

export type EarlyActiveStore = JsonDir<EarlyActiveNote>;

/** One JSON file per note in `<dataDir>/early-active`, validated on every read. */
export function createEarlyActiveStore(
  config: Pick<Config, 'dataDir' | 'early'>,
  warn: (message: string) => void = console.warn,
): EarlyActiveStore {
  return createJsonDir(
    join(config.dataDir, config.early.storeSubdir),
    earlyActiveNoteSchema,
    warn,
    storedKeys('whoknew'),
    'early',
  );
}
