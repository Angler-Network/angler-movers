import type { Evidence, Note, NoteDraft } from '../model.ts';
import { ATTRIBUTION_TEXT, citedSources, showsCoingecko } from './cited.ts';
import { DIALECTS, type Dialect, type NoteFormat } from './dialects.ts';
import { formatValue } from './format.ts';
import { evidenceById, splitPlaceholders } from './placeholders.ts';
import { assertGrounded } from './sections.ts';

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
  assertGrounded(note);
  const dialect = DIALECTS[format];
  const byId = evidenceById(note.evidence);
  const lines = (sentences: NoteDraft['sentences']) =>
    sentences
      .map(
        (sentence) =>
          fillPlaceholders(sentence.text, byId, dialect) +
          sourceLinks(sentence.evidence, byId, dialect),
      )
      .join('\n');

  const blocks = [
    dialect.bold(fillPlaceholders(note.draft.headline, byId, dialect)),
    lines(note.draft.sentences),
    ...(note.sections ?? []).map(
      (section) => `${dialect.bold(dialect.text(section.title))}\n${lines(section.sentences)}`,
    ),
  ];
  if (showsCoingecko(note)) {
    blocks.push(dialect.link(ATTRIBUTION_TEXT, options.coingeckoUrl));
  }
  return blocks.join('\n\n');
}
