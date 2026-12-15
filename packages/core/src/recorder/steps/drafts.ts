import type { Config } from '../../config/config.ts';
import type { Evidence } from '../../data-model.ts';
import { collectEvidence } from '../../evidence/collect/collect.ts';
import { withNoteChange } from '../../evidence/items/move-change.ts';
import { SECTION_KINDS, silentSettings } from '../../evidence/silent/index.ts';
import {
  llmFixturesDir,
  loadNoteFixtures,
  type NoteFixture,
  type NoteModel,
  recordNoteFixture,
  saveNoteFixture,
} from '../../note/index.ts';
import { createNewsSource } from '../../sources/angler/index.ts';
import { coingeckoSource } from '../../sources/coingecko/index.ts';
import { createChainSource } from '../../sources/solana/index.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { type Manifest, readManifest } from '../../util/files/manifest.ts';
import { NothingRecordedError } from './run.ts';

/**
 * The evidence of a recorded move, built again from the API responses recorded with it. It is read at
 * the time the first item was fetched, so an item the collector gained shows up and nothing else moves.
 */
function recollect(
  config: Config,
  move: NoteFixture['move'],
  recorded: readonly Evidence[],
  warn: (message: string) => void,
) {
  const fetchedAt = recorded[0]?.source.fetchedAt;
  const silent = recorded.some(({ kind }) => SECTION_KINDS.includes(kind));
  return collectEvidence(
    move,
    {
      coingecko: coingeckoSource(config),
      chain: createChainSource(config),
      news: createNewsSource(config),
    },
    config.evidence,
    {
      now: () => new Date(fetchedAt ?? move.detectedAt),
      warn,
      subjectFields: config.arrival.subjectFields,
      ...(silent && { silent: silentSettings(config) }),
    },
  );
}

/**
 * Writes the note drafts of the staging set again with the live model, on the evidence built again
 * from the API data already recorded: no token, no API data and no candle changes. Use it when the
 * prompt, the checks or the evidence items change. Throws, and writes nothing, when the model fails
 * for any token, so the set is never half new.
 */
export async function recordDrafts(
  config: Config,
  { model, warn }: { model: NoteModel; warn: (message: string) => void },
): Promise<Manifest> {
  const staging = config.fixturesDir;
  if (!staging) throw new Error('The recorder writes to a staging directory: fixturesDir is unset');
  const fixtures = await loadNoteFixtures(llmFixturesDir(config));
  const next = [];
  for (const { move, evidence: recorded } of fixtures) {
    const evidence = await recollect(config, move, recorded, warn);
    const fixture = await recordNoteFixture(
      config,
      withNoteChange(move, evidence),
      evidence,
      model,
    );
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
