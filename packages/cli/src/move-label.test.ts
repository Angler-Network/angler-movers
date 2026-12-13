import type { Move } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { moveLabel } from './move-label.ts';

const move = (over: Partial<Move>): Move => ({
  token: { symbol: 'UOF', name: 'UOF', mint: 'M' },
  trigger: 'trending_pool',
  changePct: 11_271_659.34,
  window: '24h',
  detectedAt: '2026-12-11T12:00:00.000Z',
  ...over,
});

describe('moveLabel', () => {
  it('gives the token, the change and the span of a move', () => {
    expect(moveLabel(move({ changePct: 12.5 }))).toBe('UOF +12.50% 24h');
  });

  it('names a new pool, and prints no percentage that reads as a move of millions of percent', () => {
    const label = moveLabel(move({ sinceOpen: true }));
    expect(label).toBe('UOF new pool, change since its first candle');
    expect(label).not.toMatch(/\d/);
  });
});
