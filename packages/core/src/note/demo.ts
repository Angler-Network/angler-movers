import type { Config } from '../config/config.ts';
import type { Move } from '../data-model.ts';
import { llmFixturesDir, loadNoteFixtures, type NoteFixture } from './fixtures.ts';

export class DemoFixtureError extends Error {
  override name = 'DemoFixtureError';
}

/** Demo mode: the recorded run of the token, found by mint. No LLM, no key. */
export async function loadDemoFixture(config: Config, move: Move): Promise<NoteFixture> {
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  const fixture = fixtures.find((item) => item.move.token.mint === move.token.mint);
  if (!fixture) throw new DemoFixtureError(`No recorded draft for ${move.token.symbol}.`);
  return fixture;
}
