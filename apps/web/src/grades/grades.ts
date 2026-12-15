import type { Config } from '@angler-movers/core';
import { callsGrades, createGrader, momentumGrades, NOTE_FORMATS } from '../core.ts';
import { kept } from '../lib/cache/kept.ts';
import { listNotes } from '../notes/notes.ts';

/**
 * The notes the web view shows and the grades that belong to them. A grade of the current format
 * whose note the view does not show (it failed the grounding check) is not shown either. A grade of
 * an earlier format stays: its note text is hidden, not its grade.
 */
async function readGrades(config: Config) {
  const notes = await listNotes(config);
  const noteIds = new Set(notes.map((note) => note.id));
  const grades = (await createGrader(config).list()).filter(
    (grade) => grade.format !== NOTE_FORMATS.move || noteIds.has(grade.noteId),
  );
  return { notes, noteIds, grades, momentum: momentumGrades(grades), calls: callsGrades(grades) };
}

/** `readGrades`, kept `webHomeCacheSec`: a visit past it is served the kept copy while a new one is read, so the page does not wait for the grade files. */
export function loadGrades(config: Config) {
  return kept('grades', config.webHomeCacheSec, () => readGrades(config));
}
