import type { z } from 'zod';
import type { Config } from '../../config.ts';
import {
  coinSchema,
  marketsSchema,
  ohlcvSchema,
  tokenInfoSchema,
  tokenPoolsSchema,
  tokenSchema,
  tradesSchema,
  trendingPoolsSchema,
} from './schemas.ts';
import { endpointOf, type Request, type Transport } from './transport.ts';

/** Schema of every fixture directory. Tests and the recorder walk this table. */
export const fixtureDirs = {
  markets: marketsSchema,
  trending_pools: trendingPoolsSchema,
  tokens: tokenSchema,
  token_info: tokenInfoSchema,
  token_pools: tokenPoolsSchema,
  ohlcv: ohlcvSchema,
  trades: tradesSchema,
  coins: coinSchema,
} as const;

export type TrendingDuration = '5m' | '1h' | '6h' | '24h';
export type OhlcvTimeframe = 'minute' | 'hour' | 'day';
export interface OhlcvOptions {
  timeframe: OhlcvTimeframe;
  aggregate: number;
  limit: number;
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

export interface CoingeckoSource {
  markets(): Promise<Sourced<z.infer<typeof marketsSchema>>>;
  trendingPools(duration: TrendingDuration): Promise<Sourced<z.infer<typeof trendingPoolsSchema>>>;
  token(mint: string): Promise<Sourced<z.infer<typeof tokenSchema>>>;
  tokenInfo(mint: string): Promise<Sourced<z.infer<typeof tokenInfoSchema>>>;
  tokenPools(mint: string): Promise<Sourced<z.infer<typeof tokenPoolsSchema>>>;
  ohlcv(pool: string, options: OhlcvOptions): Promise<Sourced<z.infer<typeof ohlcvSchema>>>;
  trades(pool: string): Promise<Sourced<z.infer<typeof tradesSchema>>>;
  coin(id: string): Promise<Sourced<z.infer<typeof coinSchema>>>;
}

export function createCoingeckoSource(config: Config, transport: Transport): CoingeckoSource {
  const { network, vsCurrency, siteUrl, terminalUrl } = config.coingecko;
  const onchain = `/onchain/networks/${network}`;
  const terminal = `${terminalUrl}/${network}`;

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

  return {
    markets() {
      const { marketsCategory: category, marketsPerPage, priceChangeWindows } = config.coingecko;
      return load(
        {
          path: '/coins/markets',
          query: {
            vs_currency: vsCurrency,
            category,
            order: 'market_cap_desc',
            per_page: marketsPerPage,
            page: 1,
            price_change_percentage: priceChangeWindows,
          },
          schema: marketsSchema,
          fixture: `markets/${category}.json`,
        },
        `${siteUrl}/en/categories/${category}`,
      );
    },
    trendingPools(duration) {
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
    token(mint) {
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
    tokenInfo(mint) {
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
    tokenPools(mint) {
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
    ohlcv(pool, { timeframe, aggregate, limit }) {
      return load(
        {
          path: `${onchain}/pools/${pool}/ohlcv/${timeframe}`,
          query: { aggregate, limit, currency: vsCurrency },
          schema: ohlcvSchema,
          fixture: `ohlcv/${pool}.${timeframe}.json`,
        },
        `${terminal}/pools/${pool}`,
      );
    },
    trades(pool) {
      return load(
        {
          path: `${onchain}/pools/${pool}/trades`,
          query: {},
          schema: tradesSchema,
          fixture: `trades/${pool}.json`,
        },
        `${terminal}/pools/${pool}`,
      );
    },
    coin(id) {
      return load(
        {
          path: `/coins/${id}`,
          query: {
            localization: 'false',
            tickers: 'false',
            market_data: 'false',
            community_data: 'false',
            developer_data: 'false',
          },
          schema: coinSchema,
          fixture: `coins/${id}.json`,
        },
        `${siteUrl}/en/coins/${id}`,
      );
    },
  };
}
