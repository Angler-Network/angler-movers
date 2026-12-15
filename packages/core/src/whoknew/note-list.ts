import type { Config } from '../config/config.ts';
import { byPublication, flowFirst, type WhoKnewNote } from './note-schema.ts';
import type { WhoKnewStore } from './note-store.ts';

export interface NoteList {
  list(): Promise<WhoKnewNote[]>;
  get(id: string): Promise<WhoKnewNote | undefined>;
}

/** The stored notes, plus in demo mode the notes of the recorded news event. */
export function createNoteList(
  config: Pick<Config, 'demoMode'>,
  store: WhoKnewStore,
  demoNotes: () => Promise<WhoKnewNote[]>,
): NoteList {
  return {
    async list() {
      const stored = await store.list();
      if (!config.demoMode) return flowFirst(byPublication(stored));
      const known = new Set(stored.map((note) => note.id));
      const recorded = (await demoNotes()).filter((note) => !known.has(note.id));
      return flowFirst(byPublication([...stored, ...recorded]));
    },
    async get(id) {
      return (
        (await store.get(id)) ??
        (config.demoMode ? (await demoNotes()).find((n) => n.id === id) : undefined)
      );
    },
  };
}
