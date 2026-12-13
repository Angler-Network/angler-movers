import type { MovingNow } from '@angler-movers/core';
import { describe, expect, it, vi } from 'vitest';
import { sortRows, tabHref, tabOf } from './moving-tabs.ts';

vi.mock('server-only', () => ({}));
const { poolOf } = await import('./markets.ts');

const row = (symbol: string, changePct: number, volume: number) => ({
  item: {
    move: { token: { symbol, mint: `${symbol}-mint` }, changePct },
    volume: { value: volume },
  } as unknown as MovingNow,
});

describe('the tabs of the moving table', () => {
  const rows = [row('A', 5, 100), row('B', -30, 900), row('C', 40, 50)];
  const live = new Map([['C-mint', { change24h: -2, volume24h: 5_000 }]]);

  it('orders by 24 h volume, gainers and losers, the live read first and the stored move else', () => {
    expect(sortRows(rows, 'traded', live).map((r) => r.item.move.token.symbol)).toEqual([
      'C',
      'B',
      'A',
    ]);
    expect(sortRows(rows, 'gainers', live).map((r) => r.item.move.token.symbol)).toEqual([
      'A',
      'C',
      'B',
    ]);
    expect(sortRows(rows, 'losers', live).map((r) => r.item.move.token.symbol)).toEqual([
      'B',
      'C',
      'A',
    ]);
    expect(sortRows(rows, 'newest', live)).toEqual(rows);
  });

  it('reads the tab from the address and writes it back', () => {
    expect(tabOf(undefined)).toBe('traded');
    expect(tabOf('losers')).toBe('losers');
    expect(tabOf('nonsense')).toBe('traded');
    expect(tabHref('traded')).toBe('/');
    expect(tabHref('gainers')).toBe('/?tab=gainers');
  });

  it('finds the pool address in the route of a stored figure', () => {
    expect(
      poolOf(
        '/onchain/networks/solana/pools/9KuvnC5Bta3YnGxaJ9tNLUQdbSv8Tmjc5F3KUaGTNgtT/ohlcv/minute',
      ),
    ).toBe('9KuvnC5Bta3YnGxaJ9tNLUQdbSv8Tmjc5F3KUaGTNgtT');
    expect(
      poolOf(
        'https://www.geckoterminal.com/solana/pools/BZNokmZvG8N6rA3ja22ZbHYtaU6sJavc6tbVQkhQ4gS8',
      ),
    ).toBe('BZNokmZvG8N6rA3ja22ZbHYtaU6sJavc6tbVQkhQ4gS8');
    expect(poolOf('/onchain/networks/solana/tokens/x')).toBeUndefined();
  });
});
