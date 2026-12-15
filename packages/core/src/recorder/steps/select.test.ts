import { describe, expect, it } from 'vitest';
import type { Move } from '../../data-model.ts';
import type { ApiNewsPage } from '../../sources/angler/schema.ts';
import { type Candidate, pickOrder } from './select.ts';

const TO = new Date('2026-12-08T12:00:00.000Z');
const LOOKBACK = { hours: 72, steps: 3, to: TO };
const hoursAgo = (hours: number) => new Date(TO.getTime() - hours * 3_600_000).toISOString();

function move(symbol: string, coingeckoId?: string): Move {
  return {
    token: {
      symbol,
      name: symbol,
      mint: symbol.padEnd(32, '1'),
      ...(coingeckoId ? { coingeckoId } : {}),
    },
    trigger: 'gainers_losers',
    changePct: 20,
    window: '24h',
    detectedAt: TO.toISOString(),
  };
}

/** A page with one article that many hours old. */
function page(...ages: number[]): ApiNewsPage {
  return {
    items: ages.map((age, id) => ({
      id,
      url: `https://news.example.com/${id}`,
      title: 'x',
      coins: [],
      importance_score: 10,
      published_at: hoursAgo(age),
    })),
  };
}

const order = (candidates: Candidate[]) =>
  pickOrder(candidates, LOOKBACK).map((pick) => pick.move.token.symbol);

describe('pickOrder', () => {
  it('puts coins with news first, the narrowest window first, then coins with no news', () => {
    const ranked = order([
      { move: move('NONEWS', 'c1'), page: page() },
      { move: move('WIDE', 'c2'), page: page(200) },
      { move: move('NARROW', 'c3'), page: page(10) },
      { move: move('NOPAGE', 'c4'), page: undefined },
    ]);
    expect(ranked).toEqual(['NARROW', 'WIDE', 'NONEWS', 'NOPAGE']);
  });

  it('keeps the detector order inside a group', () => {
    const ranked = order([
      { move: move('FIRST', 'c1'), page: page(5) },
      { move: move('SECOND', 'c2'), page: page(6) },
    ]);
    expect(ranked).toEqual(['FIRST', 'SECOND']);
  });

  it('puts a token with news but no coin id after the coins, and drops one with neither', () => {
    const ranked = order([
      { move: move('NOCOIN', undefined), page: page(5) },
      { move: move('BARE', undefined), page: page() },
      { move: move('COIN', 'c1'), page: page() },
    ]);
    expect(ranked).toEqual(['COIN', 'NOCOIN']);
  });

  it('records only the articles of the window the move qualified in', () => {
    const [pick] = pickOrder([{ move: move('WIDE', 'c1'), page: page(100, 200, 300) }], LOOKBACK);
    expect(pick?.news?.items).toHaveLength(1);
    const [none] = pickOrder([{ move: move('NONE', 'c1'), page: page(500) }], LOOKBACK);
    expect(none?.news).toBeUndefined();
  });
});
