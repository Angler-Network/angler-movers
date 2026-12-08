import type { Series } from './series.ts';
import type { Trade } from './trade.ts';

export const T = Date.parse('2026-12-08T12:00:00Z');
export const WINDOW_SEC = 600;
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
