import type { Evidence, Note, NoteDraft } from '../../data-model.ts';
import { ATTRIBUTION_TEXT, citedSources, showsCoingecko } from './cited.ts';
import { DIALECTS, type Dialect, type NoteFormat } from './dialects.ts';
import { evidenceById, splitPlaceholders, toPlainText } from './placeholders.ts';
import { assertGrounded } from './sections.ts';

export type RenderOptions = {
  coingeckoUrl: string;
  /** Figures are plain text and each sentence keeps one link per source page: a shorter message. */
  compact?: boolean;
  /** False when the channel shows the headline itself (an embed title): the render starts at the first sentence. */
  headline?: boolean;
  /** The note was written from recorded fixtures: the post says so, as the web view does. */
  demo?: boolean;
};

export const DEMO_POST_TEXT = 'Demo data: recorded fixtures, not live data.';

const FULL_NOTE_TEXT = 'Full note';
export const SHORT_POST_TEXT =
  'Shortened to fit the channel limit: the full note has more figures and every source.';

function fillPlaceholders(
  text: string,
  byId: Map<string, Evidence>,
  dialect: Dialect,
  linkFigures = true,
): string {
  return splitPlaceholders(text, byId)
    .map((segment) => {
      if (segment.kind === 'text') return dialect.text(segment.text);
      const { shown } = segment;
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

/** The headline as plain text, for a channel field that shows no markup. */
export function plainHeadline(note: Pick<Note, 'draft' | 'sections' | 'evidence'>): string {
  assertGrounded(note);
  return toPlainText(note.draft.headline, evidenceById(note.evidence));
}

/** Renders a grounded note; refuses a note that fails the grounding check. */
export function renderNote(
  note: Pick<Note, 'draft' | 'sections' | 'evidence'>,
  format: NoteFormat,
  options: RenderOptions,
): string {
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
    ...(options.headline === false
      ? []
      : [dialect.bold(fillPlaceholders(note.draft.headline, byId, dialect))]),
    ...(options.demo ? [dialect.text(DEMO_POST_TEXT)] : []),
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
 * headline keeps its figure links. `keep` names the sentences (by index) that stay, as they must in
 * a post that stands alone: the finding of a Who knew note (the news, the flow before it, the
 * buyers, the price after) with its coverage and limits. With `compact` they show figures without
 * a link each, and one link per source page; without it each figure keeps its link. The rest stays
 * in the full note.
 */
export function renderBrief(
  note: Pick<Note, 'draft' | 'sections' | 'evidence'>,
  format: NoteFormat,
  options: {
    coingeckoUrl: string;
    noteUrl?: string | undefined;
    keep?: readonly number[];
    headline?: boolean;
    compact?: boolean;
    demo?: boolean;
  },
): string {
  assertGrounded(note);
  const dialect = DIALECTS[format];
  const byId = evidenceById(note.evidence);
  const kept = (options.keep ?? []).flatMap((index) => note.draft.sentences[index] ?? []);
  const blocks =
    options.headline === false
      ? []
      : [dialect.bold(fillPlaceholders(note.draft.headline, byId, dialect))];
  if (options.demo) blocks.push(dialect.text(DEMO_POST_TEXT));
  if (kept.length > 0) {
    blocks.push(
      kept
        .map(
          (sentence) =>
            fillPlaceholders(sentence.text, byId, dialect, !options.compact) +
            sourceLinks(sentence.evidence, byId, dialect),
        )
        .join('\n'),
    );
  }
  blocks.push(dialect.text(SHORT_POST_TEXT));
  if (options.noteUrl) blocks.push(dialect.link(FULL_NOTE_TEXT, options.noteUrl));
  // A short post still stands for a note built on CoinGecko data: it carries the attribution too.
  if (note.evidence.some((item) => item.source.provider === 'coingecko')) {
    blocks.push(dialect.link(ATTRIBUTION_TEXT, options.coingeckoUrl));
  }
  return blocks.join('\n\n');
}
