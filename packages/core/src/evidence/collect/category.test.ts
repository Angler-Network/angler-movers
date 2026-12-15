import { describe, expect, it } from 'vitest';
import type { Move } from '../../data-model.ts';
import { AT, sources } from '../../testing/evidence.ts';
import { CATEGORY_CHANGE_LABEL, collectCategory } from './fetch-coingecko.ts';

const move = (over: Partial<Move>): Move => ({
  token: { symbol: 'X', name: 'X', mint: 'M', coingeckoId: 'coin-x' },
  trigger: 'followed',
  changePct: -20,
  window: '24h',
  detectedAt: AT,
  ...over,
});

/** The recorded source with the coin and the category list replaced: `coin` lists its categories by name. */
const source = (coinCategories: string[], list: ReturnType<typeof row>[]) => {
  const sourced = (data: unknown, fixture: string) => ({
    data,
    endpoint: '/x',
    pageUrl: 'https://example.com',
    fixture,
  });
  return {
    ...sources.coingecko,
    coin: async () =>
      sourced({ id: 'coin-x', symbol: 'x', name: 'X', categories: coinCategories }, 'coins/x.json'),
    categories: async () => sourced(list, 'categories/list.json'),
  } as unknown as typeof sources.coingecko;
};
const row = (name: string, cap: number | null, change: number | null) => ({
  id: name.toLowerCase(),
  name,
  market_cap: cap,
  market_cap_change_24h: change,
});
const ctx = { at: AT, warn: () => {} };

describe('the category change of a move', () => {
  const list = [
    row('Solana Ecosystem', null, null),
    row('Memes', 5_000, -3),
    row('Launchpad', 1_000, -11.5),
    row('Gaming', 50, 4),
  ];

  it('is the 24 hour change of the smallest category the coin lists, named in its label', async () => {
    const items = await collectCategory(
      move({}),
      source(['Solana Ecosystem', 'Memes', 'Launchpad'], list),
      ctx,
    );
    expect(items).toMatchObject([
      {
        kind: 'market_cap',
        label: `${CATEGORY_CHANGE_LABEL}: Launchpad`,
        value: -11.5,
        unit: 'pct',
      },
    ]);
  });

  it.each([
    ['a move of another window', move({ window: '1h' }), ['Launchpad']],
    [
      'a token with no CoinGecko coin',
      move({ token: { symbol: 'X', name: 'X', mint: 'M' } }),
      ['Launchpad'],
    ],
    ['a coin whose categories have no change', move({}), ['Solana Ecosystem']],
  ])('is none for %s', async (_name, noted, categories) => {
    expect(await collectCategory(noted, source(categories, list), ctx)).toEqual([]);
  });
});
