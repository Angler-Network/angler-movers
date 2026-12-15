import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { z } from 'zod';
import type { Config } from '../config/config.ts';
import { evidenceSchema, moveSchema, noteDraftSchema } from '../data-model.ts';
import { BASE58_ADDRESS } from '../util/address.ts';

const DEFAULT_FIXTURES_DIR = join(import.meta.dirname, '..', '..', 'fixtures');
const LLM_SUBDIR = 'llm';

/** A recorded run: the move, the evidence the model saw, and the draft it wrote. */
export const noteFixtureSchema = z.object({
  move: moveSchema,
  evidence: z.array(evidenceSchema).min(1),
  draft: noteDraftSchema,
});
export type NoteFixture = z.infer<typeof noteFixtureSchema>;

export function llmFixturesDir(config: Pick<Config, 'fixturesDir'>): string {
  return join(config.fixturesDir ?? DEFAULT_FIXTURES_DIR, LLM_SUBDIR);
}

/** The file name of a fixture: the mint of the move, which must be a Solana address, so nothing else becomes a file name. */
export function fixtureFileName(move: NoteFixture['move']): string {
  if (!BASE58_ADDRESS.test(move.token.mint)) {
    throw new Error(`Refusing to name a fixture after an invalid mint: ${move.token.symbol}.`);
  }
  return `${move.token.mint}.json`;
}

/** Reads every fixture in the folder, whatever tokens were recorded. */
export async function loadNoteFixtures(dir: string): Promise<NoteFixture[]> {
  const files = (await readdir(dir)).filter((name) => name.endsWith('.json')).sort();
  return Promise.all(
    files.map(async (name) => {
      const parsed = noteFixtureSchema.safeParse(
        JSON.parse(await readFile(join(dir, name), 'utf8')),
      );
      if (!parsed.success)
        throw new Error(`Fixture ${name} is invalid: ${z.prettifyError(parsed.error)}`);
      return parsed.data;
    }),
  );
}
