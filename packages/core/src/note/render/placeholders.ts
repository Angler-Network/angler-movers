import type { Evidence } from '../../model.ts';
import { placeholderPattern } from '../checks/grounding.ts';
import { formatValue } from './format.ts';

export class UngroundedNoteError extends Error {
  override name = 'UngroundedNoteError';
}

/** `at` is the offset of the segment in the source text: a stable key for rendering. */
export type NoteSegment =
  | { kind: 'text'; at: number; text: string }
  | { kind: 'figure'; at: number; evidence: Evidence; shown: string };

export function evidenceById(evidence: readonly Evidence[]): Map<string, Evidence> {
  return new Map(evidence.map((item) => [item.id, item]));
}

/** A direction word right before a change: it already says up or down, so the figure needs no sign. */
const DIRECTION_BEFORE =
  /\b(?:up|down|rose|fell|gained?|lost|drop(?:ped)?|climbed|jumped|surged|slid|declined?|increased?|decreased?|higher|lower)(?:\s+by)?\s+(?:about\s+|roughly\s+)?$/i;
const SIGN = /^[+\-\u2212]/;
/** A unit word right after a figure that already shows its unit. */
const UNIT_AFTER: Partial<Record<Evidence['unit'], RegExp>> = {
  pct: /^\s*(?:percent|per cent|percentage points?)\b/i,
  usd: /^\s*(?:USD|US dollars?|dollars?)\b/i,
};

/**
 * The figure as written next to its words. The text around a figure is the model's, the figure is
 * the stored value: where the words already carry the direction ("fell {e1}") or the unit
 * ("{e1} percent"), the figure is not signed twice and the unit is not said twice.
 */
function fitFigure(segments: NoteSegment[]): NoteSegment[] {
  const out = segments.map((segment) => ({ ...segment }));
  out.forEach((segment, index) => {
    if (segment.kind !== 'figure') return;
    const { evidence } = segment;
    const before = out[index - 1];
    if (
      evidence.unit === 'pct' &&
      evidence.kind === 'price_change' &&
      before?.kind === 'text' &&
      DIRECTION_BEFORE.test(before.text)
    ) {
      segment.shown = segment.shown.replace(SIGN, '');
    }
    const after = out[index + 1];
    const unit = UNIT_AFTER[evidence.unit];
    if (unit && after?.kind === 'text') after.text = after.text.replace(unit, '');
  });
  return out;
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
    segments.push({ kind: 'figure', at: match.index, evidence, shown: formatValue(evidence) });
    last = match.index + match[0].length;
  }
  if (last < text.length) segments.push({ kind: 'text', at: last, text: text.slice(last) });
  return fitFigure(segments);
}

/** The text as a reader sees it, with each figure written out and no markup. */
export function toPlainText(text: string, byId: ReadonlyMap<string, Evidence>): string {
  return splitPlaceholders(text, byId)
    .map((segment) => (segment.kind === 'text' ? segment.text : segment.shown))
    .join('');
}
