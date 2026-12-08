import type { Config } from './config.ts';
import { createEarlyActiveStore } from './early/store.ts';
import { createGradeStore } from './grade/store.ts';
import { createNoteStore } from './store/notes.ts';
import { createWhoKnewStore } from './whoknew/store.ts';

export type OlderCounts = { notes: number; whoKnew: number; early: number; grades: number };

/** How many stored items of each kind an earlier build wrote: they stay on disk and no view shows them. */
export async function countOlder(config: Config): Promise<OlderCounts> {
  const [notes, whoKnew, early, grades] = await Promise.all([
    createNoteStore(config).olderCount(),
    createWhoKnewStore(config).olderCount(),
    createEarlyActiveStore(config).olderCount(),
    createGradeStore(config).olderCount(),
  ]);
  return { notes, whoKnew, early, grades };
}
