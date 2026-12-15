import type { CoingeckoSource } from '../sources/coingecko/types.ts';

/** The source with the top pool of `mint` created at `created`, and its candles as given: [time, open, high, low, close, volume]. */
export function withYoungPool(
  source: CoingeckoSource,
  mint: string,
  created: string,
  candles: [number, number, number, number, number, number][],
): CoingeckoSource {
  return {
    ...source,
    tokenPools: async (asked) => {
      const real = await source.tokenPools(asked);
      if (asked !== mint) return real;
      return {
        ...real,
        data: {
          data: real.data.data.map((pool) => ({
            ...pool,
            attributes: { ...pool.attributes, pool_created_at: created },
          })),
        },
      };
    },
    ohlcv: async (pool) => ({
      data: { data: { attributes: { ohlcv_list: candles } } },
      endpoint: `/onchain/networks/solana/pools/${pool}/ohlcv/minute`,
      pageUrl: 'https://example.com',
      fixture: 'ohlcv/young.json',
    }),
  };
}
