import type { NewsEvent } from '../../arrival/feed/event.ts';
import type { Config } from '../../config/config.ts';
import { createRelatedSource, type RelatedSource } from '../../sources/angler/related.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { createTransferSource, type TransferSource } from '../../sources/solana/index.ts';
import { fixturesRoot } from '../../util/files/fixtures.ts';
import { readManifest } from '../../util/files/manifest.ts';
import { iso } from '../../util/time.ts';
import { createCommitter } from '../commit/commit.ts';
import type { WhoKnewNote } from '../note-schema.ts';
import { withFirstPublication } from '../view/first-publication.ts';
import { refreshPriceAfter } from '../watch/refresh.ts';
import { type BuildDeps, finish, type Prepared, prepare } from './build.ts';

export interface Analyzer {
  /** Reads the token's pools as they are when the news arrives. */
  prepare(event: NewsEvent): Promise<Prepared>;
  /** The note, from the trades of the range before the publication. Null when no pool has trade data. */
  finish(
    event: NewsEvent,
    prepared: Prepared,
    onSkip?: (reason: string) => void,
  ): Promise<WhoKnewNote | null>;
  /** The stored note with its price after read again, or undefined when that cannot be done: the note is then kept. */
  refresh(note: WhoKnewNote): Promise<WhoKnewNote | undefined>;
  /**
   * The stored note with the first publication check added, or undefined when the related stories
   * cannot be read here (no key, no recording). Throws when the read fails: the note is then kept as it is.
   */
  firstPublication(note: WhoKnewNote): Promise<WhoKnewNote | undefined>;
  /** `prepare` and `finish` at once, for an event asked for by hand. */
  analyze(event: NewsEvent, onSkip?: (reason: string) => void): Promise<WhoKnewNote | null>;
}

/**
 * Demo mode takes the time of the recording as "now", so the candles after a recorded publication
 * exist and the fetch time of every figure is the recording's.
 */
export function createAnalyzer(
  config: Config,
  source: CoingeckoSource,
  warn: (message: string) => void,
  transfers: TransferSource = createTransferSource(config),
  related: RelatedSource = createRelatedSource(config),
): Analyzer {
  const recording = config.demoMode
    ? readManifest(fixturesRoot(config)).then(({ recordedAt, whoknew }) =>
        Date.parse(whoknew?.recordedAt ?? recordedAt),
      )
    : undefined;

  const deps = async (): Promise<BuildDeps> => {
    const recordedAt = recording ? await recording : undefined;
    return { config, source, transfers, related, warn, now: () => recordedAt ?? Date.now() };
  };

  const committer = createCommitter(config, warn);
  const analyzer: Analyzer = {
    async prepare(event) {
      return prepare(event, await deps());
    },
    async finish(event, prepared, onSkip) {
      const note = await finish(event, prepared, await deps(), onSkip);
      return note && committer ? { ...note, commit: await committer(note) } : note;
    },
    async refresh(note) {
      return refreshPriceAfter(note, await deps());
    },
    async firstPublication(note) {
      const { now } = await deps();
      const items = await related.related(note.news.id);
      return items && withFirstPublication(note, { items }, { at: iso(now()), config, warn });
    },
    async analyze(event, onSkip) {
      return analyzer.finish(event, await analyzer.prepare(event), onSkip);
    },
  };
  return analyzer;
}

/** The notes of a list of events, one after the other; an event with no note is reported through `onSkip`. */
export async function analyseEvents(
  analyzer: Analyzer,
  events: readonly NewsEvent[],
  onSkip?: (reason: string) => void,
): Promise<WhoKnewNote[]> {
  const notes: WhoKnewNote[] = [];
  for (const event of events) {
    const note = await analyzer.analyze(event, onSkip);
    if (note) notes.push(note);
  }
  return notes;
}
