import { z } from 'zod';
import { base58Address } from './address.ts';
import { readFixture } from './fixtures.ts';

export const MANIFEST_FILE = 'manifest.json';

/** The tokens the recorder picked. Loaders and tests read this, so no coin is named in code. */
export const manifestSchema = z.object({
  recordedAt: z.iso.datetime(),
  /** Who answered the onchain routes: Coingecko with a key, or GeckoTerminal's public API without one. */
  onchainProvider: z.enum(['coingecko', 'geckoterminal']),
  /** A public wallet that holds one of the tokens: the one demo mode can follow. Found from a recorded swap. */
  wallet: base58Address.optional(),
  /**
   * The news event of the "Who knew?" demo, picked from live data. Its trades and candles were
   * recorded at `recordedAt`, which is later than the rest of the set, so demo mode takes this time
   * as "now" when it analyses the event.
   */
  whoknew: z
    .object({
      newsId: z.number().int(),
      symbol: z.string().min(1),
      mint: base58Address,
      recordedAt: z.iso.datetime(),
      /** The large-trades threshold the event was recorded with: demo mode reads its files with it. */
      largeTradeUsd: z.number().positive(),
    })
    .optional(),
  tokens: z
    .array(
      z.object({
        symbol: z.string().min(1),
        mint: base58Address,
        coingeckoId: z.string().nullable(),
        /** The silent move: no Angler news in the silent window when it was recorded. */
        silent: z.literal(true).optional(),
        /** When the minute candles that grade this token's note were recorded: after the grading delay. */
        gradesRecordedAt: z.iso.datetime().optional(),
      }),
    )
    .min(1),
});
export type Manifest = z.infer<typeof manifestSchema>;

export function readManifest(root: string): Promise<Manifest> {
  return readFixture(root, MANIFEST_FILE, manifestSchema);
}
