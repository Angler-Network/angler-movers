import type { Config } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { type Manifest, readManifest } from '../manifest.ts';
import {
  llmFixturesDir,
  loadNoteFixtures,
  type NoteModel,
  recordNoteFixture,
  saveNoteFixture,
} from '../note/index.ts';
import { NothingRecordedError } from './run.ts';

/**
 * Writes the note drafts of the staging set again with the live model, on the evidence already
 * recorded: no token, no API data and no candle changes. Use it when the prompt or the checks
 * change. Throws, and writes nothing, when the model fails for any token, so the set is never half
 * new.
 */
export async function recordDrafts(
  config: Config,
  { model, warn }: { model: NoteModel; warn: (message: string) => void },
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  const next = [];
  for (const { move, evidence } of fixtures) {
    const fixture = await recordNoteFixture(config, move, evidence, model);
    if (!fixture) {
      throw new NothingRecordedError(
        `No grounded draft for ${move.token.symbol}: the set is unchanged`,
      );
    }
    warn(`recorded the draft of ${move.token.symbol}`);
    next.push(fixture);
  }
  for (const fixture of next) await saveNoteFixture(config, fixture);
  return readManifest(fixturesRoot(config));
}
