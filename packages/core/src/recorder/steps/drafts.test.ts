import { cp } from 'node:fs/promises';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import { llmFixturesDir, loadNoteFixtures } from '../../note/fixtures.ts';
import type { NoteModel } from '../../note/llm/provider.ts';
import { groundedDraft } from '../../testing/note.ts';
import { committed } from '../../testing/recorder.ts';
import { tempDir } from '../../testing/temp-dir.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { recordDrafts } from './drafts.ts';
import { NothingRecordedError } from './run.ts';

async function staged() {
  const parent = await tempDir('recorder-drafts-');
  const staging = join(parent, 'staging');
  await cp(fixturesRoot(committed), staging, { recursive: true });
  return loadConfig({ MOVERS_FIXTURES_DIR: staging });
}

describe('recordDrafts', () => {
  it('writes every draft again on the recorded evidence and leaves the rest of the set alone', async () => {
    const config = await staged();
    const before = await loadNoteFixtures(llmFixturesDir(config));
    let calls = 0;
    const model: NoteModel = {
      draft: async (move, evidence) => {
        calls++;
        return groundedDraft(move, evidence);
      },
    };
    await recordDrafts(config, { model, warn: () => {} });
    const after = await loadNoteFixtures(llmFixturesDir(config));
    expect(calls).toBe(before.length);
    expect(after.map(({ draft }) => draft)).toEqual(
      after.map(({ move, evidence }) => groundedDraft(move, evidence)),
    );
    expect(after.map(({ evidence, move }) => [move, evidence])).toEqual(
      before.map(({ evidence, move }) => [move, evidence]),
    );
  });

  it('writes nothing when the model fails for one token', async () => {
    const config = await staged();
    const before = JSON.stringify(await loadNoteFixtures(llmFixturesDir(config)));
    let calls = 0;
    const model: NoteModel = {
      draft: async (move, evidence) =>
        ++calls === 1 ? groundedDraft(move, evidence) : { headline: 'Up 23%', sentences: [] },
    };
    await expect(recordDrafts(config, { model, warn: () => {} })).rejects.toBeInstanceOf(
      NothingRecordedError,
    );
    expect(JSON.stringify(await loadNoteFixtures(llmFixturesDir(config)))).toBe(before);
  });
});
