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
  topTradersSchema,
  tradesRangeSchema,
  tradesSchema,
  trendingPoolsSchema,
  walletPnlSchema,
} from './schemas.ts';

/** Schema of every fixture directory. Tests and the recorder walk this table. */
export const fixtureDirs = {
  markets: marketsSchema,
  trending_pools: trendingPoolsSchema,
  tokens: tokenSchema,
  token_info: tokenInfoSchema,
  token_pools: tokenPoolsSchema,
  top_holders: topHoldersSchema,
  top_traders: topTradersSchema,
  wallet_pnl: walletPnlSchema,
  ohlcv: ohlcvSchema,
  trades: tradesSchema,
  trades_range: tradesRangeSchema,
  coins: coinSchema,
  categories: categoriesSchema,
  search: searchSchema,
} as const;
