import type { Evidence, Note } from '../model.ts';
import { ATTRIBUTION_TEXT, citedSources, showsCoingecko } from './cited.ts';
import { DIALECTS, type Dialect, type NoteFormat } from './dialects.ts';
import { formatValue } from './format.ts';
import { checkGrounding, describeIssues } from './grounding.ts';
import { evidenceById, splitPlaceholders, UngroundedNoteError } from './placeholders.ts';

export type RenderOptions = { coingeckoUrl: string };

function fillPlaceholders(text: string, byId: Map<string, Evidence>, dialect: Dialect): string {
  return splitPlaceholders(text, byId)
    .map((segment) =>
      segment.kind === 'text'
        ? dialect.text(segment.text)
        : dialect.link(formatValue(segment.evidence), segment.evidence.source.url),
    )
    .join('');
}

function sourceLinks(
  ids: readonly string[],
  byId: Map<string, Evidence>,
  dialect: Dialect,
): string {
  const links = citedSources(ids, byId).map(({ name, url }) => dialect.link(name, url));
  return links.length > 0 ? ` (${links.join(', ')})` : '';
}

/** Renders a grounded note; refuses a note that fails the grounding check. */
export function renderNote(note: Note, format: NoteFormat, options: RenderOptions): string {
  const grounding = checkGrounding(note.draft, note.evidence);
  if (!grounding.ok) {
    throw new UngroundedNoteError(`Note is not grounded:\n${describeIssues(grounding.issues)}`);
  }
  const dialect = DIALECTS[format];
  const byId = evidenceById(note.evidence);

  const blocks = [
    dialect.bold(fillPlaceholders(note.draft.headline, byId, dialect)),
    note.draft.sentences
      .map(
        (sentence) =>
          fillPlaceholders(sentence.text, byId, dialect) +
          sourceLinks(sentence.evidence, byId, dialect),
      )
      .join('\n'),
  ];
  if (showsCoingecko(note)) {
    blocks.push(dialect.link(ATTRIBUTION_TEXT, options.coingeckoUrl));
  }
  return blocks.join('\n\n');
}
