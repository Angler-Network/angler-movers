import {
  type Config,
  type Move,
  type Pipeline,
  renderNote,
  terminalMoveNote,
} from '@angler-movers/core';
import type { Out } from '../log.ts';
import { storedNoteLine } from '../stored-note.ts';

const FORCE_HINT = 'Run it again with --force to write a new note.';

export async function explain(
  config: Config,
  pipeline: Pipeline,
  query: string,
  window: Move['window'] | undefined,
  force: boolean,
  out: Out,
  terminal = false,
): Promise<void> {
  const startedAt = Date.now();
  const note = await pipeline.explain(query, window, { force });
  const { coingeckoUrl } = config.attribution;
  out(
    terminal
      ? terminalMoveNote(note, { coingeckoUrl })
      : renderNote(note, 'markdown', { coingeckoUrl }),
  );
  const stored = storedNoteLine(note, startedAt, FORCE_HINT);
  out(
    stored
      ? `\n${stored}`
      : `\nStored as note ${note.id}${note.demo ? ' (demo mode: recorded data)' : ''}.`,
  );
}
