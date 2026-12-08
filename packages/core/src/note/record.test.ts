import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { loadConfig } from '../config.ts';
import { loadNoteFixtures } from './fixtures.ts';
import { saveNoteFixture } from './record.ts';
import { EVIDENCE, MOVE } from './testdata/evidence.ts';

const draft = {
  headline: 'The token jumped {e1}',
  sentences: [{ text: 'The price is {e2}.', evidence: ['e2'] }],
};
let dir: string | undefined;

afterEach(async () => {
  if (dir) await rm(dir, { recursive: true, force: true });
  dir = undefined;
});

describe('saveNoteFixture', () => {
  it('writes a fixture that loadNoteFixtures reads back', async () => {
    dir = await mkdtemp(join(tmpdir(), 'movers-fixtures-'));
    const config = loadConfig({ MOVERS_FIXTURES_DIR: dir });
    await saveNoteFixture(config, { move: MOVE, evidence: EVIDENCE, draft });
    expect(await loadNoteFixtures(join(dir, 'llm'))).toEqual([
      { move: MOVE, evidence: EVIDENCE, draft },
    ]);
  });

  it('refuses a mint that could leave the folder, and writes nothing', async () => {
    dir = await mkdtemp(join(tmpdir(), 'movers-fixtures-'));
    const config = loadConfig({ MOVERS_FIXTURES_DIR: dir });
    const evil = { ...MOVE, token: { ...MOVE.token, mint: '../../../outside' } };
    await expect(
      saveNoteFixture(config, { move: evil, evidence: EVIDENCE, draft }),
    ).rejects.toThrow('invalid mint');
    expect(await readdir(dir)).toEqual([]);
  });
});
