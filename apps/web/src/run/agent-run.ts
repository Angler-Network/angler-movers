import type { AgentRun, Config, RunLog } from '@angler-movers/core';
import { readRunLog, runsFromNotes } from '../core.ts';
import { listNotes } from '../notes/notes.ts';

/** What the home page strip shows: the log of the move watcher, or runs read back from the notes. */
export interface AgentView extends RunLog {
  /** The runs are read from stored notes: the watcher has written no log here. */
  fromNotes: boolean;
  demo: boolean;
  /** The time of the server, so a browser with a wrong clock still counts the right seconds. */
  now: string;
  refreshSec: number;
  /** The newest run that wrote a note: what the strip shows when no run is going and the last ones wrote none. */
  lastNote?: AgentRun | undefined;
}

const wroteNote = (run: AgentRun) => run.outcome?.kind === 'note';

export async function agentView(config: Config): Promise<AgentView> {
  const log = await readRunLog(config);
  const empty = !log.current && log.finished.length === 0;
  const fromNotes = async () =>
    runsFromNotes(await listNotes(config), {
      keep: config.run.keep,
      gradeDelaySec: config.grade.delaySec,
    });
  const finished: AgentRun[] = empty ? await fromNotes() : log.finished;
  const lastNote = finished.find(wroteNote) ?? (await fromNotes()).find(wroteNote);
  return {
    ...log,
    finished,
    ...(lastNote && { lastNote }),
    fromNotes: empty,
    demo: config.demoMode,
    now: new Date().toISOString(),
    refreshSec: config.run.refreshSec,
  };
}
