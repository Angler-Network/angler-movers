import type { Config } from '../config.ts';
import { llmFixturesDir, loadNoteFixtures } from '../note/fixtures.ts';
import { expectReaction } from './expect.ts';
import type { GradableNote } from './run.ts';

/**
 * The recorded notes, as the web view lists them in demo mode: the mint is the id, so the page of a
 * grade links to the page of its note.
 */
export async function demoGradables(config: Config): Promise<GradableNote[]> {
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  return fixtures.map(({ move, evidence }) => ({
    id: move.token.mint,
    move,
    expectation: expectReaction(evidence, move.window, config.grade),
  }));
}
