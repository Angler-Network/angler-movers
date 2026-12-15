import type { z } from 'zod';
import type { Config } from '../../config/config.ts';
import { trendingDurationSchema, trendingPoolsSchema } from '../../sources/coingecko/schemas.ts';
import { base58Address } from '../../util/address.ts';
import type { Client } from './client.ts';
import type { PoolRef } from './raw.ts';

type ListedPool = z.infer<typeof trendingPoolsSchema>['data'][number];
type Query = Record<string, string | number>;

const POOL_SORT = 'h24_volume_usd_desc';
const NAME_SEPARATOR = ' / ';

interface ListSpec {
  name: string;
  path: string;
  query: Query;
}

/** The lists the universe is read from: trending, top, new and one megafilter list for each age band. */
function listSpecs(config: Config): ListSpec[] {
  const { network } = config.coingecko;
  const { listPages, ageBandsHours, universeMinReserveUsd } = config.backtest;
  const onchain = `/onchain/networks/${network}`;
  const pages = Array.from({ length: listPages }, (_, i) => i + 1);
  const bands = ageBandsHours.map((from, i) => {
    const to = ageBandsHours[i + 1];
    return { name: `age_${from}h`, from, to };
  });
  return [
    ...trendingDurationSchema.options.map((duration) => ({
      name: `trending_${duration}`,
      path: `${onchain}/trending_pools`,
      query: { duration, include: 'base_token' },
    })),
    ...pages.map((page) => ({
      name: 'top',
      path: `${onchain}/pools`,
      query: { page, sort: POOL_SORT },
    })),
    ...pages.map((page) => ({ name: 'new', path: `${onchain}/new_pools`, query: { page } })),
    ...bands.flatMap(({ name, from, to }) =>
      pages.map((page) => ({
        name,
        path: '/onchain/pools/megafilter',
        query: {
          networks: network,
          page,
          sort: POOL_SORT,
          reserve_in_usd_min: universeMinReserveUsd,
          pool_created_hour_min: from,
          ...(to !== undefined && { pool_created_hour_max: to }),
        },
      })),
    ),
  ];
}

function toRef(pool: ListedPool, list: string, network: string): PoolRef | undefined {
  const { attributes, relationships } = pool;
  const mint = relationships.base_token.data.id.replace(`${network}_`, '');
  if (
    !base58Address.safeParse(mint).success ||
    !base58Address.safeParse(attributes.address).success
  ) {
    return undefined;
  }
  return {
    pool: attributes.address,
    mint,
    symbol: attributes.name.split(NAME_SEPARATOR)[0] ?? attributes.name,
    name: attributes.name,
    createdAt: attributes.pool_created_at,
    reserveUsd: attributes.reserve_in_usd,
    fdvUsd: attributes.fdv_usd,
    marketCapUsd: attributes.market_cap_usd,
    list,
  };
}

/**
 * Reads the lists and keeps one pool for each token, the first one that a list shows (they are sorted by
 * volume). When there are more pools than `config.backtest.pools`, the lists take turns, so no list
 * (and no age band) fills the universe alone.
 */
export async function readUniverse(
  config: Config,
  client: Client,
  log: (line: string) => void,
): Promise<PoolRef[]> {
  const { network } = config.coingecko;
  const { pools: target, universeMinReserveUsd } = config.backtest;
  const byList = new Map<string, PoolRef[]>();
  for (const spec of listSpecs(config)) {
    const response = await client.get(spec.path, spec.query, trendingPoolsSchema);
    const refs = response.data
      .map((pool) => toRef(pool, spec.name, network))
      .filter(
        (ref): ref is PoolRef =>
          ref !== undefined && (ref.reserveUsd ?? 0) >= universeMinReserveUsd,
      );
    byList.set(spec.name, [...(byList.get(spec.name) ?? []), ...refs]);
  }
  const lists = [...byList.values()];
  const seen = new Set<string>();
  const universe: PoolRef[] = [];
  for (let i = 0; universe.length < target && lists.some((list) => i < list.length); i++) {
    for (const list of lists) {
      const ref = list[i];
      if (!ref || seen.has(ref.mint) || universe.length >= target) continue;
      seen.add(ref.mint);
      universe.push(ref);
    }
  }
  log(`universe: ${universe.length} pools from ${lists.length} lists`);
  return universe;
}
