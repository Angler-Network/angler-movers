import { join } from 'node:path';
import type { Config } from '../config/config.ts';
import { createJsonDir, type JsonDir, storedKeys } from '../store/json-dir.ts';
import { type WhoKnewNote, whoKnewNoteSchema } from './note-schema.ts';

export type WhoKnewStore = JsonDir<WhoKnewNote>;

/**
 * A note as a list holds it: without the raw trades of its pools, which only the note's own page
 * shows and which are most of its size. Read the note by its id for them.
 */
export function withoutTrades(note: WhoKnewNote): WhoKnewNote {
  const { trades: _trades, ...rest } = note;
  return rest;
}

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
    withoutTrades,
  );
}
