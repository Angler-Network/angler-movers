import { describe, expect, it } from 'vitest';
import { loadConfig } from '../config/config.ts';
import type { Evidence, Note } from '../data-model.ts';
import { LIQUIDITY_LABEL, POOL_VOLUME_LABEL } from '../evidence/items/coingecko-items.ts';
import { cardFigures, poolVolumeName } from './card.ts';
import { moveCard } from './moving-post-card.ts';

const source = {
  provider: 'coingecko' as const,
  url: 'https://www.geckoterminal.com/solana/pools/x',
  endpoint: '/x',
  fetchedAt: '2026-12-12T10:00:00.000Z',
};
const item = (id: string, kind: Evidence['kind'], label: string, value: number): Evidence => ({
  id,
  kind,
  label,
  value,
  unit: 'usd',
  source,
});

describe('the volume of a move', () => {
  it('is the pool volume of the window on the card, the picture and the post, never the token volume of a day', () => {
    const evidence = [
      item('e1', 'volume', 'Trading volume of the token over the last 24 hours', 19_700_000),
      item('e2', 'volume', POOL_VOLUME_LABEL, 1_930_000),
      item('e3', 'liquidity', LIQUIDITY_LABEL, 17_970_000),
    ];
    const note = {
      move: {
        token: { symbol: 'PUMP', name: 'Pump', mint: 'M'.repeat(44) },
        window: '24h',
        changePct: 12,
        trigger: 'gainers_losers',
        detectedAt: source.fetchedAt,
      },
      draft: { headline: 'PUMP rose', sentences: [] },
      evidence,
    } as unknown as Note;

    expect(cardFigures(evidence).volume?.value).toBe(1_930_000);
    const card = moveCard(note, loadConfig({}).evidence);
    expect(card.fields.map((field) => field.name)).toEqual([
      'Change',
      poolVolumeName('24h'),
      'Pool liquidity',
    ]);
    expect(card.fields[1]?.value).toBe('$1.93M');
  });
});
