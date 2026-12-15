import type { Config } from '@angler-movers/core';
import { callsGrades, createGrader, momentumGrades, NOTE_FORMATS } from '../core.ts';
import { listNotes } from '../notes/notes.ts';

/**
 * The notes the web view shows and the grades that belong to them. A grade of the current format
 * whose note the view does not show (it failed the grounding check) is not shown either. A grade of
 * an earlier format stays: its note text is hidden, not its grade.
 */
export async function loadGrades(config: Config) {
  const notes = await listNotes(config);
  const noteIds = new Set(notes.map((note) => note.id));
  const grades = (await createGrader(config).list()).filter(
    (grade) => grade.format !== NOTE_FORMATS.move || noteIds.has(grade.noteId),
  );
  return { notes, noteIds, grades, momentum: momentumGrades(grades), calls: callsGrades(grades) };
}
