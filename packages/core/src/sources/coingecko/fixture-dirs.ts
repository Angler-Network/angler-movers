import {
  coinSchema,
  marketsSchema,
  ohlcvSchema,
  searchSchema,
  tokenInfoSchema,
  tokenPoolsSchema,
  tokenSchema,
  topHoldersSchema,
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
  coins: coinSchema,
  search: searchSchema,
} as const;
