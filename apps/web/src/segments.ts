import type { Evidence } from '@angler-movers/core';
import { formatValue, placeholderPattern, UngroundedNoteError } from './core.ts';

/** `at` is the offset of the segment in the source text: a stable key for rendering. */
export type Segment =
  | { kind: 'text'; at: number; text: string }
  | { kind: 'figure'; at: number; text: string; url: string; id: string };

/**
 * Splits note text at its `{eN}` placeholders. A figure carries the displayed value and the URL of
 * the evidence behind it, so the view links it without reading any markup.
 */
export function toSegments(text: string, evidence: readonly Evidence[]): Segment[] {
  const byId = new Map(evidence.map((item) => [item.id, item]));
  const segments: Segment[] = [];
  let last = 0;
  for (const match of text.matchAll(placeholderPattern())) {
    const id = match[1] ?? '';
    const item = byId.get(id);
    if (!item) throw new UngroundedNoteError(`Unknown evidence id ${id}.`);
    if (match.index > last)
      segments.push({ kind: 'text', at: last, text: text.slice(last, match.index) });
    segments.push({
      kind: 'figure',
      at: match.index,
      text: formatValue(item),
      url: item.source.url,
      id,
    });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ kind: 'text', at: last, text: text.slice(last) });
  return segments;
}

export function toPlainText(segments: readonly Segment[]): string {
  return segments.map((segment) => segment.text).join('');
}
