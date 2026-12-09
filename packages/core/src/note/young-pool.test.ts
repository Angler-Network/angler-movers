import { describe, expect, it, vi } from 'vitest';
import {
  POOL_CREATED_LABEL,
  PRICE_CHANGE_LABEL,
  PRICE_WINDOW_LABEL,
  TOKEN_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence, Move } from '../model.ts';
import { evidenceById, toPlainText } from './placeholders.ts';
import type { NoteModel } from './provider.ts';
import { writeDraft } from './write.ts';

const SOURCE = {
  provider: 'coingecko',
  url: 'https://www.coingecko.com/en/coins/example',
  endpoint: '/onchain/pools',
  fetchedAt: '2026-12-08T22:57:00.000Z',
} as const;

const item = (
  id: string,
  kind: Evidence['kind'],
  label: string,
  value: number | string,
  unit: Evidence['unit'],
): Evidence => ({ id, kind, label, value, unit, source: SOURCE });

/** The AU79 note of issue 197: a pool opened 31 minutes before the note, a change of 11,765.87% in a 1 hour window. */
const au79: Evidence[] = [
  item('e1', 'token', TOKEN_LABEL, 'AU79', 'text'),
  item('e2', 'price_change', PRICE_CHANGE_LABEL, 11765.87, 'pct'),
  item('e3', 'window', PRICE_WINDOW_LABEL, '1 hour', 'text'),
  item('e4', 'pool', POOL_CREATED_LABEL, '2026-12-08T22:26:00Z', 'time'),
];

const move: Move = {
  token: { symbol: 'AU79', name: 'AU79', mint: '1'.repeat(32) },
  trigger: 'gainers_losers',
  changePct: 11765.87,
  window: '1h',
  detectedAt: '2026-12-08T22:57:00.000Z',
};

const draftOf = (text: string, evidence: string[]) => ({
  headline: 'AU79 rose',
  sentences: [{ text, evidence }],
});

describe('a note of a pool younger than its window', () => {
  it('states the pool age in a sentence the agent writes, and the change since the pool opened', async () => {
    const model: NoteModel = {
      draft: vi.fn().mockResolvedValue(draftOf('The price rose {e2}.', ['e2'])),
    };
    const draft = await writeDraft(move, au79, model);
    const plain = (text: string) => toPlainText(text, evidenceById(au79));
    expect(plain(draft?.headline ?? '')).toBe(
      'AU79: +11,765.87% since its pool opened at 22:26 UTC, 8 Dec 2026',
    );
    expect(plain(draft?.sentences[0]?.text ?? '')).toBe(
      'The top pool was created at 22:26 UTC, 8 Dec 2026, less than 1 hour before the data was read, so the change and the price range start at its first trade.',
    );
    expect(model.draft).toHaveBeenCalledTimes(1);
  });

  it('rejects a draft that gives the change over the last window, and accepts the fix', async () => {
    const wrong = draftOf('The price rose {e2} over the last {e3}.', ['e2', 'e3']);
    const right = draftOf('The price rose {e2}.', ['e2']);
    const model: NoteModel = {
      draft: vi.fn().mockResolvedValueOnce(wrong).mockResolvedValue(right),
    };
    const draft = await writeDraft(move, au79, model);
    expect(model.draft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(model.draft).mock.calls[1]?.[2]?.issues[0]?.problem).toMatch(
      /pool is younger than the window/,
    );
    expect(draft?.sentences).toHaveLength(2);
  });

  it('keeps the usual headline and window for a pool as old as the window', async () => {
    const old = au79.filter((entry) => entry.id !== 'e4');
    const model: NoteModel = {
      draft: async () => draftOf('The price rose {e2} over the last {e3}.', ['e2', 'e3']),
    };
    const draft = await writeDraft(move, old, model);
    expect(toPlainText(draft?.headline ?? '', evidenceById(old))).toBe(
      'AU79: +11,765.87% over the last 1 hour',
    );
    expect(draft?.sentences).toHaveLength(1);
  });
});
