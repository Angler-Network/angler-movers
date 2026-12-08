import { base58Address } from '../address.ts';
import type { Config } from '../config.ts';
import { marketChanges, poolCandidates } from '../detect/candidates.ts';
import type { Move, TokenRef } from '../model.ts';
import { type CoingeckoSource, lookupMint } from '../sources/coingecko/index.ts';

export class UnknownTokenError extends Error {
  override name = 'UnknownTokenError';
}

type Change = Pick<Move, 'window' | 'changePct'>;

const UNRANKED = Number.POSITIVE_INFINITY;

/** The best-ranked coin with this symbol that has a Solana address. */
async function tokenFromSymbol(
  source: CoingeckoSource,
  symbol: string,
  network: string,
): Promise<TokenRef | undefined> {
  const wanted = symbol.toLowerCase();
  const { coins } = (await source.search(symbol)).data;
  const matches = coins
    .filter((coin) => coin.symbol.toLowerCase() === wanted)
    .sort((a, b) => (a.market_cap_rank ?? UNRANKED) - (b.market_cap_rank ?? UNRANKED));
  for (const coin of matches) {
    const mint = await lookupMint(source, coin.id, network);
    if (mint) {
      return { symbol: coin.symbol.toUpperCase(), name: coin.name, mint, coingeckoId: coin.id };
    }
  }
  return undefined;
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
    : await tokenFromSymbol(source, query, network);
  if (!token) {
    throw new UnknownTokenError(
      `Coingecko has no Solana token with symbol ${query}. Pass its mint address.`,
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
