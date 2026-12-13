import type { z } from 'zod';
import type {
  categoriesSchema,
  coinSchema,
  insightsSchema,
  marketsSchema,
  ohlcvSchema,
  ohlcvTimeframeSchema,
  searchSchema,
  tokenInfoSchema,
  tokenMarketsSchema,
  tokenPoolsSchema,
  tokenPricesSchema,
  tokenSchema,
  topHoldersSchema,
  topTradersSchema,
  tradesRangeSchema,
  tradesSchema,
  trendingDurationSchema,
  trendingPoolsSchema,
  walletPnlSchema,
} from './schemas.ts';
import type { TradesOptions } from './trades.ts';

export type TrendingDuration = z.infer<typeof trendingDurationSchema>;
export type OhlcvTimeframe = z.infer<typeof ohlcvTimeframeSchema>;
export interface OhlcvOptions {
  timeframe: OhlcvTimeframe;
  aggregate: number;
  limit: number;
  /** Seconds since the epoch: only candles that opened before this time. The newest candles when absent. */
  beforeTimestamp?: number;
}

/** A response with what a note needs to cite it. */
export interface Sourced<T> {
  data: T;
  /** Key-free API route that returned the data. */
  endpoint: string;
  /** Public page where a reader can check the data. */
  pageUrl: string;
  /** Path of the recorded copy, relative to the CoinGecko fixtures directory. */
  fixture: string;
}

export interface CoingeckoSource {
  /** Solana movers: the category without stablecoins, the largest 1h or 24h change first. */
  markets(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  /** The category list as CoinGecko returns it. */
  categoryMarkets(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  /** The stablecoin category, which `markets` leaves out. */
  stablecoins(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  trendingPools(duration: TrendingDuration): Promise<Sourced<z.infer<typeof trendingPoolsSchema>>>;
  token(mint: string): Promise<Sourced<z.infer<typeof tokenSchema>>>;
  /** USD price of several mints in one call, at most `COINGECKO_PRICE_BATCH`. */
  tokenPrices(mints: readonly string[]): Promise<Sourced<z.infer<typeof tokenPricesSchema>>>;
  /** Price, 24 h change and 24 h volume of several tokens in one call. */
  tokenMarkets(mints: readonly string[]): Promise<Sourced<z.infer<typeof tokenMarketsSchema>>>;
  tokenInfo(mint: string): Promise<Sourced<z.infer<typeof tokenInfoSchema>>>;
  /** `withToken` asks for the token itself (its picture) in the same response. */
  tokenPools(
    mint: string,
    options?: { withToken?: true },
  ): Promise<Sourced<z.infer<typeof tokenPoolsSchema>>>;
  /** The largest holders, as GeckoTerminal lists them. Needs a paid plan. */
  topHolders(mint: string): Promise<Sourced<z.infer<typeof topHoldersSchema>>>;
  /** The traders of a token ranked by realized profit. Needs a paid plan. */
  topTraders(mint: string): Promise<Sourced<z.infer<typeof topTradersSchema>>>;
  /** The realized profit and loss of a wallet over the tokens it traded on the network. Needs a paid plan. */
  walletPnl(address: string): Promise<Sourced<z.infer<typeof walletPnlSchema>>>;
  ohlcv(pool: string, options: OhlcvOptions): Promise<Sourced<z.infer<typeof ohlcvSchema>>>;
  trades(pool: string, options?: TradesOptions): Promise<Sourced<z.infer<typeof tradesSchema>>>;
  /**
   * Every trade of the pool in `[fromSec, toSec]`, read page by page through the cursor. `next_cursor`
   * of the result is set only when `COINGECKO_TRADES_RANGE_MAX_PAGES` stopped the read: the oldest
   * trades are then missing.
   */
  tradesRange(
    pool: string,
    options: { fromSec: number; toSec: number; fixtureKey?: string },
  ): Promise<Sourced<z.infer<typeof tradesRangeSchema>>>;
  /** Trades above `minUsd` only: the same 300-trade cap then reaches further back. */
  largeTrades(
    pool: string,
    minUsd: number,
    options?: TradesOptions,
  ): Promise<Sourced<z.infer<typeof tradesSchema>>>;
  coin(id: string): Promise<Sourced<z.infer<typeof coinSchema>>>;
  /** CoinGecko's insights about a coin (`/insights`). Needs a plan that includes the route. */
  insights(coinId: string): Promise<Sourced<z.infer<typeof insightsSchema>>>;
  /** Every CoinGecko category with its market cap and its change over 24 hours. */
  categories(): Promise<Sourced<z.infer<typeof categoriesSchema>>>;
  /** Coins that match a symbol or a name, as CoinGecko ranks them. */
  search(symbol: string): Promise<Sourced<z.infer<typeof searchSchema>>>;
  /** Public page of one pool, where a reader can check what the pool reports. */
  poolPageUrl(pool: string): string;
}
