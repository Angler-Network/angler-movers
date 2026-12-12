import {
  categoriesSchema,
  coinSchema,
  marketsSchema,
  ohlcvSchema,
  searchSchema,
  tokenInfoSchema,
  tokenPoolsSchema,
  tokenSchema,
  topHoldersSchema,
  tradesRangeSchema,
  tradesSchema,
  trendingPoolsSchema,
} from './schemas.ts';

/** Schema of every fixture directory. Tests and the recorder walk this table. */
export const fixtureDirs = {
  markets: marketsSchema,
  trending_pools: trendingPoolsSchema,
  tokens: tokenSchema,
  token_info: tokenInfoSchema,
  token_pools: tokenPoolsSchema,
  top_holders: topHoldersSchema,
  ohlcv: ohlcvSchema,
  trades: tradesSchema,
  trades_range: tradesRangeSchema,
  coins: coinSchema,
  categories: categoriesSchema,
  search: searchSchema,
} as const;
