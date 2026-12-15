import type { Config } from '../config/config.ts';
import type { Move, TokenRef } from '../data-model.ts';
import { marketChanges, poolCandidates } from '../detect/candidates.ts';
import { collectCandidates } from '../detect/detect.ts';
import { withPoolChange } from '../detect/pool-change.ts';
import { selectMoves } from '../detect/select.ts';
import { type CoingeckoSource, lookupMint, tokenSymbol } from '../sources/coingecko/index.ts';
import { base58Address } from '../util/address.ts';
import { mapLimit } from '../util/concurrency.ts';
import { HttpError } from '../util/net/http.ts';
import { wrappedForm } from './wrapped-form.ts';

const NOT_FOUND = 404;

export class UnknownTokenError extends Error {
  override name = 'UnknownTokenError';
}

type Change = Pick<Move, 'window' | 'changePct'>;

/** One Solana token a symbol may name: what a page lists for the visitor to choose. */
export interface TokenMatch {
  name: string;
  symbol: string;
  mint: string;
  /** CoinGecko's market cap rank. */
  rank: number;
}

export class AmbiguousTokenError extends Error {
  override name = 'AmbiguousTokenError';
  readonly matches: readonly TokenMatch[];
  constructor(message: string, matches: readonly TokenMatch[] = []) {
    super(message);
    this.matches = matches;
  }
}

/**
 * The ranked coin with this symbol that has a Solana address. An unranked coin is skipped: it is
 * mostly a copycat. When several coins qualify the symbol does not name one token, so it refuses.
 */
async function tokenFromSymbol(
  source: CoingeckoSource,
  symbol: string,
  network: string,
  concurrency: number,
): Promise<TokenRef> {
  const wanted = symbol.toLowerCase();
  const { coins } = (await source.search(symbol)).data;
  const ranked = coins.filter(
    (coin) => coin.symbol.toLowerCase() === wanted && coin.market_cap_rank !== null,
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
      found.map(({ coin, mint }) => ({
        name: coin.name,
        symbol: coin.symbol.toUpperCase(),
        mint,
        rank: coin.market_cap_rank ?? 0,
      })),
    );
  }
  const [only] = found;
  if (!only) {
    const wrapped =
      ranked.length > 0 ? await wrappedForm(source, symbol, network, concurrency) : undefined;
    if (wrapped) return wrapped;
    throw new UnknownTokenError(
      ranked.length > 0
        ? `CoinGecko ranks ${symbol}, but not as a token with a Solana mint of its own (a native coin has none). Pass the mint of its wrapped form on Solana, if it has one.`
        : `CoinGecko has no ranked Solana token with symbol ${symbol}. Pass its mint address (base58, 32 to 44 characters).`,
    );
  }
  const { coin, mint } = only;
  return { symbol: coin.symbol.toUpperCase(), name: coin.name, mint, coingeckoId: coin.id };
}

/** A 404 for a valid address means CoinGecko knows no token there: a wallet, a program or an unlisted mint. */
async function tokenFromMint(source: CoingeckoSource, mint: string): Promise<TokenRef> {
  const { attributes } = (
    await source.token(mint).catch((error: unknown) => {
      if (error instanceof HttpError && error.status === NOT_FOUND) {
        throw new UnknownTokenError(
          `${mint} is not a Solana token that CoinGecko lists. Check the address.`,
        );
      }
      throw error;
    })
  ).data.data;
  return {
    symbol: attributes.symbol.toUpperCase(),
    name: attributes.name,
    mint,
    ...(attributes.coingecko_coin_id ? { coingeckoId: attributes.coingecko_coin_id } : {}),
  };
}

/**
 * Every window of the token that CoinGecko reports: the markets row of the coin (1h and 24h) and the
 * windows of its pool (1h, 6h and 24h). These are the changes the detector reads for a followed token.
 */
async function changesOf(
  source: CoingeckoSource,
  token: TokenRef,
  markets: Awaited<ReturnType<CoingeckoSource['categoryMarkets']>>['data'],
  network: string,
): Promise<Change[]> {
  const row = markets.find((coin) => coin.id === token.coingeckoId);
  const fromRow = row ? marketChanges([row]) : [];
  const { data } = await source.tokenPools(token.mint);
  const pool = data.data.find(
    (p) => p.relationships.base_token.data.id === `${network}_${token.mint}`,
  );
  const fromPool = pool
    ? poolCandidates('followed', pool, {
        address: token.mint,
        name: token.name,
        symbol: token.symbol,
        coingecko_coin_id: token.coingeckoId ?? null,
      })
    : [];
  return [...fromRow, ...fromPool];
}

/**
 * The move the detector would report for this token: its candidates from the markets, the trending
 * pools and the followed tokens go through the detector's own selection, minus the seen-state (an
 * explanation is not a report). Undefined when the detector sees no move for the token.
 */
async function detectorMove(
  config: Config,
  source: CoingeckoSource,
  token: TokenRef,
  now: Date,
): Promise<Move | undefined> {
  const { thresholdPct, windowsSec } = config.detector;
  const found = await collectCandidates(config, source, () => {});
  const own = found.filter((candidate) => candidate.token.mint === token.mint);
  return selectMoves(own, { thresholdPct, windowsSec, seen: [], now })[0];
}

/**
 * Turns a symbol or a mint into a Move. Without a window it is the move the detector reports for the
 * token, so the detector and `explain` choose the same window; a token the detector does not report
 * gets its largest change. With a window it is the change in that window. The symbol is searched on
 * CoinGecko and the mint read from its coin page, so no token is named in code.
 */
export async function resolveMove(
  config: Config,
  source: CoingeckoSource,
  query: string,
  now: Date = new Date(),
  window?: Move['window'],
): Promise<Move> {
  const { network } = config.coingecko;
  if (!base58Address.safeParse(query).success && !tokenSymbol.safeParse(query).success) {
    throw new UnknownTokenError(
      `"${query}" is not a token symbol (letters and digits) or a Solana mint (base58, 32 to 44 characters).`,
    );
  }
  const { data: markets } = await source.categoryMarkets();
  const token = base58Address.safeParse(query).success
    ? await tokenFromMint(source, query)
    : await tokenFromSymbol(source, query, network, config.detector.lookupConcurrency);
  const reported = window ? undefined : await detectorMove(config, source, token, now);
  const floors = config.evidence;
  if (reported) return withPoolChange(source, reported, floors);
  const changes = (await changesOf(source, token, markets, network)).filter(
    (change) => !window || change.window === window,
  );
  const [largest] = changes.sort((a, b) => Math.abs(b.changePct) - Math.abs(a.changePct));
  if (!largest) {
    const over = window ? ` over ${window}` : '';
    throw new UnknownTokenError(`CoinGecko has no price change${over} for ${token.symbol}.`);
  }
  return withPoolChange(
    source,
    {
      token,
      trigger: 'followed',
      changePct: largest.changePct,
      window: largest.window,
      detectedAt: now.toISOString(),
    },
    floors,
  );
}
