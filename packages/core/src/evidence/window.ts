import type { Move } from '../model.ts';

export type MoveWindow = Move['window'];

/**
 * Length of each move window, the key of that window in CoinGecko pool data, and how a note names
 * it: the text is stored as evidence, so a note never writes a number of hours itself.
 */
export const WINDOWS = {
  '1h': { hours: 1, poolKey: 'h1', text: '1 hour' },
  '6h': { hours: 6, poolKey: 'h6', text: '6 hours' },
  '24h': { hours: 24, poolKey: 'h24', text: '24 hours' },
} as const satisfies Record<
  MoveWindow,
  { hours: number; poolKey: 'h1' | 'h6' | 'h24'; text: string }
>;
