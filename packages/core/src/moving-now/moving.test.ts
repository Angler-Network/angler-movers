import { describe, expect, it } from 'vitest';
import type { Evidence, Move, Note } from '../data-model.ts';
import { moveCardOf } from './card.ts';
import { movingNow } from './moving-now.ts';

const NOW = Date.parse('2026-12-11T12:00:00.000Z');
const WINDOWS = { '1h': 3_600, '6h': 21_600, '24h': 86_400 };
const move: Move = {
  token: { symbol: 'JUP', name: 'Jupiter', mint: 'MINT1' },
  trigger: 'gainers_losers',
  changePct: 21,
  window: '1h',
  detectedAt: '2026-12-11T11:30:00.000Z',
};

const item = (id: string, kind: Evidence['kind'], label: string, value: number | string) =>
  ({
    id,
    kind,
    label,
    value,
    unit: kind === 'price_change' ? 'pct' : 'usd',
    source: {},
  }) as Evidence;

const figures = [
  item('e1', 'price_change', 'Price change of the top pool over the window', 21),
  item('e2', 'volume', 'Trading volume of the top pool over the window', 125_000),
  item('e3', 'liquidity', 'Liquidity of the top pool', 900_000),
];
const withNews = [...figures, item('e4', 'news', 'News headline', 'JUP ships')];

const withNameNews = [
  ...figures,
  item('e4', 'news', 'News about the name, published during the move', 'Trump Accounts boost'),
];

const card = (evidence: Evidence[], createdAt = '2026-12-11T11:31:00.000Z') =>
  moveCardOf(move, evidence, { at: createdAt, demo: false, marketShare: 0.5 });
const note = (createdAt: string) =>
  ({
    id: 'n1',
    move,
    draft: {
      headline: 'JUP: up {e1}',
      sentences: [{ text: 'JUP rose {e1} on volume of {e2}.', evidence: ['e1', 'e2'] }],
    },
    evidence: withNews,
    createdAt,
    demo: false,
  }) as unknown as Note;

const input = (notes: Note[], cards = [card(figures)]) => ({
  notes,
  cards,
  windowsSec: WINDOWS,
  marketShare: 0.5,
  now: NOW,
});

describe('Moving now', () => {
  it('shows the move with its figures and "Summary pending" data when the model wrote no note', () => {
    const [only, ...rest] = movingNow(input([]));
    expect(rest).toEqual([]);
    expect(only?.note).toBeUndefined();
    expect([only?.change?.value, only?.volume?.value, only?.liquidity?.value]).toEqual([
      21, 125_000, 900_000,
    ]);
    expect(only?.news).toBe('no');
  });

  it('says news about the name, not news, when only a story with no coin tag names the token', () => {
    const only = card(withNameNews);
    expect(only.news).toBe('name');
    expect(only.cause).toBe('unknown');
  });

  it('replaces the card by the note of the same token and window, with the model paragraph in plain text', () => {
    const [only, ...rest] = movingNow(input([note('2026-12-11T11:40:00.000Z')]));
    expect(rest).toEqual([]);
    expect(only?.note?.paragraph).toBe('JUP rose 21.00% on volume of $125.00K.');
    expect(only?.news).toBe('yes');
  });

  it('gives a card of a pool that opened lately the headline only, not the first sentence of the note', () => {
    const opened = { ...note('2026-12-11T11:40:00.000Z'), move: { ...move, sinceOpen: true } };
    const [only] = movingNow(input([opened as Note]));
    expect(only?.note?.paragraph).toBeUndefined();
    expect(only?.note?.headline).toBe('JUP: up 21.00%');
  });

  it('drops a move whose own window has passed', () => {
    const old = card(figures, '2026-12-11T09:00:00.000Z');
    expect(movingNow(input([], [old]))).toEqual([]);
  });
});

describe('what a card says of its pool', () => {
  it('keeps the pool and, for a pool younger than the window, its creation time, so a card can say which pool and how new', () => {
    const young = [
      ...figures,
      item('e4', 'pool', 'Top pool', 'PUMP / SOL, the most liquid pool that traded'),
      item(
        'e5',
        'pool',
        'Creation time of the top pool, which is younger than the window',
        '2026-12-11T10:30:00.000Z',
      ),
    ];
    const [shown] = movingNow(input([], [card(young)]));
    expect(shown?.pool?.value).toBe('PUMP / SOL, the most liquid pool that traded');
    expect(shown?.created?.value).toBe('2026-12-11T10:30:00.000Z');
    const [plain] = movingNow(input([], [card(figures)]));
    expect(plain?.pool).toBeUndefined();
    expect(plain?.created).toBeUndefined();
  });
});
