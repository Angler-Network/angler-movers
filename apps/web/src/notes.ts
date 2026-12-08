import type { Config, Note, NoteFixture } from '@angler-movers/core';
import {
  checkGrounding,
  createNoteStore,
  describeIssues,
  llmFixturesDir,
  loadNoteFixtures,
  newestFirst,
  noteSchema,
  silentSection,
} from './core.ts';

/** A fixture has no id of its own: the mint is stable, unique per token and safe in a URL. */
function noteFromFixture(fixture: NoteFixture): Note | undefined {
  // The section of a silent move is built from the evidence, as when the note was written.
  const silent = silentSection(fixture.evidence);
  const parsed = noteSchema.safeParse({
    id: fixture.move.token.mint,
    move: fixture.move,
    draft: fixture.draft,
    evidence: fixture.evidence,
    ...(silent && { sections: [silent] }),
    createdAt: fixture.move.detectedAt,
    demo: true,
  });
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
  console.warn(`Note ${fixture.move.token.mint} is not shown:\n${problems}`);
  return undefined;
}

async function fixtureNotes(config: Config): Promise<Note[]> {
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  return fixtures.map(noteFromFixture).filter((note) => note !== undefined);
}

function grounded(notes: readonly Note[]): Note[] {
  return notes.filter((note) => {
    const result = checkGrounding(note.draft, note.evidence);
    if (!result.ok) console.warn(`Note ${note.id} is not shown:\n${describeIssues(result.issues)}`);
    return result.ok;
  });
}

/**
 * The one place the web view gets its notes: the store the CLI writes to. In demo mode an empty
 * store falls back to the recorded fixtures, so the view is never blank for a judge.
 */
export async function listNotes(config: Config): Promise<Note[]> {
  const stored = await createNoteStore(config).list();
  const notes = stored.length === 0 && config.demoMode ? await fixtureNotes(config) : stored;
  return newestFirst(grounded(notes));
}

export async function getNote(config: Config, id: string): Promise<Note | undefined> {
  return (await listNotes(config)).find((note) => note.id === id);
}
