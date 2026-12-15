import type { CoingeckoSource } from '../../sources/coingecko/index.ts';

type Response<K extends keyof CoingeckoSource> = Awaited<ReturnType<CoingeckoSource[K]>>;
export type TokenResponse = Response<'token'>;
export type PoolsResponse = Response<'tokenPools'>;
export type OhlcvResponse = Response<'ohlcv'>;
export type TradesResponse = Response<'trades'>;
export type TradesRangeResponse = Response<'tradesRange'>;
export type TopHoldersResponse = Response<'topHolders'>;
export type Pool = PoolsResponse['data']['data'][number];
