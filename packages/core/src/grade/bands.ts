import type { Band, BandEdges, Direction } from './expectation-schema.ts';

/** A move of exactly the flat edge is already "small", and of exactly the large edge already "large". */
export function bandOf(pct: number, { flatPct, largePct }: BandEdges): Band {
  const size = Math.abs(pct);
  if (size < flatPct) return 'flat';
  return size < largePct ? 'small' : 'large';
}

export function directionOf(pct: number, band: Band): Direction {
  if (band === 'flat') return 'flat';
  return pct > 0 ? 'up' : 'down';
}
