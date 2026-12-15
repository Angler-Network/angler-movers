import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { CATEGORY_CHANGE_LABEL, MARKET_CHANGE_LABEL } from '../collect/fetch-coingecko.ts';
import { causeLabel, causeOf } from './cause.ts';
import { PRICE_CHANGE_LABEL } from './coingecko-items.ts';

const item = (kind: Evidence['kind'], label: string, value: number | string) =>
  ({ id: 'e1', kind, label, value, unit: 'pct', source: {} }) as Evidence;

const own = (pct: number) => item('price_change', PRICE_CHANGE_LABEL, pct);
const sol = (pct: number) => item('price_change', MARKET_CHANGE_LABEL, pct);
const category = (pct: number) => item('market_cap', `${CATEGORY_CHANGE_LABEL}: Launchpad`, pct);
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
    [
      'SOL is flat and the category fell with the token: with its category',
      -20,
      [own(-20), sol(-1), category(-11)],
      'with-the-category',
    ],
    ['the category moved the other way', -20, [own(-20), category(+9), news], 'news'],
    [
      'the market and the category both fit: the market comes first',
      -20,
      [own(-20), sol(-12), category(-15)],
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

describe('the words of a cause label', () => {
  it.each([
    ['with-the-market', 'Seen with the market'],
    ['with-the-category', 'Seen with its category'],
    ['news', 'Seen with news'],
    ['new-pool', 'Seen with a new pool'],
    ['large-trades', 'Seen with large trades'],
    ['unknown', 'Cause not known'],
  ] as const)('%s reads as what the data shows, not as a claim of why', (cause, text) => {
    expect(causeLabel(cause)).toBe(text);
  });
});
