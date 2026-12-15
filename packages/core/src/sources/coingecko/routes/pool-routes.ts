import type { z } from 'zod';
import { segment } from '../ids.ts';
import { ohlcvSchema, ohlcvTimeframeSchema, type tradesRangeSchema } from '../schemas.ts';
import { tradesRangeRequest, tradesRequest } from '../trades.ts';
import { endpointOf, type Request } from '../transport.ts';
import type { CoingeckoSource } from '../types.ts';
import type { RouteKit } from './route-kit.ts';

type PoolRoutes = Pick<
  CoingeckoSource,
  'ohlcv' | 'trades' | 'tradesRange' | 'largeTrades' | 'poolPageUrl'
>;

export function poolRoutes({ config, transport, load, onchain, poolPage }: RouteKit): PoolRoutes {
  return {
    async ohlcv(rawPool, { timeframe: rawTimeframe, aggregate, limit, beforeTimestamp }) {
      const pool = segment.pool(rawPool);
      const timeframe = ohlcvTimeframeSchema.parse(rawTimeframe);
      return load(
        {
          path: `${onchain}/pools/${pool}/ohlcv/${timeframe}`,
          query: {
            aggregate,
            limit,
            currency: config.coingecko.vsCurrency,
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
  };
}
