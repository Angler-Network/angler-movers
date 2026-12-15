import type { Evidence } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { figuresAt } from './figures-at.ts';

const item = (kind: Evidence['kind'], fetchedAt: string) =>
  ({
    id: 'e1',
    kind,
    label: kind,
    value: 1,
    unit: 'usd',
    source: { provider: 'coingecko', url: 'https://example.test', fetchedAt },
  }) as Evidence;

describe('the time the figures of a note were read', () => {
  it('is the read of the price when the note has one, else the time of the note', () => {
    const createdAt = '2026-12-13T05:11:00.000Z';
    expect(
      figuresAt({
        createdAt,
        evidence: [item('volume', 'x'), item('price', '2026-12-13T05:10:02.000Z')],
      }),
    ).toBe('2026-12-13T05:10:02.000Z');
    expect(figuresAt({ createdAt, evidence: [item('volume', '2026-12-13T05:09:00.000Z')] })).toBe(
      createdAt,
    );
  });
});
