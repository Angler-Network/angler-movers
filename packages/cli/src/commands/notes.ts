import type { Pipeline } from '@angler-movers/core';
import type { Out } from '../log.ts';
import { withOlder } from '../older-line.ts';
import { notesTable } from './lines.ts';

export async function notes(pipeline: Pipeline, out: Out): Promise<void> {
  const stored = await pipeline.store.list();
  const list =
    stored.length === 0 ? 'No notes yet. Run: movers explain <symbol>' : notesTable(stored);
  out(withOlder(list, await pipeline.store.olderCount()));
}
