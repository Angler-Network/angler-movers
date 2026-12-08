import { type Config, type Pipeline, renderNote } from '@angler-movers/core';

export async function explain(
  config: Config,
  pipeline: Pipeline,
  query: string,
  out: (text: string) => void,
): Promise<void> {
  const note = await pipeline.explain(query);
  out(renderNote(note, 'markdown', { coingeckoUrl: config.attribution.coingeckoUrl }));
  out(`\nStored as note ${note.id}${note.demo ? ' (demo mode: recorded data)' : ''}.`);
}
