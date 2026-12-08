import type { Pipeline } from '@angler-movers/core';
import type { Out } from '../log.ts';
import { noteLine } from './lines.ts';

export async function notes(pipeline: Pipeline, out: Out): Promise<void> {
  const stored = await pipeline.store.list();
  out(
    stored.length === 0
      ? 'No notes yet. Run: movers explain <symbol>'
      : stored.map(noteLine).join('\n'),
  );
}
