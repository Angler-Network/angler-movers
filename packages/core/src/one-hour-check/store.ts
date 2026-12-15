import { join } from 'node:path';
import type { Config } from '../config/config.ts';
import { type FollowUp, followUpSchema } from '../data-model.ts';
import { createJsonDir, newestBy } from '../store/index.ts';

const FOLLOW_UPS_SUBDIR = 'followups';

export interface FollowUpStore {
  has(noteId: string): Promise<boolean>;
  save(followUp: FollowUp): Promise<void>;
  list(): Promise<FollowUp[]>;
}

const keys = {
  id: (followUp: FollowUp) => followUp.noteId,
  at: (followUp: FollowUp) => followUp.checkedAt,
  current: () => true,
};

/** One JSON file per checked note in `<dataDir>/followups`: the note file itself is never written again. */
export function createFollowUpStore(
  config: Pick<Config, 'dataDir'>,
  warn: (message: string) => void = console.warn,
): FollowUpStore {
  const dir = createJsonDir(
    join(config.dataDir, FOLLOW_UPS_SUBDIR),
    followUpSchema,
    warn,
    keys,
    'followups',
  );
  return {
    has: dir.exists,
    save: dir.save,
    list: dir.list,
  };
}

/** For tests and for a run that must not write. */
export function createMemoryFollowUpStore(): FollowUpStore {
  const items = new Map<string, FollowUp>();
  return {
    has: async (noteId) => items.has(noteId),
    save: async (followUp) => void items.set(followUp.noteId, followUp),
    list: async () => newestBy([...items.values()], keys),
  };
}
