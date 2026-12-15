import type { Evidence } from '../data-model.ts';
import { isFlatChange } from './format.ts';

/**
 * `ABC: +5% over the last 1 hour`. A change that rounds to zero is no move, so the headline says
 * "flat" and gives the figure after it: `ABC: flat over the last 1 hour (+0.001%)`.
 */
export function headlineText(tokenId: string, change: Evidence, rest: string): string {
  const flat = typeof change.value === 'number' && isFlatChange(change.value);
  return flat
    ? `{${tokenId}}: flat ${rest} ({${change.id}})`
    : `{${tokenId}}: {${change.id}} ${rest}`;
}
