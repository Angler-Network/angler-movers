import type { Config } from '../../config/config.ts';
import { topPools } from '../../evidence/items/coingecko-items.ts';
import type { CoingeckoSource } from '../../sources/coingecko/index.ts';
import { mapLimit } from '../../util/concurrency.ts';
import { errorName } from '../../util/error-name.ts';

/** A pool to buffer and the token it is read for. */
export interface PoolRef {
  pool: string;
  mint: string;
}

type ScopeSource = Pick<CoingeckoSource, 'tokenPools' | 'trendingPools'>;

async function guarded<T>(call: string, warn: (message: string) => void, run: () => Promise<T[]>) {
  try {
    return await run();
  } catch (error) {
    warn(`Trade buffer: ${call} failed (${errorName(error)})`);
    return [];
  }
}

/**
 * The pools to buffer: the top base-token pools of the followed tokens first, then the trending
 * pools, without repeats and at most `maxPools` of them, which caps the calls per poll.
 */
export async function resolveScope(
  source: ScopeSource,
  config: Config,
  followed: readonly string[],
  warn: (message: string) => void,
): Promise<PoolRef[]> {
  const { poolsPerToken, maxPools, pollConcurrency } = config.prenews;
  const { network } = config.coingecko;
  const fromFollowed = await mapLimit(followed, pollConcurrency, (mint) =>
    guarded(`pools of the followed token ${mint}`, warn, async () =>
      topPools((await source.tokenPools(mint)).data.data, mint, poolsPerToken).map((pool) => ({
        pool: pool.attributes.address,
        mint,
      })),
    ),
  );
  const fromTrending = await guarded('trending pools', warn, async () =>
    (await source.trendingPools(config.detector.trendingDuration)).data.data.map((pool) => ({
      pool: pool.attributes.address,
      mint: pool.relationships.base_token.data.id.slice(`${network}_`.length),
    })),
  );
  const unique = new Map<string, PoolRef>();
  for (const ref of [...fromFollowed.flat(), ...fromTrending]) {
    if (!unique.has(ref.pool)) unique.set(ref.pool, ref);
  }
  return [...unique.values()].slice(0, maxPools);
}
