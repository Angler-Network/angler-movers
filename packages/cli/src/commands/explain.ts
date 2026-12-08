import { type Config, type Move, type Pipeline, renderNote } from '@angler-movers/core';
import type { Out } from '../log.ts';
import { storedNoteLine } from '../stored-note.ts';

export async function explain(
  config: Config,
  pipeline: Pipeline,
  query: string,
  window: Move['window'] | undefined,
  out: Out,
): Promise<void> {
  const startedAt = Date.now();
  const note = await pipeline.explain(query, window);
  out(renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl }));
  const stored = storedNoteLine(note, startedAt);
  out(
    stored
      ? `\n${stored}`
      : `\nStored as note ${note.id}${note.demo ? ' (demo mode: recorded data)' : ''}.`,
  );
}
