import { describe, expect, it } from 'vitest';
import type { Evidence, Move } from '../../data-model.ts';
import { CHANGE_SINCE_OPEN_LABEL } from './candle-items.ts';
import { noteMove } from './move-change.ts';
import { PRICE_CHANGE_LABEL } from './pool-items.ts';

const THRESHOLD = 10;
const AT = '2026-12-08T10:00:00.000Z';
const move: Move = {
  token: { symbol: 'ENA', name: 'Ethena', mint: 'M'.repeat(44) },
  trigger: 'gainers_losers',
  changePct: 17.2,
  window: '24h',
  detectedAt: AT,
};

const change = (value: number | string, label = PRICE_CHANGE_LABEL): Evidence => ({
  id: 'e1',
  kind: 'price_change',
  label,
  value,
  unit: 'pct',
  source: {
    provider: 'coingecko',
    url: 'https://www.geckoterminal.com/solana/pools/x',
    endpoint: '/onchain/networks/solana/tokens/x/pools',
    fetchedAt: AT,
  },
});

describe('noteMove', () => {
  it.each([
    ['an idle top pool (0%)', [change(0)], /moved 0% over 24h, under the threshold of 10%/],
    ['a change under the threshold', [change(4)], /under the threshold/],
    ['no price change in the evidence', [], /reports no price change/],
    ['a top pool that fell while the move rose', [change(-25)], /against the detected 17.2%/],
  ])('skips a move whose note would cite %s', (_, evidence, reason) => {
    const result = noteMove(move, evidence, THRESHOLD);
    expect(result).toEqual({ skip: expect.stringMatching(reason) });
  });

  it('notes the move with the change the note cites', () => {
    expect(noteMove(move, [change(15.5)], THRESHOLD)).toEqual({
      move: { ...move, changePct: 15.5 },
    });
  });

  it('notes a young pool by the change computed from its candles, and marks the move as since open', () => {
    expect(noteMove(move, [change(186.25, CHANGE_SINCE_OPEN_LABEL)], THRESHOLD)).toEqual({
      move: { ...move, changePct: 186.25, sinceOpen: true },
    });
  });
});
