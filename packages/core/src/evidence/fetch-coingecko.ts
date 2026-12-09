import type { Config } from '../config.ts';
import type { Move } from '../model.ts';
import { type CoingeckoSource, isMissing } from '../sources/coingecko/index.ts';
import { attempt, type Context } from './attempt.ts';
import {
  ohlcvItems,
  type Pool,
  type PoolFloors,
  type PoolsResponse,
  poolItems,
  poolWithCandles,
  type TopHoldersResponse,
  tokenItems,
  topHolderItems,
  topPool,
  tradeItems,
  youngPoolCreatedAt,
} from './coingecko-items.ts';
import type { EvidenceDraft } from './draft.ts';
import { candleLimit, WINDOWS, youngPoolCandles } from './window.ts';

async function fromToken(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
  maxCapOverFdv: number,
): Promise<EvidenceDraft[]> {
  const response = await attempt('coingecko', 'token', ctx, () => source.token(move.token.mint));
  return response ? tokenItems(response, ctx.at, maxCapOverFdv) : [];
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

type PoolPart = {
  drafts: EvidenceDraft[];
  pools: PoolsResponse | undefined;
  /** The pool the note reads: the silent collector reads its trades, so both name one pool. */
  top: Pool | undefined;
};

/** Needs the top pool first: the candles and the trades are read from that pool. */
async function fromTopPool(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
  floors: PoolFloors,
): Promise<PoolPart> {
  const { mint } = move.token;
  const pools = await attempt('coingecko', 'pools', ctx, () => source.tokenPools(mint));
  const pool = pools && topPool(pools.data.data, mint, move.window, floors);
  if (!pools || !pool) return { drafts: [], pools, top: undefined };
  const address = pool.attributes.address;
  const created = youngPoolCreatedAt(pool, move.window, ctx.at);
  const [ohlcv, trades] = await Promise.all([
    attempt('coingecko', 'ohlcv', ctx, () =>
      source.ohlcv(
        address,
        created
          ? youngPoolCandles(created, ctx.at)
          : { ...WINDOWS[move.window].candles, limit: candleLimit(move.window) },
      ),
    ),
    attempt('coingecko', 'trades', ctx, () => source.trades(address)),
  ]);
  const candles = ohlcv ? ohlcvItems(ohlcv, move.window, ctx.at, created) : [];
  const poolDrafts = poolItems(pool, pools, source.poolPageUrl(address), move.window, ctx.at);
  return {
    pools,
    top: pool,
    drafts: [
      ...poolWithCandles(poolDrafts, candles),
      ...(trades ? tradeItems(trades, ctx.at) : []),
    ],
  };
}

export type CoingeckoPart = PoolPart & { holders: TopHoldersResponse | undefined };

/** The drafts, and the pools and holders responses the silent-mover collector reuses: one read, not two. */
export async function collectCoingecko(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
  limits: PoolFloors & Pick<Config['evidence'], 'capMaxOverFdv'>,
): Promise<CoingeckoPart> {
  const [token, poolPart, holders] = await Promise.all([
    fromToken(move, source, ctx, limits.capMaxOverFdv),
    fromTopPool(move, source, ctx, limits),
    fromTopHolders(move, source, ctx),
  ]);
  return {
    pools: poolPart.pools,
    top: poolPart.top,
    holders: holders.response,
    drafts: [...token, ...poolPart.drafts, ...holders.drafts],
  };
}
