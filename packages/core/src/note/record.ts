import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { Config } from '../config/config.ts';
import type { Evidence, Move } from '../data-model.ts';
import { fixtureFileName, llmFixturesDir, type NoteFixture } from './fixtures.ts';
import { createNoteModel, type NoteModel } from './llm/provider.ts';
import { writeDraft } from './write.ts';

/**
 * Records the demo fixture of one move: asks the live model for a grounded draft of the evidence.
 * Always uses the live LLM, whatever `config.demoMode` says. Returns null if no draft passes.
 */
export async function recordNoteFixture(
  config: Config,
  move: Move,
  evidence: readonly Evidence[],
  model: NoteModel = createNoteModel(config.llm),
): Promise<NoteFixture | null> {
  const draft = await writeDraft(move, evidence, model);
  return draft ? { move, evidence: [...evidence], draft } : null;
}

export async function saveNoteFixture(config: Config, fixture: NoteFixture): Promise<string> {
  const dir = llmFixturesDir(config);
  const file = join(dir, fixtureFileName(fixture.move));
  await mkdir(dir, { recursive: true });
  await writeFile(file, `${JSON.stringify(fixture, null, 2)}\n`);
  return file;
}
