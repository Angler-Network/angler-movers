import { describe, expect, it } from 'vitest';
import type { Move } from '../../data-model.ts';
import { AT, limits, sources } from '../../testing/evidence.ts';
import { collectInsights } from './fetch-coingecko.ts';

const move = (over: Partial<Move> = {}): Move => ({
  token: { symbol: 'X', name: 'X', mint: 'M', coingeckoId: 'coin-x' },
  trigger: 'followed',
  changePct: 20,
  window: '24h',
  detectedAt: '2026-12-08T12:00:00.000Z',
  ...over,
});

const insight = (postedAt: string, title: string) => ({
  title,
  description: 'd',
  related_coin_ids: ['coin-x'],
  posted_at: postedAt,
});

/** The recorded source with the insights of the coin replaced, as CoinGecko lists them: newest first. */
const source = (list: ReturnType<typeof insight>[]) =>
  ({
    ...sources.coingecko,
    insights: async () => ({
      data: list,
      endpoint: '/insights',
      pageUrl: 'https://www.coingecko.com/en/coins/coin-x',
      fixture: 'insights/coin-x.json',
    }),
  }) as unknown as typeof sources.coingecko;

const ctx = { at: AT, warn: () => {} };
const list = [
  insight('2026-12-08T13:00:00.000Z', 'after the move'),
  insight('2026-12-08T09:30:00.000Z', 'in the window, newer'),
  insight('2026-12-07T20:00:00.000Z', 'in the window, older\nsecond line'),
  insight('2026-12-07T11:59:00.000Z', 'before the window'),
];

describe('the CoinGecko insights of a move', () => {
  it('keeps the insights posted inside the window, newest first, labelled as CoinGecko insights with their time', async () => {
    const items = await collectInsights(move(), source(list), ctx, limits);
    expect(
      items.map(({ kind, label, value, source }) => [kind, label, value, source.provider]),
    ).toEqual([
      [
        'insight',
        'CoinGecko insight posted at 2026-12-08 09:30 UTC',
        'in the window, newer',
        'coingecko',
      ],
      [
        'insight',
        'CoinGecko insight posted at 2026-12-07 20:00 UTC',
        'in the window, older',
        'coingecko',
      ],
    ]);
  });

  it.each([
    ['the cap', { ...limits, insightMaxItems: 1 }, move(), 1],
    ['the setting at 0', { ...limits, insightMaxItems: 0 }, move(), 0],
    [
      'a token with no CoinGecko coin',
      limits,
      move({ token: { symbol: 'X', name: 'X', mint: 'M' } }),
      0,
    ],
    ['a shorter window', limits, move({ window: '1h' }), 0],
  ])('respects %s', async (_name, usedLimits, noted, count) => {
    expect(await collectInsights(noted, source(list), ctx, usedLimits)).toHaveLength(count);
  });

  it('drops the item and says so when the route fails, such as a plan without it', async () => {
    const lines: string[] = [];
    const failing = {
      ...sources.coingecko,
      insights: async () => {
        throw new Error('forbidden');
      },
    } as unknown as typeof sources.coingecko;
    expect(
      await collectInsights(move(), failing, { at: AT, warn: (m) => lines.push(m) }, limits),
    ).toEqual([]);
    expect(lines.join('\n')).toContain('coingecko insights');
  });
});
