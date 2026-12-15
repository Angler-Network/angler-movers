import type { Config, SolanaCoin } from '@angler-movers/core';
import { coingeckoSource, InvalidIdError, isMissing, searchSolanaCoins } from '../core.ts';

/** What CoinGecko says a symbol is: one token, several, or none (with the coins that are close). Or why it could not say. */
export type Resolved =
  | { kind: 'one'; coin: SolanaCoin }
  | { kind: 'many'; coins: SolanaCoin[] }
  | { kind: 'none'; near: SolanaCoin[] }
  | { kind: 'unavailable'; text: string };

const DEMO_TEXT =
  'Demo mode searches the notes only. It holds no recorded CoinGecko search for this symbol; paste a mint, or run the app with a CoinGecko key.';
const FAILED_TEXT = 'CoinGecko did not answer the search. Try again in a moment.';
const INVALID_TEXT = 'Type a symbol of letters and digits, or paste a mint address.';

/**
 * A symbol or name, resolved through CoinGecko search and the Solana address of each coin it finds,
 * with the limits of the config. In demo mode only a recorded search answers.
 */
export async function resolveSymbol(config: Config, query: string): Promise<Resolved> {
  try {
    const { exact, near } = await searchSolanaCoins(
      coingeckoSource(config),
      query,
      config.coingecko.network,
      { lookups: config.webTokenSearch.lookups, concurrency: config.detector.lookupConcurrency },
    );
    const [only] = exact;
    if (only && exact.length === 1) return { kind: 'one', coin: only };
    if (exact.length > 1) return { kind: 'many', coins: exact.slice(0, config.webTokenSearch.max) };
    return { kind: 'none', near: near.slice(0, config.webTokenSearch.max) };
  } catch (error) {
    if (error instanceof InvalidIdError) return { kind: 'unavailable', text: INVALID_TEXT };
    return {
      kind: 'unavailable',
      text: config.demoMode && isMissing(error) ? DEMO_TEXT : FAILED_TEXT,
    };
  }
}
