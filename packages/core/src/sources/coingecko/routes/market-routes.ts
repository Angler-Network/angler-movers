import { selectMovers } from '../movers.ts';
import { marketsSchema, trendingDurationSchema, trendingPoolsSchema } from '../schemas.ts';
import type { CoingeckoSource } from '../types.ts';
import type { RouteKit } from './route-kit.ts';

const MARKETS_ORDER = 'market_cap_desc';
const MARKETS_PAGE = 1;
/** The most `/coins/markets` returns in one page. */
const MARKETS_MAX_PER_PAGE = 250;

type MarketRoutes = Pick<
  CoingeckoSource,
  'markets' | 'categoryMarkets' | 'stablecoins' | 'trendingPools'
>;

export function marketRoutes({
  config,
  load,
  sitePage,
  terminalPage,
  onchain,
}: RouteKit): MarketRoutes {
  const { vsCurrency, priceChangeWindows } = config.coingecko;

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

  function categoryMarkets() {
    const { marketsCategory, marketsPerPage } = config.coingecko;
    return load(
      marketsRequest(marketsCategory, marketsPerPage),
      sitePage(`/categories/${marketsCategory}`),
    );
  }

  function stablecoins() {
    const { stablecoinCategory } = config.coingecko;
    return load(
      marketsRequest(stablecoinCategory, MARKETS_MAX_PER_PAGE),
      sitePage(`/categories/${stablecoinCategory}`),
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
        terminalPage('/pools'),
      );
    },
  };
}
