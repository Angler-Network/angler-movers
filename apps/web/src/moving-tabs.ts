import type { MovingNow } from '@angler-movers/core';
import type { TokenMarket } from './markets.ts';

/** The tabs over the markets table, as in Angler Trade: the order of the rows. */
export const TABS = [
  { key: 'traded', label: 'Most traded' },
  { key: 'gainers', label: 'Gainers' },
  { key: 'losers', label: 'Losers' },
  { key: 'newest', label: 'Newest' },
] as const;

export type MovingTab = (typeof TABS)[number]['key'];

export const tabOf = (value: string | string[] | undefined): MovingTab =>
  TABS.find(({ key }) => key === value)?.key ?? 'traded';

export const tabHref = (tab: MovingTab) => (tab === 'traded' ? '/' : `/?tab=${tab}`);

type Row = { item: MovingNow };

/**
 * The volume a move stored, when it is a 24 h volume: the move stores the pool volume over its own
 * window, so a 1 h or 6 h move holds no 24 h figure.
 */
export const storedDayVolume = (item: Pick<MovingNow, 'move' | 'volume'>) =>
  item.move.window === '24h' ? item.volume : undefined;

/** The 24 h volume of a token: read live when the read answered, else the 24 h volume its move stored. */
const volumeOf = (row: Row, markets: ReadonlyMap<string, TokenMarket>) => {
  const live = markets.get(row.item.move.token.mint)?.volume24h;
  if (live !== undefined) return live;
  const stored = storedDayVolume(row.item)?.value;
  return typeof stored === 'number' ? stored : 0;
};

const DAY_MS = 24 * 60 * 60 * 1000;

/**
 * The markets with the 24 h change left out for a token whose top pool opened less than 24 h ago:
 * the change then runs from the first trade of the pool, a tiny price, and reads as thousands of
 * percent. The row says why instead.
 */
export function withYoungPools<T extends Row>(
  markets: ReadonlyMap<string, TokenMarket>,
  rows: readonly T[],
  now: number,
): Map<string, TokenMarket> {
  const shown = new Map(markets);
  for (const { item } of rows) {
    const market = shown.get(item.move.token.mint);
    // The note stores the creation time only when the pool is younger than the move's own window; the
    // candles of the 7 d line show when a pool older than that first traded.
    const created = Date.parse(String(item.created?.value ?? ''));
    const opened = Number.isFinite(created) ? created : market?.firstTradeAt;
    if (market && opened !== undefined && now - opened < DAY_MS) {
      shown.set(item.move.token.mint, { ...market, change24h: undefined, young: true });
    }
  }
  return shown;
}

/** The change that ranks gainers and losers: the 24 h change when read, else the change of the move; none for a young pool. */
const changeOf = (row: Row, markets: ReadonlyMap<string, TokenMarket>) => {
  const market = markets.get(row.item.move.token.mint);
  return market?.young ? undefined : (market?.change24h ?? row.item.move.changePct);
};

/** Larger first, or smaller first; a row with no change goes last either way. */
const byChange =
  (markets: ReadonlyMap<string, TokenMarket>, sign: 1 | -1) =>
  (a: Row, b: Row): number => {
    const x = changeOf(a, markets);
    const y = changeOf(b, markets);
    if (x === undefined || y === undefined)
      return (x === undefined ? 1 : 0) - (y === undefined ? 1 : 0);
    return sign * (y - x);
  };

/** The rows in the order of a tab. Newest keeps the order of the list; the others sort a copy. */
export function sortRows<T extends Row>(
  rows: readonly T[],
  tab: MovingTab,
  markets: ReadonlyMap<string, TokenMarket>,
): T[] {
  const copy = [...rows];
  if (tab === 'traded') return copy.sort((a, b) => volumeOf(b, markets) - volumeOf(a, markets));
  if (tab === 'gainers') return copy.sort(byChange(markets, 1));
  if (tab === 'losers') return copy.sort(byChange(markets, -1));
  return copy;
}
