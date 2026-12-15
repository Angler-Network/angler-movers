import type { AnalysisOptions } from '../trades-before-news/analysis/analyze.ts';
import type { Series } from '../trades-before-news/analysis/series.ts';
import type { Trade } from '../trades-before-news/analysis/trade.ts';

export const T = Date.parse('2026-12-08T12:00:00Z');
export const WINDOW_SEC = 600;

/** Rules that flag nothing: a test that wants a floor share or an automated wallet sets them. */
export const NO_BOT_RULES: Pick<AnalysisOptions, 'minBuyShare' | 'bot'> = {
  minBuyShare: 0,
  bot: {
    perMinute: Number.POSITIVE_INFINITY,
    sideTrades: Number.POSITIVE_INFINITY,
    equalAmounts: Number.POSITIVE_INFINITY,
  },
};
export const SEC = 1000;

let counter = 0;

/** A synthetic trade `secondsBefore` seconds before the publication. */
export function trade(secondsBefore: number, over: Partial<Trade> = {}): Trade {
  counter++;
  return {
    id: `id${counter}`,
    txHash: `tx${counter}`,
    at: T - secondsBefore * SEC,
    kind: 'buy',
    usd: 100,
    wallet: `wallet${counter}`,
    anomalous: false,
    ...over,
  };
}

/** A series complete from `reachSec` seconds before the publication up to the publication. */
export function series(trades: Trade[], reachSec: number, toSec = 0): Series {
  return {
    trades,
    from: T - reachSec * SEC,
    to: T - toSec * SEC,
    endpoint: '/onchain/networks/solana/pools/p/trades',
  };
}
