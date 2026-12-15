import 'server-only';
import type { Config } from '@angler-movers/core';
import { coingeckoSource } from '../core.ts';
import { MS_PER_SEC } from '../lib/time.ts';

/** What the markets table shows of a token beside its move: read live, kept for `webMarket.cacheSec`. */
export interface TokenMarket {
  price?: number | undefined;
  change24h?: number | undefined;
  /** The top pool opened less than 24 h ago: its 24 h change runs from its first tiny trade, so it is not shown. */
  young?: true;
  volume24h?: number | undefined;
  /** Closes of the top pool over 7 days, oldest first. */
  spark?: number[] | undefined;
  /** Start of the oldest candle with a trade in those 7 days, in ms: a pool that first traded under a day ago is young. */
  firstTradeAt?: number | undefined;
}

/** The most mints the price route takes in one call. */
const BATCH = 30;
/** Seven days of 4-hour candles. */
const SPARK = { timeframe: 'hour', aggregate: 4, limit: 42 } as const;

type Kept = { at: number; market: TokenMarket };
const STORE = Symbol.for('angler-movers.markets');
const shared = globalThis as Record<symbol, Map<string, Kept> | undefined>;
const kept: Map<string, Kept> = shared[STORE] ?? new Map();
shared[STORE] = kept;

const number = (value: number | null | undefined) =>
  typeof value === 'number' && Number.isFinite(value) ? value : undefined;

/** The address of the pool a stored figure is about: its page or its route names it. */
export function poolOf(address: string | undefined): string | undefined {
  return address?.match(/\/pools\/([1-9A-HJ-NP-Za-km-z]{32,44})/)?.[1];
}

/**
 * Price, 24 h change, 24 h volume and a 7 d line for each token, from CoinGecko, kept in this
 * process for a few minutes. Demo mode reads nothing: the table then shows what the notes stored.
 * A failed read leaves the token out; the table shows a dash.
 */
export async function tokenMarkets(
  config: Config,
  tokens: readonly { mint: string; pool?: string | undefined }[],
  now: number = Date.now(),
): Promise<Map<string, TokenMarket>> {
  const out = new Map<string, TokenMarket>();
  if (config.demoMode) return out;
  const fresh = (mint: string) => {
    const entry = kept.get(mint);
    return entry && now - entry.at < config.webMarket.cacheSec * MS_PER_SEC ? entry : undefined;
  };
  const stale = tokens.filter(({ mint }) => !fresh(mint));
  const source = coingeckoSource(config);
  for (let start = 0; start < stale.length; start += BATCH) {
    const batch = stale.slice(start, start + BATCH);
    const read = await source.tokenMarkets(batch.map(({ mint }) => mint)).catch(() => undefined);
    const attributes = read?.data.data.attributes;
    await Promise.all(
      batch.map(async ({ mint, pool }) => {
        const candles = pool ? await source.ohlcv(pool, SPARK).catch(() => undefined) : undefined;
        const list = candles?.data.data.attributes.ohlcv_list;
        const closes = list?.map(([, , , , close]) => close).reverse();
        const opened = list?.length ? Math.min(...list.map(([at]) => at)) * MS_PER_SEC : undefined;
        kept.set(mint, {
          at: now,
          market: {
            price: number(attributes?.token_prices[mint]),
            change24h: number(attributes?.h24_price_change_percentage?.[mint]),
            volume24h: number(attributes?.h24_volume_usd?.[mint]),
            spark: closes && closes.length > 1 ? closes : undefined,
            firstTradeAt: opened,
          },
        });
      }),
    );
  }
  for (const { mint } of tokens) {
    const entry = kept.get(mint);
    if (entry) out.set(mint, entry.market);
  }
  return out;
}
