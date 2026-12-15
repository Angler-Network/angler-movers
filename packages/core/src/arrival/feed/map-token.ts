import type { TokenRef } from '../../data-model.ts';
import { type CoingeckoSource, InvalidIdError, isMissing } from '../../sources/coingecko/index.ts';
import { mapLimit } from '../../util/concurrency.ts';
import { isStablecoin } from '../../util/stablecoin.ts';

/** The kinds of skip the mapping gives: a summary groups by them, the log line keeps the detail. */
export type MapSkip =
  | 'no ranked CoinGecko coin'
  | 'several Solana tokens'
  | 'stablecoin'
  | 'home chain is not Solana'
  | 'no Solana mint'
  | 'no CoinGecko data';

export type TokenMapping = { token: TokenRef } | { skip: string; kind: MapSkip };

type Coin = Awaited<ReturnType<CoingeckoSource['coin']>>['data'];
type Candidate = { id: string; name: string; rank: number };

const plainName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

async function pageOf(source: CoingeckoSource, id: string): Promise<Coin | undefined> {
  try {
    return (await source.coin(id)).data;
  } catch (error) {
    if (isMissing(error)) return undefined;
    throw error;
  }
}

/** Ranked coins with the symbol. An unranked coin is mostly a copycat. */
async function candidatesOf(source: CoingeckoSource, symbol: string): Promise<Candidate[]> {
  const wanted = symbol.toLowerCase();
  const { coins } = (await source.search(symbol)).data;
  return coins.flatMap((coin) =>
    coin.symbol.toLowerCase() === wanted && coin.market_cap_rank !== null
      ? [{ id: coin.id, name: coin.name, rank: coin.market_cap_rank }]
      : [],
  );
}

/** Of the coins that share the name, the best ranked one is the real one; a tie names none. */
function realCoin(candidates: Candidate[], name: string): Candidate[] {
  const named = candidates.filter((c) => plainName(c.name) === plainName(name));
  const best = Math.min(...named.map((c) => c.rank));
  const top = named.filter((c) => c.rank === best);
  return top.length === 1 ? top : [];
}

function native(coin: Coin | undefined, network: string): string | undefined {
  return coin?.asset_platform_id === network ? (coin.platforms[network] ?? undefined) : undefined;
}

/**
 * The Solana token that a news tag names, by CoinGecko search and coin page. A tag is not an
 * identity (BTC is also a Solana copycat), so with `name`, the coin Angler names, only the best
 * ranked coin of that name and symbol counts. Only a coin native to Solana maps: the news is about
 * the market of the coin's home chain, not about its Solana pool. CoinGecko does not say whether a
 * Solana mint is bridged or issued natively (USDC is Circle's own), so a skip names what it does
 * say: a stablecoin category, or the home chain. Without a name
 * (recorded fixtures keep none) any single ranked native Solana coin of the symbol maps.
 * Anything else is skipped with the reason: the arrival never guesses. A failure that is not a
 * decision (a timeout, a 5xx) throws, so the item is tried again.
 */
export async function mapSymbol(
  source: CoingeckoSource,
  symbol: string,
  network: string,
  stablecoin: RegExp,
  concurrency: number,
  name?: string,
  /** The coin of the chain itself, which CoinGecko lists with no platform, and the mint it trades under: SOL as wrapped SOL. */
  nativeCoin?: { id: string; mint: string },
): Promise<TokenMapping> {
  const label = name ? ` named ${name}` : '';
  try {
    const all = await candidatesOf(source, symbol);
    const candidates = name === undefined ? all : realCoin(all, name);
    if (candidates.length === 0)
      return { skip: `no ranked CoinGecko coin${label}`, kind: 'no ranked CoinGecko coin' };
    const pages = await mapLimit(candidates, concurrency, (c) => pageOf(source, c.id));
    const found = pages.flatMap((page) => {
      const mint =
        native(page, network) ?? (page && page.id === nativeCoin?.id ? nativeCoin.mint : undefined);
      return page && mint ? [{ page, mint }] : [];
    });
    if (found.length > 1) {
      const list = found.map(({ page, mint }) => `${page.name} (${mint})`).join(', ');
      return {
        skip: `${symbol} matches several Solana tokens: ${list}`,
        kind: 'several Solana tokens',
      };
    }
    const [only] = found;
    if (only && isStablecoin(only.page.categories, stablecoin))
      return { skip: `the coin${label} is a stablecoin`, kind: 'stablecoin' };
    if (only) {
      const { page, mint } = only;
      const ref = {
        symbol: page.symbol.toUpperCase(),
        name: page.name,
        mint,
        coingeckoId: page.id,
      };
      return { token: ref };
    }
    const onNetwork = pages.find((p) => p?.platforms[network]);
    if (onNetwork && isStablecoin(onNetwork.categories, stablecoin))
      return { skip: `the coin${label} is a stablecoin`, kind: 'stablecoin' };
    return onNetwork
      ? {
          skip: `CoinGecko lists the home chain of the coin${label} as ${onNetwork.asset_platform_id ?? 'no chain'}, not ${network}`,
          kind: 'home chain is not Solana',
        }
      : { skip: `the coin${label} has no Solana mint`, kind: 'no Solana mint' };
  } catch (error) {
    if (error instanceof InvalidIdError || isMissing(error)) {
      return { skip: 'CoinGecko has no data for it', kind: 'no CoinGecko data' };
    }
    throw error;
  }
}
