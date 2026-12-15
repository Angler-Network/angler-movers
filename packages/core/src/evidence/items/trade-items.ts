import { iso } from '../../util/time.ts';
import { type EvidenceDraft, entry } from '../collect/draft.ts';
import type { TradesRangeResponse } from './coingecko-types.ts';
import { sourceOf } from './source.ts';

export const BUY_TRADES_LABEL = 'Buy trades of the top pool in the period read';
export const SELL_TRADES_LABEL = 'Sell trades of the top pool in the period read';
export const TRADES_COUNT_LABEL = 'Number of trades of the top pool in the period read';
export const TRADES_RANGE_LABEL = 'Time range of the trades read';

/**
 * The buy and sell counts of the trades of the move window that the range route returned, the number
 * of trades and the range they cover, first to last trade. A pool with more trades than the page
 * limit reads gives only the newest ones, so a count says nothing without how far back it reaches.
 */
export function tradeItems(response: TradesRangeResponse, at: string): EvidenceDraft[] {
  const trades = response.data.data;
  if (trades.length === 0) return [];
  const source = sourceOf(response, at);
  const buys = trades.filter((trade) => trade.attributes.kind === 'buy').length;
  const times = trades.map((trade) => Date.parse(trade.attributes.block_timestamp));
  const range = `${iso(Math.min(...times))} to ${iso(Math.max(...times))}`;
  return [
    ...entry('trades', BUY_TRADES_LABEL, buys, 'count', source),
    ...entry('trades', SELL_TRADES_LABEL, trades.length - buys, 'count', source),
    ...entry('trades', TRADES_COUNT_LABEL, trades.length, 'count', source),
    ...entry('window', TRADES_RANGE_LABEL, range, 'period', source),
  ];
}
