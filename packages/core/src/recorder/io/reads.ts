import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import {
  type Rpc,
  recordTransfer,
  type TransferSource,
  transferFixturePath,
} from '../../sources/solana/index.ts';

/** A response with the path of its recorded copy and the parsed data to write there. */
type Recorded = { fixture: string; data: unknown };

/**
 * A source that answers like `source` and remembers every response it gave, by fixture path. What a
 * live analysis read is then what demo mode finds on disk: the recording needs no list of routes.
 * Call it on a live source; each path holds the last response of that route.
 */
export function recordReads(source: CoingeckoSource): {
  source: CoingeckoSource;
  files: Map<string, unknown>;
} {
  const files = new Map<string, unknown>();
  const keep =
    <A extends unknown[], R extends Recorded>(call: (...args: A) => Promise<R>) =>
    async (...args: A): Promise<R> => {
      const response = await call(...args);
      files.set(response.fixture, response.data);
      return response;
    };
  return {
    files,
    source: {
      markets: keep(source.markets),
      categoryMarkets: keep(source.categoryMarkets),
      categories: keep(source.categories),
      insights: keep(source.insights),
      stablecoins: keep(source.stablecoins),
      trendingPools: keep(source.trendingPools),
      token: keep(source.token),
      tokenPrices: keep(source.tokenPrices),
      tokenMarkets: keep(source.tokenMarkets),
      tokenInfo: keep(source.tokenInfo),
      tokenPools: keep(source.tokenPools),
      topHolders: keep(source.topHolders),
      topTraders: keep(source.topTraders),
      walletPnl: keep(source.walletPnl),
      ohlcv: keep(source.ohlcv),
      trades: keep(source.trades),
      tradesRange: keep(source.tradesRange),
      largeTrades: keep(source.largeTrades),
      coin: keep(source.coin),
      search: keep(source.search),
      poolPageUrl: source.poolPageUrl,
    },
  };
}

/** Solana RPC reads of who received a token, with the path of the recorded copy of each: what the analysis read live is what demo mode finds on disk. */
export function recordTransfers(rpc: Rpc): { source: TransferSource; files: Map<string, unknown> } {
  const files = new Map<string, unknown>();
  return {
    files,
    source: {
      async transfer(txHash, mint) {
        const raw = await recordTransfer(rpc, txHash, mint);
        files.set(transferFixturePath(txHash), raw);
        return raw;
      },
    },
  };
}
