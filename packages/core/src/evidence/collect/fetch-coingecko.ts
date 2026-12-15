import type { Config } from '../../config/config.ts';
import type { Move } from '../../data-model.ts';
import { MARKET_FIELD } from '../../detect/candidates.ts';
import { type CoingeckoSource, isMissing } from '../../sources/coingecko/index.ts';
import { MS_PER_HOUR, MS_PER_SEC } from '../../util/time.ts';
import { ohlcvItems } from '../items/candle-items.ts';
import type { Pool, PoolsResponse, TopHoldersResponse } from '../items/coingecko-types.ts';
import { topHolderItems } from '../items/holder-items.ts';
import {
  type PoolFloors,
  poolItems,
  poolWithCandles,
  topPool,
  youngPoolCreatedAt,
} from '../items/pool-items.ts';
import { sourceOf } from '../items/source.ts';
import { tokenItems } from '../items/token-items.ts';
import { tradeItems } from '../items/trade-items.ts';
import { candleLimit, WINDOWS, youngPoolCandles } from '../items/window.ts';
import { attempt, type Context } from './attempt.ts';
import { type EvidenceDraft, entry } from './draft.ts';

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

/** The id CoinGecko gives SOL, the market a Solana token moves with. */
const SOL_COIN_ID = 'solana';
export const MARKET_CHANGE_LABEL = 'Price change of SOL over the same window';

/**
 * What SOL did over the window of the move, from the markets list the detector reads: the first
 * thing to ask of a move is whether the market moved too. CoinGecko lists 1 hour and 24 hour changes
 * only, so a 6 hour move has none. A token that is SOL has none either.
 */
export async function collectMarket(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
): Promise<EvidenceDraft[]> {
  const field = move.window === '6h' ? undefined : MARKET_FIELD[move.window];
  if (!field || move.token.symbol.toUpperCase() === 'SOL') return [];
  const response = await attempt('coingecko', 'markets', ctx, () => source.categoryMarkets());
  const sol = response?.data.find((coin) => coin.id === SOL_COIN_ID);
  return response && sol
    ? entry('price_change', MARKET_CHANGE_LABEL, sol[field], 'pct', sourceOf(response, ctx.at))
    : [];
}

export const CATEGORY_CHANGE_LABEL = 'Market cap change of the category over 24 hours';

/**
 * What the token's category did over 24 hours, from `/coins/categories`: of the categories CoinGecko
 * lists for the coin, the one with the smallest market cap that has a change (the most specific).
 * CoinGecko gives the 24 hour change only, so a move of another window has none, and a token with
 * no CoinGecko coin has none. The category is named in the label.
 */
export async function collectCategory(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
): Promise<EvidenceDraft[]> {
  const id = move.token.coingeckoId;
  if (move.window !== '24h' || !id) return [];
  const coin = await attempt('coingecko', 'coin', ctx, () => source.coin(id));
  const list = coin && (await attempt('coingecko', 'categories', ctx, () => source.categories()));
  if (!coin || !list) return [];
  const named = new Set(coin.data.categories);
  const [category] = list.data
    .filter((c) => named.has(c.name) && c.market_cap !== null && c.market_cap_change_24h !== null)
    .sort((a, b) => (a.market_cap ?? 0) - (b.market_cap ?? 0));
  return category
    ? entry(
        'market_cap',
        `${CATEGORY_CHANGE_LABEL}: ${category.name}`,
        category.market_cap_change_24h,
        'pct',
        sourceOf(list, ctx.at),
      )
    : [];
}

const INSIGHT_LABEL = 'CoinGecko insight posted at';
const ELLIPSIS = '...';

/**
 * CoinGecko's own insights about the coin, posted inside the window of the move, newest first, at
 * most `insightMaxItems`. They are not news: the label says whose they are and when they were
 * posted. A token with no CoinGecko coin, or a plan without the route, has none.
 */
export async function collectInsights(
  move: Move,
  source: CoingeckoSource,
  ctx: Context,
  limits: Pick<Config['evidence'], 'insightMaxItems' | 'headlineMaxChars'>,
): Promise<EvidenceDraft[]> {
  const id = move.token.coingeckoId;
  if (!id || limits.insightMaxItems === 0) return [];
  const response = await attempt('coingecko', 'insights', ctx, () => source.insights(id));
  if (!response) return [];
  const to = Date.parse(move.detectedAt);
  const from = to - WINDOWS[move.window].hours * MS_PER_HOUR;
  return response.data
    .filter((item) => {
      const at = Date.parse(item.posted_at);
      return at >= from && at <= to;
    })
    .sort((a, b) => b.posted_at.localeCompare(a.posted_at))
    .slice(0, limits.insightMaxItems)
    .flatMap((item) => {
      const line = item.title.split('\n')[0]?.trim() ?? '';
      const title =
        line.length <= limits.headlineMaxChars
          ? line
          : `${line.slice(0, limits.headlineMaxChars - ELLIPSIS.length).trimEnd()}${ELLIPSIS}`;
      const posted = `${new Date(item.posted_at).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
      return title
        ? entry('insight', `${INSIGHT_LABEL} ${posted}`, title, 'text', sourceOf(response, ctx.at))
        : [];
    });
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
    attempt('coingecko', 'trades', ctx, () =>
      source.tradesRange(address, {
        fromSec: Math.floor(
          (Date.parse(ctx.at) - WINDOWS[move.window].hours * MS_PER_HOUR) / MS_PER_SEC,
        ),
        toSec: Math.floor(Date.parse(ctx.at) / MS_PER_SEC),
        fixtureKey: `move-${move.window}`,
      }),
    ),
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
