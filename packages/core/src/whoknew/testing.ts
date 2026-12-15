import type { z } from 'zod';
import type { NewsEvent } from '../arrival/event.ts';
import { type Config, loadConfig } from '../config/config.ts';
import { SEC, T, type trade } from '../prenews/testing.ts';
import { createCoingeckoSource, type Request } from '../sources/coingecko/index.ts';

export const MINT = 'DezXAZ8z7PnrnRJjz3wXBoRgixCa6xjnB7YaB1pPB263';
export const POOL = '5zpyutJu9ee6jFymDGoK7F6S5Kczqtc9FomP3ueKuyA9';

export const demoConfig = loadConfig({});
export const liveConfig = loadConfig({
  DEMO_MODE: 'false',
  COINGECKO_API_KEY: 'key-that-must-not-leak',
  LLM_API_KEY: 'x',
  LLM_MODEL: 'x',
  PRENEWS_WINDOW_SEC: '600',
});

export const event: NewsEvent = {
  newsId: 4242,
  title: 'Protocol ships a big upgrade',
  url: 'https://news.example.com/upgrade',
  publishedAt: new Date(T).toISOString(),
  ingestedAt: new Date(T + 42 * SEC).toISOString(),
  mint: MINT,
  symbol: 'TKN',
};

const pool = {
  id: `solana_${POOL}`,
  attributes: {
    address: POOL,
    name: 'TKN / SOL',
    pool_created_at: null,
    base_token_price_usd: '1',
    fdv_usd: null,
    market_cap_usd: null,
    reserve_in_usd: '1000000',
    price_change_percentage: { h1: '0', h6: '0', h24: '0' },
    volume_usd: { h1: '0', h6: '0', h24: '0' },
    transactions: { h1: { buys: 1, sells: 1 }, h24: { buys: 1, sells: 1 } },
  },
  relationships: { base_token: { data: { id: `solana_${MINT}` } } },
};

function rawTrade(t: ReturnType<typeof trade>) {
  return {
    attributes: {
      block_timestamp: new Date(t.at).toISOString(),
      tx_hash: t.txHash,
      kind: t.kind,
      from_token_address: 'a',
      to_token_address: 'b',
      from_token_amount: '1',
      to_token_amount: '2',
      volume_in_usd: String(t.usd),
      tx_from_address: t.wallet ?? undefined,
      is_anomalous: t.anomalous,
    },
  };
}

/** A candle that starts `minutesAfter` minutes after the publication. */
export const candle = (minutesAfter: number, open: number, close: number) =>
  [
    T / SEC + minutesAfter * 60,
    open,
    Math.max(open, close),
    Math.min(open, close),
    close,
    10,
  ] as const;

export interface FakeData {
  trades?: ReturnType<typeof trade>[];
  candles?: (readonly number[])[];
  /** Makes the candles route fail. */
  noCandles?: boolean;
  /** Makes the trades routes fail. */
  noTrades?: boolean;
}

/** A CoinGecko source whose routes answer from `data`, each answer run through the route's schema. */
export function fakeCoingecko(config: Config, data: FakeData) {
  const respond = (request: Request<z.ZodType>): unknown => {
    if (request.path.endsWith('/pools')) return { data: [pool] };
    if (request.path.endsWith('/trades/range')) {
      if (data.noTrades) throw new Error('no trades');
      const from = Number(request.query.from) * SEC;
      const to = Number(request.query.to) * SEC;
      const inRange = (data.trades ?? [])
        .filter((t) => t.at >= from && t.at <= to)
        .sort((a, b) => b.at - a.at);
      const offset = Number(request.query.cursor ?? 0);
      const perPage = Number(request.query.per_page);
      return {
        data: inRange.slice(offset, offset + perPage).map(rawTrade),
        meta: { next_cursor: offset + perPage < inRange.length ? String(offset + perPage) : null },
      };
    }
    if (request.path.includes('/ohlcv/')) {
      if (data.noCandles) throw new Error('no candles');
      return { data: { attributes: { ohlcv_list: data.candles ?? [] } } };
    }
    throw new Error(`unexpected route ${request.path}`);
  };
  return createCoingeckoSource(config, async (request) => request.schema.parse(respond(request)));
}
