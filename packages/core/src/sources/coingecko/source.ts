import type { z } from 'zod';
import type { Config } from '../../config/config.ts';
import { InvalidIdError, segment } from './ids.ts';
import { selectMovers } from './movers.ts';
import {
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
  type tradesRangeSchema,
  trendingDurationSchema,
  trendingPoolsSchema,
  walletPnlSchema,
} from './schemas.ts';
import { tradesRangeRequest, tradesRequest } from './trades.ts';
import { endpointOf, type Request, type Transport } from './transport.ts';
import type { CoingeckoSource, Sourced } from './types.ts';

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

export function createCoingeckoSource(config: Config, transport: Transport): CoingeckoSource {
  const { network, siteUrl, terminalUrl, docsUrl, priceChangeWindows, vsCurrency, topHolders } =
    config.coingecko;
  /** A wallet has no public page on GeckoTerminal: the source of its figure is the documented route. */
  const walletPnlDocsUrl = `${docsUrl}/wallet-pnl`;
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
    async tokenPrices(rawMints) {
      const mints = rawMints.map(segment.mint);
      const [first] = mints;
      if (first === undefined) throw new InvalidIdError('No Solana mint address to price');
      return load(
        {
          path: `/onchain/simple/networks/${network}/token_price/${mints.join(',')}`,
          query: {},
          schema: tokenPricesSchema,
          fixture: `token_prices/${first}.${mints.length}.json`,
        },
        `${terminal}/tokens/${first}`,
      );
    },
    async tokenMarkets(rawMints) {
      const mints = rawMints.map(segment.mint);
      const [first] = mints;
      if (first === undefined) throw new InvalidIdError('No Solana mint address to price');
      return load(
        {
          path: `/onchain/simple/networks/${network}/token_price/${mints.join(',')}`,
          query: { include_24hr_vol: 'true', include_24hr_price_change: 'true' },
          schema: tokenMarketsSchema,
          fixture: `token_markets/${first}.${mints.length}.json`,
        },
        `${terminal}/tokens/${first}`,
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
    async tokenPools(rawMint, options) {
      const mint = segment.mint(rawMint);
      return load(
        {
          path: `${onchain}/tokens/${mint}/pools`,
          query: options?.withToken ? { include: 'base_token' } : {},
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
    async topTraders(rawMint) {
      const mint = segment.mint(rawMint);
      return load(
        {
          path: `${onchain}/tokens/${mint}/top_traders`,
          query: {},
          schema: topTradersSchema,
          fixture: `top_traders/${mint}.json`,
        },
        `${terminal}/tokens/${mint}`,
      );
    },
    async walletPnl(rawAddress) {
      const address = segment.wallet(rawAddress);
      return load(
        {
          path: `/onchain/wallets/${address}/pnl`,
          query: { networks: network },
          schema: walletPnlSchema,
          fixture: `wallet_pnl/${address}.json`,
        },
        walletPnlDocsUrl,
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
    async tradesRange(rawPool, { fromSec, toSec, fixtureKey }) {
      const pool = segment.pool(rawPool);
      const { tradesRangePerPage: perPage, tradesRangeMaxPages: maxPages } = config.coingecko;
      const first = tradesRangeRequest(onchain, pool, {
        fromSec,
        toSec,
        perPage,
        page: 0,
        ...(fixtureKey && { fixtureKey }),
      });
      const trades: z.infer<typeof tradesRangeSchema>['data'] = [];
      let cursor: string | null = null;
      for (let page = 0; page < maxPages; page++) {
        const request: Request<typeof tradesRangeSchema> =
          page === 0
            ? first
            : tradesRangeRequest(onchain, pool, {
                fromSec,
                toSec,
                perPage,
                page,
                ...(cursor && { cursor }),
              });
        const response = await transport(request);
        trades.push(...response.data);
        cursor = response.meta.next_cursor;
        // A recording holds the pages it followed in its first file, and its cursor only tells that a page limit cut the read.
        if (cursor === null || config.demoMode) break;
      }
      // The merged pages are what a recording keeps under the name of the first request.
      return {
        data: { data: trades, meta: { next_cursor: cursor } },
        endpoint: endpointOf(first),
        pageUrl: poolPage(pool),
        fixture: first.fixture,
      };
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
    async insights(rawCoinId) {
      const id = segment.coin(rawCoinId);
      return load(
        {
          path: '/insights',
          query: { coin_id: id },
          schema: insightsSchema,
          fixture: `insights/${id}.json`,
        },
        `${siteUrl}${SITE_PAGE_PREFIX}/coins/${id}`,
      );
    },
    async categories() {
      return load(
        {
          path: '/coins/categories',
          query: {},
          schema: categoriesSchema,
          fixture: 'categories/list.json',
        },
        `${siteUrl}${SITE_PAGE_PREFIX}/categories`,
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
