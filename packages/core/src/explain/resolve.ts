import { base58Address } from '../address.ts';
import type { Config } from '../config.ts';
import { marketChanges, poolCandidates } from '../detect/candidates.ts';
import { mapLimit } from '../detect/concurrency.ts';
import type { Move, TokenRef } from '../model.ts';
import { type CoingeckoSource, lookupMint } from '../sources/coingecko/index.ts';

export class UnknownTokenError extends Error {
  override name = 'UnknownTokenError';
}

type Change = Pick<Move, 'window' | 'changePct'>;

export class AmbiguousTokenError extends Error {
  override name = 'AmbiguousTokenError';
}

const plainName = (name: string) => name.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

/**
 * The ranked coin with this symbol that has a Solana address. An unranked coin is skipped: it is
 * mostly a copycat. When several coins qualify the symbol does not name one token, so it refuses.
 * A symbol is not an identity (BTC is also a Solana copycat): with `name` only a coin of that
 * name qualifies, and an empty result means the symbol names no Solana token.
 */
export async function tokenFromSymbol(
  source: CoingeckoSource,
  symbol: string,
  network: string,
  concurrency: number,
  name?: string,
): Promise<TokenRef | undefined> {
  const wanted = symbol.toLowerCase();
  const { coins } = (await source.search(symbol)).data;
  const ranked = coins.filter(
    (coin) =>
      coin.symbol.toLowerCase() === wanted &&
      coin.market_cap_rank !== null &&
      (name === undefined || plainName(coin.name) === plainName(name)),
  );
  const mints = await mapLimit(ranked, concurrency, (coin) => lookupMint(source, coin.id, network));
  const found = ranked.flatMap((coin, i) => {
    const mint = mints[i];
    return mint ? [{ coin, mint }] : [];
  });
  if (found.length > 1) {
    const list = found.map(({ coin, mint }) => `${coin.name} (${mint})`).join(', ');
    throw new AmbiguousTokenError(
      `${symbol} matches several Solana tokens: ${list}. Pass the mint.`,
    );
  }
  const [only] = found;
  if (!only) return undefined;
  const { coin, mint } = only;
  return { symbol: coin.symbol.toUpperCase(), name: coin.name, mint, coingeckoId: coin.id };
}

async function tokenFromMint(source: CoingeckoSource, mint: string): Promise<TokenRef> {
  const { attributes } = (await source.token(mint)).data.data;
  return {
    symbol: attributes.symbol.toUpperCase(),
    name: attributes.name,
    mint,
    ...(attributes.coingecko_coin_id ? { coingeckoId: attributes.coingecko_coin_id } : {}),
  };
}

/** The Coingecko markets row of the coin when it has one, else the windows of its pools. */
async function changesOf(
  source: CoingeckoSource,
  token: TokenRef,
  markets: Awaited<ReturnType<CoingeckoSource['categoryMarkets']>>['data'],
  network: string,
): Promise<Change[]> {
  const row = markets.find((coin) => coin.id === token.coingeckoId);
  if (row) return marketChanges([row]);
  const { data } = await source.tokenPools(token.mint);
  const pool = data.data.find(
    (p) => p.relationships.base_token.data.id === `${network}_${token.mint}`,
  );
  if (!pool) return [];
  return poolCandidates('followed', pool, {
    address: token.mint,
    name: token.name,
    symbol: token.symbol,
    coingecko_coin_id: token.coingeckoId ?? null,
  });
}

/**
 * Turns a symbol or a mint into a Move with the token's largest current change. The symbol is
 * searched on Coingecko and the mint read from its coin page, so no token is named in code.
 */
export async function resolveMove(
  config: Config,
  source: CoingeckoSource,
  query: string,
  now: Date = new Date(),
): Promise<Move> {
  const { network } = config.coingecko;
  const { data: markets } = await source.categoryMarkets();
  const token = base58Address.safeParse(query).success
    ? await tokenFromMint(source, query)
    : await tokenFromSymbol(source, query, network, config.detector.lookupConcurrency);
  if (!token) {
    throw new UnknownTokenError(
      `Coingecko has no ranked Solana token with symbol ${query}. Pass its mint address.`,
    );
  }
  const changes = await changesOf(source, token, markets, network);
  const [largest] = changes.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  if (!largest) throw new UnknownTokenError(`Coingecko has no price change for ${token.symbol}.`);
  return {
    token,
    trigger: 'followed',
    changePct: largest.changePct,
    window: largest.window,
    detectedAt: now.toISOString(),
  };
}
