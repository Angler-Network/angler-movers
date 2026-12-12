import type { AgentRun, Config, RunLog } from '@angler-movers/core';
import { readRunLog, runsFromNotes } from './core.ts';
import { listNotes } from './notes.ts';

/** What the home page strip shows: the log of the move watcher, or runs read back from the notes. */
export interface AgentView extends RunLog {
  /** The runs are read from stored notes: the watcher has written no log here. */
  fromNotes: boolean;
  demo: boolean;
  /** The time of the server, so a browser with a wrong clock still counts the right seconds. */
  now: string;
  refreshSec: number;
}

export async function agentView(config: Config): Promise<AgentView> {
  const log = await readRunLog(config);
  const empty = !log.current && log.finished.length === 0;
  const finished: AgentRun[] = empty
    ? runsFromNotes(await listNotes(config), {
        keep: config.run.keep,
        gradeDelaySec: config.grade.delaySec,
      })
    : log.finished;
  return {
    ...log,
    finished,
    fromNotes: empty,
    demo: config.demoMode,
    now: new Date().toISOString(),
    refreshSec: config.run.refreshSec,
  };
}
