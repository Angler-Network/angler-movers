import type { Note } from '../../model.ts';
import { placeholderIds } from '../checks/grounding.ts';
import { ATTRIBUTION_TEXT, showsCoingecko } from './cited.ts';
import { evidenceById, toPlainText } from './placeholders.ts';
import { DEMO_POST_TEXT } from './render.ts';
import { assertGrounded } from './sections.ts';
import { clean, sourceBook } from './terminal-text.ts';

/**
 * A note as text for a terminal: the headline first, each sentence in plain words with the numbers
 * of the pages it rests on, then the numbered sources and the CoinGecko line. The Markdown form
 * holds the same sentences with a link on every figure.
 */
export function terminalMoveNote(
  note: Pick<Note, 'draft' | 'sections' | 'evidence'> & { demo?: boolean | undefined },
  options: { coingeckoUrl: string },
): string {
  assertGrounded(note);
  const byId = evidenceById(note.evidence);
  const book = sourceBook(byId);
  const sentences = (list: Note['draft']['sentences']) =>
    list.map(
      (sentence) =>
        `${clean(toPlainText(sentence.text, byId))}${book.cite([...sentence.evidence, ...placeholderIds(sentence.text)])}`,
    );
  const lines = [
    clean(toPlainText(note.draft.headline, byId)),
    ...(note.demo ? [DEMO_POST_TEXT] : []),
    '',
    ...sentences(note.draft.sentences),
  ];
  for (const section of note.sections ?? []) {
    lines.push('', section.title, ...sentences(section.sentences));
  }
  lines.push('', 'Sources', ...book.list());
  if (showsCoingecko(note)) lines.push('', `${ATTRIBUTION_TEXT}: ${options.coingeckoUrl}`);
  return lines.join('\n');
}
