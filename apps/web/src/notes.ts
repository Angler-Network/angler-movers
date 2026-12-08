import type { Config, Note, NoteFixture } from '@angler-movers/core';
import {
  checkGrounding,
  describeIssues,
  llmFixturesDir,
  loadNoteFixtures,
  noteSchema,
} from './core.ts';

/** A fixture has no id of its own: the mint is stable, unique per token and safe in a URL. */
function noteFromFixture(fixture: NoteFixture): Note | undefined {
  const parsed = noteSchema.safeParse({
    id: fixture.move.token.mint,
    move: fixture.move,
    draft: fixture.draft,
    evidence: fixture.evidence,
    createdAt: fixture.move.detectedAt,
    demo: true,
  });
  if (parsed.success) return parsed.data;
  const problems = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('\n');
  console.warn(`Note ${fixture.move.token.mint} is not shown:\n${problems}`);
  return undefined;
}

/** Newest first; notes of the same moment keep the order of their ids. */
export function newestFirst(notes: readonly Note[]): Note[] {
  return [...notes].sort(
    (a, b) => b.createdAt.localeCompare(a.createdAt) || a.id.localeCompare(b.id),
  );
}

/**
 * The one place the web view gets its notes. It reads the recorded fixtures until the note store
 * lands; the store then replaces this function and nothing else changes.
 */
export async function listNotes(config: Config): Promise<Note[]> {
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  const notes = fixtures.map(noteFromFixture).filter((note) => note !== undefined);
  const grounded = notes.filter((note) => {
    const result = checkGrounding(note.draft, note.evidence);
    if (!result.ok) console.warn(`Note ${note.id} is not shown:\n${describeIssues(result.issues)}`);
    return result.ok;
  });
  return newestFirst(grounded);
}

export async function getNote(config: Config, id: string): Promise<Note | undefined> {
  return (await listNotes(config)).find((note) => note.id === id);
}
