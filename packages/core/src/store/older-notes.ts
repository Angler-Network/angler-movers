import type { Config } from '../config/config.ts';
import { createEarlyActiveStore } from '../early-active/store.ts';
import { createWhoKnewStore } from '../whoknew/note-store.ts';
import { createNoteStore } from './notes.ts';

export type OlderCounts = { notes: number; whoKnew: number; early: number };

/** How many stored items of each kind an earlier build wrote: they stay on disk and no view shows them. */
export async function countOlder(config: Config): Promise<OlderCounts> {
  const [notes, whoKnew, early] = await Promise.all([
    createNoteStore(config).olderCount(),
    createWhoKnewStore(config).olderCount(),
    createEarlyActiveStore(config).olderCount(),
  ]);
  return { notes, whoKnew, early };
}
