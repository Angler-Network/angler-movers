import { segment } from '../ids.ts';
import { categoriesSchema, coinSchema, insightsSchema, searchSchema } from '../schemas.ts';
import type { CoingeckoSource } from '../types.ts';
import type { RouteKit } from './route-kit.ts';

const COIN_PAGE_QUERY = {
  localization: 'false',
  tickers: 'false',
  market_data: 'false',
  community_data: 'false',
  developer_data: 'false',
} as const;

type CoinRoutes = Pick<CoingeckoSource, 'coin' | 'insights' | 'categories' | 'search'>;

export function coinRoutes({ load, sitePage }: RouteKit): CoinRoutes {
  return {
    async coin(rawId) {
      const id = segment.coin(rawId);
      return load(
        {
          path: `/coins/${id}`,
          query: COIN_PAGE_QUERY,
          schema: coinSchema,
          fixture: `coins/${id}.json`,
        },
        sitePage(`/coins/${id}`),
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
        sitePage(`/coins/${id}`),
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
        sitePage('/categories'),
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
        sitePage(`/search?q=${symbol}`),
      );
    },
  };
}
