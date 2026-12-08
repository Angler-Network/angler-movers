import type { Move } from '../model.ts';

export type MoveWindow = Move['window'];

/** Length of each move window, and the key of that window in CoinGecko pool data. */
export const WINDOWS = {
  '1h': { hours: 1, poolKey: 'h1' },
  '6h': { hours: 6, poolKey: 'h6' },
  '24h': { hours: 24, poolKey: 'h24' },
} as const satisfies Record<MoveWindow, { hours: number; poolKey: 'h1' | 'h6' | 'h24' }>;
