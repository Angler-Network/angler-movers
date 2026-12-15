import type { Config, Note, NoteFixture } from '@angler-movers/core';
import {
  createFollowUpStore,
  createNoteStore,
  llmFixturesDir,
  loadNoteFixtures,
  NOTE_FORMATS,
  newestFirst,
  noteSchema,
  silentSection,
  withoutOffTopicNames,
  withoutRiskAfterCrash,
} from '../core.ts';
import { kept } from '../lib/cache/kept.ts';
import { shown } from '../lib/cache/shown.ts';

/** A fixture has no id of its own: the mint is stable, unique per token and safe in a URL. */
function noteFromFixture(fixture: NoteFixture): Note | undefined {
  // The section of a move with no matching Angler news is built from the evidence, as when the note was written.
  const silent = silentSection(fixture.evidence);
  const parsed = noteSchema.safeParse({
    id: fixture.move.token.mint,
    move: fixture.move,
    draft: fixture.draft,
    evidence: fixture.evidence,
    ...(silent && { sections: [silent] }),
    format: NOTE_FORMATS.move,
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

/**
 * The one place the web view gets its notes: the store the CLI writes to. In demo mode an empty
 * store falls back to the recorded fixtures, so the view is never blank on a first run.
 */
/** Each note with its one-hour check, when one ran: the check is stored apart, the note as it was written. */
async function withFollowUps(config: Config, notes: Note[]): Promise<Note[]> {
  const followUps = new Map(
    (await createFollowUpStore(config).list()).map((item) => [item.noteId, item]),
  );
  return notes.map((note) => {
    const followUp = followUps.get(note.id);
    return followUp ? { ...note, followUp } : note;
  });
}

async function readNotes(config: Config): Promise<Note[]> {
  const stored = await withFollowUps(config, await createNoteStore(config).list());
  const notes = stored.length === 0 && config.demoMode ? await fixtureNotes(config) : stored;
  const words = config.angler.nameContextWords;
  const crashPct = config.backtest.crashPct;
  return newestFirst(
    shown(notes.map((note) => withoutRiskAfterCrash(withoutOffTopicNames(note, words), crashPct))),
  );
}

/** The notes, kept `webHomeCacheSec`: a visit past it is served the kept copy while a new one is read, so no page waits for the store. */
export function listNotes(config: Config): Promise<Note[]> {
  return kept('notes', config.webHomeCacheSec, () => readNotes(config));
}

export async function getNote(config: Config, id: string): Promise<Note | undefined> {
  const found = (await listNotes(config)).find((note) => note.id === id);
  // A note written after the kept copy was read (Ask the agent) is found in the store.
  return found ?? (await readNotes(config)).find((note) => note.id === id);
}
