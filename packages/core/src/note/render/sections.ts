import type { Note } from '../../model.ts';
import { checkGrounding, describeIssues } from '../checks/grounding.ts';
import { UngroundedNoteError } from './placeholders.ts';

type Parts = Pick<Note, 'draft' | 'sections'>;

/** Every sentence a note shows: the model's, then those of each section. */
export function allSentences(note: Parts) {
  return [
    ...note.draft.sentences,
    ...(note.sections ?? []).flatMap((section) => section.sentences),
  ];
}

/** Throws unless the draft and every section pass the grounding check against the evidence. */
export function assertGrounded(note: Parts & Pick<Note, 'evidence'>): void {
  const checked = [
    note.draft,
    ...(note.sections ?? []).map(({ title, sentences }) => ({ headline: title, sentences })),
  ];
  for (const part of checked) {
    const grounding = checkGrounding(part, note.evidence);
    if (!grounding.ok) {
      throw new UngroundedNoteError(`Note is not grounded:\n${describeIssues(grounding.issues)}`);
    }
  }
}
