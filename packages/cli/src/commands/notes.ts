import type { Pipeline } from '@angler-movers/core';
import type { Out } from '../log.ts';
import { withOlder } from '../older.ts';
import { noteLine } from './lines.ts';

export async function notes(pipeline: Pipeline, out: Out): Promise<void> {
  const stored = await pipeline.store.list();
  const list =
    stored.length === 0
      ? 'No notes yet. Run: movers explain <symbol>'
      : stored.map(noteLine).join('\n');
  out(withOlder(list, await pipeline.store.olderCount()));
}
