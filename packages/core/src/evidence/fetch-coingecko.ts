import type { Config } from '../config.ts';
import type { Move } from '../model.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import { attempt, type Context } from './attempt.ts';
import {
  ohlcvItems,
  type PoolsResponse,
  poolItems,
  type TopHoldersResponse,
  tokenItems,
  topHolderItems,
  topPool,
  tradeItems,
} from './coingecko-items.ts';
import type { EvidenceDraft } from './draft.ts';
import { WINDOWS } from './window.ts';

async function fromToken(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
): Promise<EvidenceDraft[]> {
  const response = await attempt('coingecko', 'token', ctx, () => source.token(move.token.mint));
  return response ? tokenItems(response, ctx.at) : [];
}

/** A token without recorded holders (demo mode) or without a holders page (404) has no holder item, and no warning. */
async function fromTopHolders(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
): Promise<{ drafts: EvidenceDraft[]; response: TopHoldersResponse | undefined }> {
  const response = await attempt('coingecko', 'top_holders', ctx, () =>
    source.topHolders(move.token.mint).catch((error: unknown) => {
      if (isMissing(error)) return undefined;
      throw error;
    }),
  );
  return { response, drafts: response ? topHolderItems(response, ctx.at) : [] };
}

type PoolPart = { drafts: EvidenceDraft[]; pools: PoolsResponse | undefined };

/** Needs the top pool first: the candles and the trades are read from that pool. */
async function fromTopPool(
  move: Move,
  source: CoingeckoSource,
  limits: Config['evidence'],
  ctx: Context,
): Promise<PoolPart> {
  const { mint } = move.token;
  const pools = await attempt('coingecko', 'pools', ctx, () => source.tokenPools(mint));
  const pool = pools && topPool(pools.data.data, mint, move.window);
  if (!pools || !pool) return { drafts: [], pools };
  const address = pool.attributes.address;
  const [ohlcv, trades] = await Promise.all([
    attempt('coingecko', 'ohlcv', ctx, () =>
      source.ohlcv(address, {
        timeframe: limits.ohlcvTimeframe,
        aggregate: limits.ohlcvAggregate,
        limit: WINDOWS[move.window].hours,
      }),
    ),
    attempt('coingecko', 'trades', ctx, () => source.trades(address)),
  ]);
  return {
    pools,
    drafts: [
      ...poolItems(pool, pools, source.poolPageUrl(address), move.window, ctx.at),
      ...(ohlcv ? ohlcvItems(ohlcv, move.window, ctx.at) : []),
      ...(trades ? tradeItems(trades, ctx.at) : []),
    ],
  };
}

export type CoingeckoPart = PoolPart & { holders: TopHoldersResponse | undefined };

/** The drafts, and the pools and holders responses the silent-mover collector reuses: one read, not two. */
export async function collectCoingecko(
  move: Move,
  source: CoingeckoSource,
  limits: Config['evidence'],
  ctx: Context,
): Promise<CoingeckoPart> {
  const [token, poolPart, holders] = await Promise.all([
    fromToken(move, source, ctx),
    fromTopPool(move, source, limits, ctx),
    fromTopHolders(move, source, ctx),
  ]);
  return {
    pools: poolPart.pools,
    holders: holders.response,
    drafts: [...token, ...poolPart.drafts, ...holders.drafts],
  };
}
