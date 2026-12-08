import { cp, mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { llmFixturesDir, loadNoteFixtures } from '../note/fixtures.ts';
import type { NoteModel } from '../note/provider.ts';
import { recordDrafts } from './drafts.ts';
import { NothingRecordedError } from './run.ts';
import { committed } from './testing.ts';

const dirs: string[] = [];
afterEach(async () => {
  await Promise.all(dirs.splice(0).map((dir) => rm(dir, { recursive: true, force: true })));
});

async function staged() {
  const parent = await mkdtemp(join(tmpdir(), 'recorder-drafts-'));
  dirs.push(parent);
  const staging = join(parent, 'staging');
  await cp(fixturesRoot(committed), staging, { recursive: true });
  return loadConfig({ MOVERS_FIXTURES_DIR: staging });
}

const NEW_DRAFT = {
  headline: 'The token moved',
  sentences: [{ text: 'Nothing explains it.', evidence: ['e1'] }],
};

describe('recordDrafts', () => {
  it('writes every draft again on the recorded evidence and leaves the rest of the set alone', async () => {
    const config = await staged();
    const before = await loadNoteFixtures(llmFixturesDir(config));
    const model: NoteModel = { draft: async () => NEW_DRAFT };
    await recordDrafts(config, { model, warn: () => {} });
    const after = await loadNoteFixtures(llmFixturesDir(config));
    expect(after.map(({ draft }) => draft)).toEqual(before.map(() => NEW_DRAFT));
    expect(after.map(({ evidence, move }) => [move, evidence])).toEqual(
      before.map(({ evidence, move }) => [move, evidence]),
    );
  });

  it('writes nothing when the model fails for one token', async () => {
    const config = await staged();
    const before = JSON.stringify(await loadNoteFixtures(llmFixturesDir(config)));
    let calls = 0;
    const model: NoteModel = {
      draft: async () => (++calls === 1 ? NEW_DRAFT : { headline: 'Up 23%', sentences: [] }),
    };
    await expect(recordDrafts(config, { model, warn: () => {} })).rejects.toBeInstanceOf(
      NothingRecordedError,
    );
    expect(JSON.stringify(await loadNoteFixtures(llmFixturesDir(config)))).toBe(before);
  });
});
