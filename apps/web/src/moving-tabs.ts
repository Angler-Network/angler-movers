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

/** The 24 h volume of a token: read live when the read answered, else the volume its move stored. */
const volumeOf = (row: Row, markets: ReadonlyMap<string, TokenMarket>) => {
  const live = markets.get(row.item.move.token.mint)?.volume24h;
  if (live !== undefined) return live;
  const stored = row.item.volume?.value;
  return typeof stored === 'number' ? stored : 0;
};

/** The change that ranks gainers and losers: the 24 h change when read, else the change of the move. */
const changeOf = (row: Row, markets: ReadonlyMap<string, TokenMarket>) =>
  markets.get(row.item.move.token.mint)?.change24h ?? row.item.move.changePct;

/** The rows in the order of a tab. Newest keeps the order of the list; the others sort a copy. */
export function sortRows<T extends Row>(
  rows: readonly T[],
  tab: MovingTab,
  markets: ReadonlyMap<string, TokenMarket>,
): T[] {
  const copy = [...rows];
  if (tab === 'traded') return copy.sort((a, b) => volumeOf(b, markets) - volumeOf(a, markets));
  if (tab === 'gainers') return copy.sort((a, b) => changeOf(b, markets) - changeOf(a, markets));
  if (tab === 'losers') return copy.sort((a, b) => changeOf(a, markets) - changeOf(b, markets));
  return copy;
}
