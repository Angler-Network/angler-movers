import { type Config, type Pipeline, renderNote } from '@angler-movers/core';
import type { Out } from '../log.ts';

export async function explain(
  config: Config,
  pipeline: Pipeline,
  query: string,
  out: Out,
): Promise<void> {
  const note = await pipeline.explain(query);
  out(renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl }));
  out(`\nStored as note ${note.id}${note.demo ? ' (demo mode: recorded data)' : ''}.`);
}
