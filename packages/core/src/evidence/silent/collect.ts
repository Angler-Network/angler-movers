import type { Move } from '../../data-model.ts';
import { type NewsText, newsRequest } from '../../sources/angler/index.ts';
import { type CoingeckoSource, isMissing } from '../../sources/coingecko/index.ts';
import { observe, type Series } from '../../trades-before-news/analysis/series.ts';
import { toTrades } from '../../trades-before-news/analysis/trade.ts';
import { MS_PER_HOUR } from '../../util/time.ts';
import { attempt, type Context } from '../collect/attempt.ts';
import type { EvidenceDraft } from '../collect/draft.ts';
import type { Pool, PoolsResponse, TopHoldersResponse } from '../items/coingecko-items.ts';
import { WINDOWS } from '../items/window.ts';
import { largeFlow, newPool } from './causes.ts';
import { isSilent, itemsInWindow } from './decide.ts';
import {
  holderConcentrationItems,
  largeTradeItems,
  newPoolItems,
  newsCheckItems,
} from './evidence.ts';
import type { SilentSettings } from './settings.ts';

export interface SilentInput {
  move: Move;
  settings: SilentSettings;
  /** The items of the one read of the Angler feed that have the token as their subject; none when the feed failed or was not read. */
  about: readonly NewsText[] | undefined;
  coingecko: CoingeckoSource;
  /** The pools the collector already read for the move; none when that read failed. */
  pools: PoolsResponse | undefined;
  /** The top pool the CoinGecko collector chose; none when the token has no pool above the reserve floor. */
  top: Pool | undefined;
  holders: TopHoldersResponse | undefined;
  ctx: Context;
}

/**
 * Live: the response covers up to just before the call, less the index lag, and as far back as the
 * route reaches. Demo: a recorded file has no fetch time, so it claims only the span of its own
 * trades; whether that span holds the whole window then follows from the trades, not from a lookback.
 */
function seriesOf(
  response: Awaited<ReturnType<CoingeckoSource['largeTrades']>>,
  { settings, ctx }: Pick<SilentInput, 'settings' | 'ctx'>,
): Series {
  const trades = toTrades(response.data);
  const { rules, demoMode, indexLagMs } = settings;
  if (!demoMode) {
    const at = Date.parse(ctx.at) - indexLagMs;
    const fetched = { trades, at, endpoint: response.endpoint };
    return observe(undefined, fetched, { ...rules, spanMs: rules.lookbackMs });
  }
  const times = trades.map((trade) => trade.at);
  return {
    trades,
    from: Math.min(...times),
    to: Math.max(...times),
    endpoint: response.endpoint,
  };
}

/** A page nobody recorded (demo mode) gives no item and no warning. */
async function largeTradesOf(input: SilentInput, pool: string): Promise<EvidenceDraft[]> {
  const { move, settings, coingecko, ctx } = input;
  const response = await attempt('coingecko', 'large_trades', ctx, () =>
    coingecko.largeTrades(pool, settings.largeTradeUsd, { fresh: true }).catch((error: unknown) => {
      if (isMissing(error)) return undefined;
      throw error;
    }),
  );
  if (!response || response.data.data.length === 0) return [];
  const detectedAt = Date.parse(move.detectedAt);
  const windowStart = detectedAt - WINDOWS[move.window].hours * MS_PER_HOUR;
  const flow = largeFlow(
    seriesOf(response, input),
    windowStart,
    detectedAt,
    settings.largeTradesMin,
    !settings.demoMode,
  );
  return flow
    ? largeTradeItems(flow, settings.largeTradeUsd, response, coingecko.poolPageUrl(pool), ctx.at)
    : [];
}

/**
 * The silent-mover items of one move: nothing unless the Angler feed was read and holds no item
 * about the token in the window (one that names it as its subject); then the check itself and the onchain candidates the data shows (a new
 * pool, large trades, concentrated holders). The current liquidity is an item the CoinGecko
 * collector already made; the section picks it up.
 */
export async function collectSilent(input: SilentInput): Promise<EvidenceDraft[]> {
  const { move, settings, about, coingecko, pools, top, holders, ctx } = input;
  if (!about) return [];
  const to = new Date(move.detectedAt);
  const from = new Date(to.getTime() - settings.newsWindowMs);
  const count = itemsInWindow(
    about.map((item) => item.publishedAt),
    from,
    to,
  );
  if (!isSilent({ read: true, items: count })) return [];

  const request = newsRequest(settings.news, move.token.symbol, from, to);
  const check = newsCheckItems({ from, to }, count, request, ctx.at);
  const concentration = holders ? holderConcentrationItems(holders, ctx.at) : [];
  if (!pools) return [...check, ...concentration];

  const { mint } = move.token;
  const created = newPool(
    pools.data.data,
    mint,
    to.getTime(),
    settings.newPoolMaxAgeMs,
    settings.newPoolMinReserveUsd,
  );
  return [
    ...check,
    ...(created?.attributes.pool_created_at
      ? newPoolItems(
          {
            createdAt: created.attributes.pool_created_at,
            reserveUsd: created.attributes.reserve_in_usd,
          },
          pools,
          coingecko.poolPageUrl(created.attributes.address),
          ctx.at,
        )
      : []),
    ...(top ? await largeTradesOf(input, top.attributes.address) : []),
    ...concentration,
  ];
}
