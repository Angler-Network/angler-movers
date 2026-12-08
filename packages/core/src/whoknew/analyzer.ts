import { join } from 'node:path';
import type { NewsEvent } from '../arrival/event.ts';
import type { Config } from '../config.ts';
import { fixturesRoot } from '../fixtures.ts';
import { readManifest } from '../manifest.ts';
import { type BufferState, emptyBuffer, readBuffer } from '../prenews/index.ts';
import type { CoingeckoSource } from '../sources/coingecko/index.ts';
import { createTransferSource, type TransferSource } from '../sources/solana/index.ts';
import { type BuildDeps, finish, type Prepared, prepare } from './build.ts';
import type { WhoKnewNote } from './model.ts';
import { refreshPriceAfter } from './refresh.ts';

export interface Analyzer {
  /** Reads what cannot be read later: the token's pools and a snapshot of the pools the buffer lacks. */
  prepare(event: NewsEvent): Promise<Prepared>;
  /** The note, from the buffer as it is now. Null when no pool has trade data. */
  finish(
    event: NewsEvent,
    prepared: Prepared,
    onSkip?: (reason: string) => void,
  ): Promise<WhoKnewNote | null>;
  /** The stored note with its price after read again, or undefined when that cannot be done: the note is then kept. */
  refresh(note: WhoKnewNote): Promise<WhoKnewNote | undefined>;
  /** `prepare` and `finish` at once, for an event asked for by hand. */
  analyze(event: NewsEvent, onSkip?: (reason: string) => void): Promise<WhoKnewNote | null>;
}

/**
 * Demo mode reads no buffer file. It takes the time of the recording as "now", so the candles after
 * a recorded publication exist and the fetch time of every figure is the recording's, and the
 * large-trades threshold of the recording, so a figure is labelled with the threshold it has.
 */
export function createAnalyzer(
  config: Config,
  source: CoingeckoSource,
  warn: (message: string) => void,
  transfers: TransferSource = createTransferSource(config),
): Analyzer {
  const bufferPath = join(config.dataDir, config.prenews.bufferFile);
  const recording = config.demoMode
    ? readManifest(fixturesRoot(config)).then(({ recordedAt, whoknew }) => ({
        at: Date.parse(whoknew?.recordedAt ?? recordedAt),
        largeTradeUsd: whoknew?.largeTradeUsd ?? config.prenews.largeTradeUsd,
      }))
    : undefined;

  const deps = async (): Promise<BuildDeps> => {
    const recorded = recording ? await recording : undefined;
    const used: Config = recorded
      ? { ...config, prenews: { ...config.prenews, largeTradeUsd: recorded.largeTradeUsd } }
      : config;
    return { config: used, source, transfers, warn, now: () => recorded?.at ?? Date.now() };
  };
  const bufferNow = (): Promise<BufferState> =>
    config.demoMode ? Promise.resolve(emptyBuffer()) : readBuffer(bufferPath, warn);

  const analyzer: Analyzer = {
    async prepare(event) {
      return prepare(event, await bufferNow(), await deps());
    },
    async finish(event, prepared, onSkip) {
      return finish(event, prepared, await bufferNow(), await deps(), onSkip);
    },
    async refresh(note) {
      return refreshPriceAfter(note, await deps());
    },
    async analyze(event, onSkip) {
      return analyzer.finish(event, await analyzer.prepare(event), onSkip);
    },
  };
  return analyzer;
}
