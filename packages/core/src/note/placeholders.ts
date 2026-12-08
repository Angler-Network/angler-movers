import type { Evidence } from '../model.ts';
import { formatValue } from './format.ts';
import { placeholderPattern } from './grounding.ts';

export class UngroundedNoteError extends Error {
  override name = 'UngroundedNoteError';
}

/** `at` is the offset of the segment in the source text: a stable key for rendering. */
export type NoteSegment =
  | { kind: 'text'; at: number; text: string }
  | { kind: 'figure'; at: number; evidence: Evidence };

export function evidenceById(evidence: readonly Evidence[]): Map<string, Evidence> {
  return new Map(evidence.map((item) => [item.id, item]));
}

/**
 * Splits text at its `{eN}` placeholders, in one pass: a figure is looked up by its whole id, so
 * {e10} never reads as {e1}. Every renderer builds on this, so none reads the placeholders itself.
 */
export function splitPlaceholders(
  text: string,
  byId: ReadonlyMap<string, Evidence>,
): NoteSegment[] {
  const segments: NoteSegment[] = [];
  let last = 0;
  for (const match of text.matchAll(placeholderPattern())) {
    const id = match[1] ?? '';
    const evidence = byId.get(id);
    if (!evidence) throw new UngroundedNoteError(`Unknown evidence id ${id}.`);
    if (match.index > last) {
      segments.push({ kind: 'text', at: last, text: text.slice(last, match.index) });
    }
    segments.push({ kind: 'figure', at: match.index, evidence });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ kind: 'text', at: last, text: text.slice(last) });
  return segments;
}

/** The text as a reader sees it, with each figure written out and no markup. */
export function toPlainText(text: string, byId: ReadonlyMap<string, Evidence>): string {
  return splitPlaceholders(text, byId)
    .map((segment) => (segment.kind === 'text' ? segment.text : formatValue(segment.evidence)))
    .join('');
}
