import type { Config } from '../config/config.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { createNoteStore } from '../store/index.ts';
import { type FollowUpRun, followUpDue } from './run.ts';
import { createFollowUpStore } from './store.ts';

export { FOLLOW_UP_LABELS, OUTCOME_TEXT } from './build.ts';
export { aboutToken, classify } from './classify.ts';
export { type FollowUpRun, followUpDue } from './run.ts';
export { createFollowUpStore, createMemoryFollowUpStore, type FollowUpStore } from './store.ts';

export interface FollowUps {
  /** Checks the notes that are due once and stores the result. */
  run(options?: { warn?: (message: string) => void; signal?: AbortSignal }): Promise<FollowUpRun>;
}

const NONE: FollowUpRun = { checked: [], waiting: 0, deferred: 0, failed: 0 };

/**
 * One instance per process. Demo mode checks nothing: the recorded news holds no time an item
 * entered the feed, so every check would end as "Result unclear.".
 */
export function createFollowUps(config: Config): FollowUps {
  const attempts = new Map<string, number>();
  const notes = createNoteStore(config);
  const store = createFollowUpStore(config);
  const news = createNewsSource(config);
  return {
    async run({ warn = console.warn, signal } = {}) {
      if (config.demoMode) return NONE;
      return followUpDue(await notes.listAllFormats(), {
        config,
        news,
        store,
        now: new Date(),
        attempts,
        signal,
        warn,
      });
    },
  };
}
