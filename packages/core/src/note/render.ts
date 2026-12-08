import type { Evidence, Note, NoteDraft } from '../model.ts';
import { ATTRIBUTION_TEXT, citedSources, showsCoingecko } from './cited.ts';
import { DIALECTS, type Dialect, type NoteFormat } from './dialects.ts';
import { formatValue } from './format.ts';
import { evidenceById, splitPlaceholders } from './placeholders.ts';
import { assertGrounded } from './sections.ts';

export type RenderOptions = {
  coingeckoUrl: string;
  /** Figures are plain text and each sentence keeps one link per source page: a shorter message. */
  compact?: boolean;
};

const FULL_NOTE_TEXT = 'Full note';

function fillPlaceholders(
  text: string,
  byId: Map<string, Evidence>,
  dialect: Dialect,
  linkFigures = true,
): string {
  return splitPlaceholders(text, byId)
    .map((segment) => {
      if (segment.kind === 'text') return dialect.text(segment.text);
      const shown = formatValue(segment.evidence);
      return linkFigures ? dialect.link(shown, segment.evidence.source.url) : dialect.text(shown);
    })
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
          fillPlaceholders(sentence.text, byId, dialect, !options.compact) +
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

/**
 * The headline with a link to the full note, for a channel whose limit the full text exceeds. The
 * headline keeps its figure links; the sections and the sources stay in the full note.
 */
export function renderBrief(
  note: Note,
  format: NoteFormat,
  options: { coingeckoUrl: string; noteUrl?: string | undefined },
): string {
  assertGrounded(note);
  const dialect = DIALECTS[format];
  const byId = evidenceById(note.evidence);
  const blocks = [dialect.bold(fillPlaceholders(note.draft.headline, byId, dialect))];
  if (options.noteUrl) blocks.push(dialect.link(FULL_NOTE_TEXT, options.noteUrl));
  if (showsCoingecko({ ...note, draft: { ...note.draft, sentences: [] }, sections: [] })) {
    blocks.push(dialect.link(ATTRIBUTION_TEXT, options.coingeckoUrl));
  }
  return blocks.join('\n\n');
}
