import type { MovingNow } from '@angler-movers/core';
import { describe, expect, it, vi } from 'vitest';
import { sortRows, storedDayVolume, tabHref, tabOf, withYoungPools } from './moving-tabs.ts';

vi.mock('server-only', () => ({}));
const { poolOf } = await import('./markets.ts');

const row = (symbol: string, changePct: number, volume: number, window = '24h') => ({
  item: {
    move: { token: { symbol, mint: `${symbol}-mint` }, changePct, window },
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

  it('takes the stored volume of a move as its 24 h volume only when the move is over 24 h', () => {
    const sixHours = row('D', 22.58, 293_230, '6h');
    expect(storedDayVolume(sixHours.item)).toBeUndefined();
    expect(storedDayVolume(row('E', 79.82, 785_750).item)?.value).toBe(785_750);
    expect(
      sortRows([sixHours, row('A', 5, 100)], 'traded', new Map()).map(
        (r) => r.item.move.token.symbol,
      ),
    ).toEqual(['A', 'D']);
  });

  it('leaves out the 24 h change of a pool younger than a day, and ranks it last', () => {
    const NOW = Date.parse('2026-12-13T10:00:00Z');
    const opened = (at: string, r: ReturnType<typeof row>) => ({
      item: { ...r.item, created: { value: at } } as unknown as MovingNow,
    });
    // ZETA, 13 Dec: a pool opened an hour before read +1468787.66% over 24 h.
    const young = opened('2026-12-13T09:00:00Z', row('ZETA', 900, 10));
    const old = opened('2026-12-10T09:00:00Z', row('OLD', 3, 10));
    const read = new Map([
      ['ZETA-mint', { change24h: 1_468_787.66, price: 1 }],
      ['OLD-mint', { change24h: 12 }],
    ]);
    const markets = withYoungPools(read, [young, old], NOW);
    expect(markets.get('ZETA-mint')).toEqual({ price: 1, change24h: undefined, young: true });
    expect(markets.get('OLD-mint')).toEqual({ change24h: 12 });
    const order = (tab: 'gainers' | 'losers') =>
      sortRows([young, old, ...rows], tab, markets).map((r) => r.item.move.token.symbol);
    expect(order('gainers')).toEqual(['C', 'OLD', 'A', 'B', 'ZETA']);
    expect(order('losers')).toEqual(['B', 'A', 'OLD', 'C', 'ZETA']);
  });

  it('also takes a pool as young when its first candle is under a day old', () => {
    const NOW = Date.parse('2026-12-13T12:00:00Z');
    // USPR, 13 Dec: a 1 h move on a pool opened at 09:16 read +15,669.76% over 24 h; its note stored no creation time.
    const uspr = row('USPR', 26.73, 10);
    const read = new Map([
      ['USPR-mint', { change24h: 15_669.76, firstTradeAt: Date.parse('2026-12-13T09:00:00Z') }],
      ['A-mint', { change24h: 4, firstTradeAt: Date.parse('2026-12-06T12:00:00Z') }],
    ]);
    const markets = withYoungPools(read, [uspr, rows[0] as ReturnType<typeof row>], NOW);
    expect(markets.get('USPR-mint')?.young).toBe(true);
    expect(markets.get('USPR-mint')?.change24h).toBeUndefined();
    expect(markets.get('A-mint')?.change24h).toBe(4);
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
