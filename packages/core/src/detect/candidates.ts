import type { z } from 'zod';
import type { Move, TokenRef } from '../data-model.ts';
import type { marketsSchema, trendingPoolsSchema } from '../sources/coingecko/schemas.ts';

type Window = Move['window'];
type Trigger = Move['trigger'];
type Markets = z.infer<typeof marketsSchema>;
type Pool = z.infer<typeof trendingPoolsSchema>['data'][number];
type PoolIncluded = NonNullable<z.infer<typeof trendingPoolsSchema>['included']>[number];

/** A price change of one token over one window, before the threshold and the seen-state apply. */
export interface Candidate {
  trigger: Trigger;
  token: TokenRef;
  window: Window;
  changePct: number;
}

/** A market coin whose Solana mint is not known yet: only the coin page has it. */
export interface MarketChange {
  coingeckoId: string;
  symbol: string;
  name: string;
  image?: string;
  window: Window;
  changePct: number;
}

const POOL_FIELD = { '1h': 'h1', '6h': 'h6', '24h': 'h24' } as const;

/** `/coins/markets` reports only these windows. */
export const MARKET_FIELD = {
  '1h': 'price_change_percentage_1h_in_currency',
  '24h': 'price_change_percentage_24h_in_currency',
} as const;

const windows = Object.keys(POOL_FIELD) as Window[];

export function marketChanges(markets: Markets): MarketChange[] {
  return markets.flatMap((coin) =>
    (Object.keys(MARKET_FIELD) as (keyof typeof MARKET_FIELD)[]).flatMap((window) => {
      const changePct = coin[MARKET_FIELD[window]];
      if (changePct === null) return [];
      return [
        {
          coingeckoId: coin.id,
          symbol: coin.symbol.toUpperCase(),
          name: coin.name,
          ...(coin.image && { image: coin.image }),
          window,
          changePct,
        },
      ];
    }),
  );
}

export function poolCandidates(
  trigger: Trigger,
  pool: Pool,
  base: Pick<
    PoolIncluded['attributes'],
    'address' | 'name' | 'symbol' | 'coingecko_coin_id' | 'image_url'
  >,
): Candidate[] {
  const token: TokenRef = {
    symbol: base.symbol,
    name: base.name,
    mint: base.address,
    ...(base.image_url && { image: base.image_url }),
    ...(base.coingecko_coin_id ? { coingeckoId: base.coingecko_coin_id } : {}),
  };
  return windows.map((window) => ({
    trigger,
    token,
    window,
    changePct: pool.attributes.price_change_percentage[POOL_FIELD[window]],
  }));
}
