import { join } from 'node:path';
import type { Config } from '../../config/config.ts';
import { errorName } from '../../util/error-name.ts';
import { MS_PER_SEC } from '../../util/time.ts';
import type { Analyzer } from '../analysis/analyzer.ts';
import { createRetitle } from '../analysis/retitle.ts';
import type { WhoKnewStore } from '../note-store.ts';
import { recordedEvent } from './demo-notes.ts';
import { runFirstPublicationBackfill } from './first-publication-backfill.ts';
import { openPending } from './pending.ts';
import { createWatcher, type Watcher, type WatcherOptions } from './watcher.ts';

/** The watcher of the config's mode. It resumes the events a stop left pending; live mode also starts the first publication backfill. */
export async function startWatcher(
  config: Config,
  deps: { analyzer: Analyzer; store: WhoKnewStore },
  options: Pick<WatcherOptions, 'log' | 'signal' | 'onNote'>,
): Promise<Watcher> {
  const { analyzer, store } = deps;
  const pending = await openPending(join(config.dataDir, config.whoKnew.pendingFile));
  const watcher = createWatcher({
    ...options,
    analyzer,
    store,
    pending,
    delaySec: config.whoKnew.analysisDelaySec,
    refreshLagSec: config.prenews.indexLagSec,
    refreshTries: config.whoKnew.refreshTries,
    refreshRetrySec: config.whoKnew.refreshRetrySec,
    demo: config.demoMode,
    maxPerHour: config.whoKnew.maxPerHour,
    accept: async (event) =>
      !config.demoMode || (await recordedEvent(config, event)) || 'no recorded trades in demo mode',
    retitle: createRetitle(config),
  });
  watcher.resume();
  if (!config.demoMode) {
    runFirstPublicationBackfill({
      store,
      check: (note) => analyzer.firstPublication(note),
      attempts: new Map(),
      maxPerPass: config.grade.maxPerRun,
      maxAttempts: config.grade.maxAttempts,
      log: options.log,
      intervalMs: config.arrival.pollIntervalSec * MS_PER_SEC,
      signal: options.signal,
    }).catch((error: unknown) =>
      options.log.warn(`whoknew: first publication backfill stopped: ${errorName(error)}`),
    );
  }
  return watcher;
}
