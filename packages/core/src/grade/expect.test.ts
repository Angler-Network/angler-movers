import { describe, expect, it } from 'vitest';
import { expectReaction } from './expect.ts';
import { config, evidenceItem, POOL } from './testing.ts';

const change = (value: number, url?: string) =>
  evidenceItem(
    'e4',
    'price_change',
    'Price change of the top pool over the window',
    value,
    'pct',
    url,
  );
const buys = (value: number) =>
  evidenceItem('e8', 'trades', 'Buy trades among the latest trades', value, 'count');
const sells = (value: number) =>
  evidenceItem('e9', 'trades', 'Sell trades among the latest trades', value, 'count');

describe('expectReaction', () => {
  it('expects a rise at the pace of the move when the trades agree', () => {
    const result = expectReaction([change(12), buys(15), sells(5)], '6h', config.grade);
    expect(result).toMatchObject({
      direction: 'up',
      band: 'small',
      pool: POOL,
      evidence: ['e4', 'e8', 'e9'],
      inputs: { changePct: 12, windowHours: 6, buyShare: 0.75, expectedPct: 2 },
    });
  });

  it('expects a fall when a fall is confirmed by the sellers, and a large band for a fast move', () => {
    const result = expectReaction([change(-40), buys(3), sells(17)], '6h', config.grade);
    expect(result).toMatchObject({ direction: 'down', band: 'large' });
  });

  it.each([
    ['a fall that the buyers contradict', change(-40), buys(15), sells(5)],
    ['a rise that the sellers contradict', change(12), buys(5), sells(15)],
  ])('makes no expectation for %s', (_, move, bought, sold) => {
    expect(expectReaction([move, bought, sold], '6h', config.grade)).toBeUndefined();
  });

  it('expects flat when the pace is below the flat edge', () => {
    const result = expectReaction([change(6), buys(15), sells(5)], '24h', config.grade);
    expect(result).toMatchObject({ direction: 'flat', band: 'flat' });
  });

  it('gives no expectation when an input is missing, there are too few trades or the pool is unknown', () => {
    expect(expectReaction([change(12), buys(15)], '6h', config.grade)).toBeUndefined();
    expect(expectReaction([buys(15), sells(5)], '6h', config.grade)).toBeUndefined();
    expect(expectReaction([change(12), buys(4), sells(5)], '6h', config.grade)).toBeUndefined();
    const tokenPage = 'https://www.geckoterminal.com/solana/tokens/mint1';
    expect(
      expectReaction([change(12, tokenPage), buys(15), sells(5)], '6h', config.grade),
    ).toBeUndefined();
  });
});
