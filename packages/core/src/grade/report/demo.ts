import type { Config } from '../../config/config.ts';
import { llmFixturesDir, loadNoteFixtures } from '../../note/fixtures.ts';
import { NOTE_FORMATS } from '../../store/format.ts';
import { expectCalls } from '../calls/call.ts';
import type { GradableNote } from '../grading/run.ts';

/**
 * The recorded notes, as the web view lists them in demo mode: the mint is the id, so the page of a
 * grade links to the page of its note.
 */
export async function demoGradables(
  config: Config,
  coingecko: Parameters<typeof expectCalls>[3],
): Promise<GradableNote[]> {
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  return Promise.all(
    fixtures.map(async ({ move, evidence }) => ({
      id: move.token.mint,
      move,
      format: NOTE_FORMATS.move,
      expectation: (await expectCalls(evidence, move, config, coingecko, () => undefined))
        ?.expectation,
    })),
  );
}
