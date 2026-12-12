import { mapLimit } from '../../detect/concurrency.ts';
import { isMissing } from './missing.ts';
import type { CoingeckoSource } from './types.ts';

/** A coin with no page (no fixture in demo mode, 404 live) has no mint to explain: skip it quietly. */
export async function lookupMint(
  source: CoingeckoSource,
  id: string,
  network: string,
): Promise<string | undefined> {
  try {
    return (await source.coin(id)).data.platforms[network] ?? undefined;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** A CoinGecko coin that has a Solana mint, from the symbol or name search. */
export interface SolanaCoin {
  id: string;
  symbol: string;
  name: string;
  /** Market cap rank; null for a coin CoinGecko does not rank (mostly a copycat). */
  rank: number | null;
  image?: string;
  mint: string;
}

export interface SolanaCoinSearch {
  /** Ranked coins whose symbol or name is the query: one is the token, several are listed. */
  exact: SolanaCoin[];
  /** The other coins the search returned that have a Solana mint, in CoinGecko's order; an unranked coin of the symbol counts here. */
  near: SolanaCoin[];
}

/**
 * Resolves a symbol or a name to the coins that have a Solana address: CoinGecko search, then the
 * coin page of each result for its Solana platform. At most `lookups` coin pages are read, those whose
 * symbol or name is the query first. A coin with no page or no Solana address is skipped.
 */
export async function searchSolanaCoins(
  source: CoingeckoSource,
  query: string,
  network: string,
  limits: { lookups: number; concurrency: number },
): Promise<SolanaCoinSearch> {
  const wanted = query.toLowerCase();
  const { coins } = (await source.search(query)).data;
  const named = (coin: { symbol: string; name: string }) =>
    coin.symbol.toLowerCase() === wanted || coin.name.toLowerCase() === wanted;
  const ordered = [...coins.filter(named), ...coins.filter((coin) => !named(coin))].slice(
    0,
    limits.lookups,
  );
  const mints = await mapLimit(ordered, limits.concurrency, (coin) =>
    lookupMint(source, coin.id, network),
  );
  const found = ordered.flatMap((coin, index): SolanaCoin[] => {
    const mint = mints[index];
    if (!mint) return [];
    const { id, symbol, name, thumb } = coin;
    return [{ id, symbol, name, rank: coin.market_cap_rank, mint, ...(thumb && { image: thumb }) }];
  });
  const isExact = (coin: SolanaCoin) => named(coin) && coin.rank !== null;
  return {
    exact: found.filter(isExact).sort((a, b) => (a.rank ?? 0) - (b.rank ?? 0)),
    near: found.filter((coin) => !isExact(coin)),
  };
}
