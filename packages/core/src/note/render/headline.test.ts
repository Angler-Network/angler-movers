import { describe, expect, it, vi } from 'vitest';
import type { Evidence, Move } from '../../data-model.ts';
import { PRICE_CHANGE_LABEL, PRICE_WINDOW_LABEL } from '../../evidence/items/pool-items.ts';
import { TOKEN_LABEL } from '../../evidence/items/token-items.ts';
import type { NoteModel } from '../llm/provider.ts';
import { writeDraft } from '../write.ts';
import { evidenceById, toPlainText } from './placeholders.ts';

const SOURCE = {
  provider: 'coingecko',
  url: 'https://www.coingecko.com/en/coins/example',
  endpoint: '/onchain/pools',
  fetchedAt: '2026-12-08T19:09:00.000Z',
} as const;

const item = (
  id: string,
  kind: Evidence['kind'],
  label: string,
  value: number | string,
  unit: Evidence['unit'],
): Evidence => ({ id, kind, label, value, unit, source: SOURCE });

/** A symbol with a digit, a rise and a fall: the cases where the notes of acceptance pass 3 differed. */
const evidenceOf = (symbol: string, change: number): Evidence[] => [
  item('e1', 'token', TOKEN_LABEL, symbol, 'text'),
  item('e2', 'price_change', PRICE_CHANGE_LABEL, change, 'pct'),
  item('e3', 'window', PRICE_WINDOW_LABEL, '1 hour', 'text'),
];

const move = (symbol: string, changePct: number): Move => ({
  token: { symbol, name: symbol, mint: '1'.repeat(32) },
  trigger: 'gainers_losers',
  changePct,
  window: '1h',
  detectedAt: '2026-12-08T19:09:00.000Z',
});

const answer = (headline: string) => ({
  headline,
  sentences: [{ text: 'The token moved {e2} over the last {e3}.', evidence: ['e2', 'e3'] }],
});

describe('the headline of a move note', () => {
  it.each([
    ['401k', 648.25, '401k: +648.25% over the last 1 hour'],
    ['ETCHY', -23.13, 'ETCHY: −23.13% over the last 1 hour'],
    ['BONK', 0.001, 'BONK: flat over the last 1 hour (+0.001%)'],
  ])(
    'is %s, the signed change and the window, whatever the model wrote; a change that rounds to zero is flat',
    async (symbol, change, expected) => {
      const evidence = evidenceOf(symbol, change);
      const model: NoteModel = {
        draft: vi.fn().mockResolvedValue(answer('Token up 648.25% in the top pool')),
      };
      const draft = await writeDraft(move(symbol, change), evidence, model);
      expect(draft && toPlainText(draft.headline, evidenceById(evidence))).toBe(expected);
      expect(model.draft).toHaveBeenCalledTimes(1);
    },
  );

  it('keeps the model headline when the evidence has no token item', async () => {
    const evidence = evidenceOf('ETCHY', -23.13).slice(1);
    const written = {
      headline: 'The price fell {e2} over the last {e3}',
      sentences: [{ text: 'The price fell {e2} over the last {e3}.', evidence: ['e2', 'e3'] }],
    };
    const draft = await writeDraft(move('ETCHY', -23.13), evidence, { draft: async () => written });
    expect(draft?.headline).toBe(written.headline);
  });
});
