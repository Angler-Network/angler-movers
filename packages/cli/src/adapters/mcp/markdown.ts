import {
  ATTRIBUTION_TEXT,
  type Config,
  type Evidence,
  evidenceById,
  formatValue,
  type Move,
  moveSchema,
  type Note,
  PROVIDER_NAMES,
  toPlainText,
} from '@angler-movers/core';
import { z } from 'zod';
import { moveLabel } from '../../move-label.ts';

/** CoinGecko data is attributed wherever it is shown. */
export function attributed(markdown: string, config: Pick<Config, 'attribution'>): string {
  return `${markdown}\n\n[${ATTRIBUTION_TEXT}](${config.attribution.coingeckoUrl})`;
}

export function movesMarkdown(moves: readonly Move[]): string {
  if (moves.length === 0) return 'No new moves.';
  return moves
    .map((move) => `- ${moveLabel(move)} (${move.trigger}), mint ${move.token.mint}`)
    .join('\n');
}

export function evidenceMarkdown(move: Move, evidence: readonly Evidence[]): string {
  const lines = evidence.map(({ id, kind, label, value, unit, source }) => {
    const shown = formatValue({ kind, value, unit });
    return `- ${id} ${label}: ${shown} ([${PROVIDER_NAMES[source.provider]}](${source.url}))`;
  });
  return [`Evidence for ${moveLabel(move)}`, ...lines].join('\n');
}

export const noteSummarySchema = z.object({
  id: z.string(),
  createdAt: z.iso.datetime(),
  demo: z.boolean(),
  move: moveSchema,
  headline: z.string(),
});
export type NoteSummary = z.infer<typeof noteSummarySchema>;

export function noteSummary(note: Note): NoteSummary {
  return {
    id: note.id,
    createdAt: note.createdAt,
    demo: note.demo,
    move: note.move,
    headline: toPlainText(note.draft.headline, evidenceById(note.evidence)),
  };
}

export function notesMarkdown(summaries: readonly NoteSummary[]): string {
  if (summaries.length === 0) return 'No notes yet. Call explain_token first.';
  return summaries
    .map((s) => `- ${s.id} ${moveLabel(s.move)} (mint ${s.move.token.mint}): ${s.headline}`)
    .join('\n');
}
