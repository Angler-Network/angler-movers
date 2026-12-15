import type { Config } from '../config/config.ts';
import { createNewsSource } from '../sources/angler/index.ts';
import { type CoingeckoSource, coingeckoSource } from '../sources/coingecko/index.ts';
import { createTransferSource } from '../sources/solana/index.ts';
import type { WhoKnew } from '../whoknew/service.ts';
import type { EarlyActiveNote } from './note/note-schema.ts';
import { createDetector, type Detector, watchedWallets } from './scan/detect.ts';
import { createEarlyActiveStore, type EarlyActiveStore } from './store.ts';

export interface EarlyActive {
  store: EarlyActiveStore;
  /** Newest first. */
  list(): Promise<EarlyActiveNote[]>;
  /** How many wallets are watched now: the repeat early buyers of the stored Who knew notes. */
  watched(): Promise<number>;
  /** The pass `movers whoknew watch` runs after each trade poll. */
  detector(): Detector;
}

/**
 * Demo mode has no trade buffer, so no pass runs there and the list holds only what is stored: the
 * recorded set has no wallet that was a repeat early buyer, so nothing is watched.
 */
export function createEarlyActive(
  config: Config,
  whoKnew: WhoKnew,
  source?: CoingeckoSource,
  warn: (message: string) => void = console.warn,
): EarlyActive {
  const store = createEarlyActiveStore(config, warn);
  return {
    store,
    list: () => store.list(),
    async watched() {
      return (await watchedWallets(await whoKnew.repeatNotes(), config.whoKnew.minBuyUsd)).size;
    },
    detector() {
      return createDetector({
        config,
        coingecko: source ?? coingeckoSource(config),
        news: createNewsSource(config),
        transfers: createTransferSource(config),
        notes: () => whoKnew.repeatNotes(),
        store,
        warn,
      });
    },
  };
}
