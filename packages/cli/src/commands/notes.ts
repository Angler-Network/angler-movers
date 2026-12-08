import { evidenceById, type Note, type Pipeline, toPlainText } from '@angler-movers/core';
import { moveLabel } from '../move-label.ts';

export function noteLine(note: Note): string {
  const headline = toPlainText(note.draft.headline, evidenceById(note.evidence));
  return `${note.id}  ${note.createdAt}  ${moveLabel(note.move)}  ${headline}`;
}

export async function notes(pipeline: Pipeline, out: (text: string) => void): Promise<void> {
  const stored = await pipeline.store.list();
  out(
    stored.length === 0
      ? 'No notes yet. Run: movers explain <symbol>'
      : stored.map(noteLine).join('\n'),
  );
}
