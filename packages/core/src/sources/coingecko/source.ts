import type { z } from 'zod';
import type { Config } from '../../config.ts';
import { segment } from './ids.ts';
import { selectMovers } from './movers.ts';
import {
  coinSchema,
  marketsSchema,
  ohlcvSchema,
  ohlcvTimeframeSchema,
  searchSchema,
  tokenInfoSchema,
  tokenPoolsSchema,
  tokenSchema,
  topHoldersSchema,
  type tradesSchema,
  trendingDurationSchema,
  trendingPoolsSchema,
} from './schemas.ts';
import { type TradesOptions, tradesRequest } from './trades.ts';
import { endpointOf, type Request, type Transport } from './transport.ts';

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
  /** Path of the recorded copy, relative to the Coingecko fixtures directory. */
  fixture: string;
}

const MARKETS_ORDER = 'market_cap_desc';
const MARKETS_PAGE = 1;
/** The most `/coins/markets` returns in one page. */
const MARKETS_MAX_PER_PAGE = 250;
/** Path prefix of the public pages on coingecko.com. */
const SITE_PAGE_PREFIX = '/en';
const COIN_PAGE_QUERY = {
  localization: 'false',
  tickers: 'false',
  market_data: 'false',
  community_data: 'false',
  developer_data: 'false',
} as const;

export interface CoingeckoSource {
  /** Solana movers: the category without stablecoins, the largest 1h or 24h change first. */
  markets(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  /** The category list as Coingecko returns it. */
  categoryMarkets(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  /** The stablecoin category, which `markets` leaves out. */
  stablecoins(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  trendingPools(duration: TrendingDuration): Promise<Sourced<z.infer<typeof trendingPoolsSchema>>>;
  token(mint: string): Promise<Sourced<z.infer<typeof tokenSchema>>>;
  tokenInfo(mint: string): Promise<Sourced<z.infer<typeof tokenInfoSchema>>>;
  tokenPools(mint: string): Promise<Sourced<z.infer<typeof tokenPoolsSchema>>>;
  /** The largest holders, as GeckoTerminal lists them. Needs a paid plan. */
  topHolders(mint: string): Promise<Sourced<z.infer<typeof topHoldersSchema>>>;
  ohlcv(pool: string, options: OhlcvOptions): Promise<Sourced<z.infer<typeof ohlcvSchema>>>;
  trades(pool: string, options?: TradesOptions): Promise<Sourced<z.infer<typeof tradesSchema>>>;
  /** Trades above `minUsd` only: the same 300-trade cap then reaches further back. */
  largeTrades(
    pool: string,
    minUsd: number,
    options?: TradesOptions,
  ): Promise<Sourced<z.infer<typeof tradesSchema>>>;
  coin(id: string): Promise<Sourced<z.infer<typeof coinSchema>>>;
  /** Coins that match a symbol or a name, as Coingecko ranks them. */
  search(symbol: string): Promise<Sourced<z.infer<typeof searchSchema>>>;
  /** Public page of one pool, where a reader can check what the pool reports. */
  poolPageUrl(pool: string): string;
}

export function createCoingeckoSource(config: Config, transport: Transport): CoingeckoSource {
  const { network, siteUrl, terminalUrl, priceChangeWindows, vsCurrency, topHolders } =
    config.coingecko;
  const onchain = `/onchain/networks/${network}`;
  const terminal = `${terminalUrl}/${network}`;
  const poolPage = (pool: string) => `${terminal}/pools/${pool}`;

  function marketsRequest(category: string, perPage: number) {
    return {
      path: '/coins/markets',
      query: {
        vs_currency: vsCurrency,
        category,
        order: MARKETS_ORDER,
        per_page: perPage,
        page: MARKETS_PAGE,
        price_change_percentage: priceChangeWindows,
      },
      schema: marketsSchema,
      fixture: `markets/${category}.json`,
    };
  }

  async function load<S extends z.ZodType>(
    request: Request<S>,
    pageUrl: string,
  ): Promise<Sourced<z.infer<S>>> {
    return {
      data: await transport(request),
      endpoint: endpointOf(request),
      pageUrl,
      fixture: request.fixture,
    };
  }

  function categoryMarkets() {
    const { marketsCategory, marketsPerPage } = config.coingecko;
    return load(
      marketsRequest(marketsCategory, marketsPerPage),
      `${siteUrl}${SITE_PAGE_PREFIX}/categories/${marketsCategory}`,
    );
  }

  function stablecoins() {
    const { stablecoinCategory } = config.coingecko;
    return load(
      marketsRequest(stablecoinCategory, MARKETS_MAX_PER_PAGE),
      `${siteUrl}${SITE_PAGE_PREFIX}/categories/${stablecoinCategory}`,
    );
  }

  async function markets() {
    const [category, stable] = await Promise.all([categoryMarkets(), stablecoins()]);
    return { ...category, data: selectMovers(category.data, stable.data) };
  }

  return {
    markets,
    categoryMarkets,
    stablecoins,
    async trendingPools(rawDuration) {
      const duration = trendingDurationSchema.parse(rawDuration);
      return load(
        {
          path: `${onchain}/trending_pools`,
          query: { include: 'base_token', duration },
          schema: trendingPoolsSchema,
          fixture: `trending_pools/${duration}.json`,
        },
        `${terminal}/pools`,
      );
    },
    async token(rawMint) {
      const mint = segment.mint(rawMint);
      return load(
        {
          path: `${onchain}/tokens/${mint}`,
          query: {},
          schema: tokenSchema,
          fixture: `tokens/${mint}.json`,
        },
        `${terminal}/tokens/${mint}`,
      );
    },
    async tokenInfo(rawMint) {
      const mint = segment.mint(rawMint);
      return load(
        {
          path: `${onchain}/tokens/${mint}/info`,
          query: {},
          schema: tokenInfoSchema,
          fixture: `token_info/${mint}.json`,
        },
        `${terminal}/tokens/${mint}`,
      );
    },
    async tokenPools(rawMint) {
      const mint = segment.mint(rawMint);
      return load(
        {
          path: `${onchain}/tokens/${mint}/pools`,
          query: {},
          schema: tokenPoolsSchema,
          fixture: `token_pools/${mint}.json`,
        },
        `${terminal}/tokens/${mint}`,
      );
    },
    async topHolders(rawMint) {
      const mint = segment.mint(rawMint);
      return load(
        {
          path: `${onchain}/tokens/${mint}/top_holders`,
          query: { holders: topHolders },
          schema: topHoldersSchema,
          fixture: `top_holders/${mint}.json`,
        },
        `${terminal}/tokens/${mint}`,
      );
    },
    async ohlcv(rawPool, { timeframe: rawTimeframe, aggregate, limit, beforeTimestamp }) {
      const pool = segment.pool(rawPool);
      const timeframe = ohlcvTimeframeSchema.parse(rawTimeframe);
      return load(
        {
          path: `${onchain}/pools/${pool}/ohlcv/${timeframe}`,
          query: {
            aggregate,
            limit,
            currency: vsCurrency,
            ...(beforeTimestamp !== undefined && { before_timestamp: beforeTimestamp }),
          },
          schema: ohlcvSchema,
          fixture: `ohlcv/${pool}.${timeframe}.${aggregate}.json`,
        },
        poolPage(pool),
      );
    },
    async trades(rawPool, options) {
      const pool = segment.pool(rawPool);
      return load(tradesRequest(onchain, pool, options), poolPage(pool));
    },
    async largeTrades(rawPool, minUsd, options) {
      const pool = segment.pool(rawPool);
      return load(tradesRequest(onchain, pool, { ...options, minUsd }), poolPage(pool));
    },
    poolPageUrl: (rawPool) => poolPage(segment.pool(rawPool)),
    async coin(rawId) {
      const id = segment.coin(rawId);
      return load(
        {
          path: `/coins/${id}`,
          query: COIN_PAGE_QUERY,
          schema: coinSchema,
          fixture: `coins/${id}.json`,
        },
        `${siteUrl}${SITE_PAGE_PREFIX}/coins/${id}`,
      );
    },
    async search(rawSymbol) {
      const symbol = segment.symbol(rawSymbol);
      return load(
        {
          path: '/search',
          query: { query: symbol },
          schema: searchSchema,
          fixture: `search/${symbol.toLowerCase()}.json`,
        },
        `${siteUrl}${SITE_PAGE_PREFIX}/search?q=${symbol}`,
      );
    },
  };
}
