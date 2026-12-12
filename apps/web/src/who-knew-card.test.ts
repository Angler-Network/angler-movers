import type { WhoKnewNote } from '@angler-movers/core';
import { describe, expect, it } from 'vitest';
import { cardLine } from './who-knew-card.ts';

const item = (id: string, value: string | number, unit: string, kind = 'trades') =>
  ({ id, kind, value, unit }) as WhoKnewNote['evidence'][number];

const note = (covered: 'yes' | 'no') => ({
  evidence: [
    item('e1', 925.93, 'usd'),
    item('e2', 0, 'usd'),
    item('e3', 2, 'count'),
    item('e4', 0.05, 'pct', 'price_change'),
    item('e5', 'full window', 'text'),
    item('e6', covered, 'text'),
    item('e7', 'part window', 'text'),
  ],
  summary: [
    {
      pool: 'e0',
      series: 'all' as const,
      empty: false,
      buyers: [],
      buyUsd: 'e1',
      sellUsd: 'e2',
      wallets: 'e3',
      window: 'e5',
      covers: 'e7',
      covered: 'e6',
      after: { change: 'e4' },
    },
  ],
});

describe('cardLine', () => {
  it('reads each figure from a stored item and names the window the trades cover', () => {
    const line = cardLine(note('yes'));
    expect(line?.figures.map(({ text }) => text)).toEqual([
      'Bought $925.93',
      'Sold nothing',
      '2 wallets',
      'Price after +0.05%',
    ]);
    expect(line?.figures[3]?.direction).toBe('up');
    expect(line?.window).toBe('full window');
  });

  it('names the part of the window the data holds when the data does not cover all of it', () => {
    expect(cardLine(note('no'))?.window).toBe('part window');
  });

  it('says nothing for a note with no pool that holds a trade', () => {
    expect(cardLine({ evidence: [], summary: [] })).toBeUndefined();
  });
});
