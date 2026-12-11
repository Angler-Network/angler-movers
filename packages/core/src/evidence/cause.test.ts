import { describe, expect, it } from 'vitest';
import type { Evidence } from '../model.ts';
import { causeOf } from './cause.ts';
import { PRICE_CHANGE_LABEL } from './coingecko-items.ts';
import { MARKET_CHANGE_LABEL } from './fetch-coingecko.ts';

const item = (kind: Evidence['kind'], label: string, value: number | string) =>
  ({ id: 'e1', kind, label, value, unit: 'pct', source: {} }) as Evidence;

const own = (pct: number) => item('price_change', PRICE_CHANGE_LABEL, pct);
const sol = (pct: number) => item('price_change', MARKET_CHANGE_LABEL, pct);
const news = item('news', 'News headline', 'x');
const rules = { marketShare: 0.5 };

describe('the cause label of a move', () => {
  it.each([
    [
      'SOL fell with the token, by half of its change or more',
      -20,
      [own(-20), sol(-12)],
      'with-the-market',
    ],
    ['SOL moved the other way', -20, [own(-20), sol(+8), news], 'news'],
    ['SOL moved the same way by less than half', 30, [own(30), sol(5)], 'unknown'],
    [
      'the market and the news both fit: the market comes first',
      25,
      [own(25), sol(20), news],
      'with-the-market',
    ],
    ['no SOL figure (a 6 hour window) and a news item', 18, [own(18), news], 'news'],
    [
      'a new pool',
      18,
      [own(18), item('new_pool', 'Creation time of the top pool', 'x')],
      'new-pool',
    ],
    ['large trades', -18, [own(-18), item('large_trades', 'Large trades', 5)], 'large-trades'],
    ['nothing in the data', 18, [own(18)], 'unknown'],
  ])('%s', (_, changePct, evidence, cause) => {
    expect(causeOf({ changePct }, evidence, rules)).toBe(cause);
  });
});
