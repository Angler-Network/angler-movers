import { describe, expect, it, vi } from 'vitest';
import type { Evidence, Move } from '../../data-model.ts';
import {
  CANDLES_RANGE_LABEL,
  CHANGE_SINCE_OPEN_LABEL,
  CLOSE_LATEST_LABEL,
  FIRST_CANDLE_GAP_LABEL,
  FIRST_CANDLE_OPEN_LABEL,
  FIRST_CANDLE_START_LABEL,
  LOW_LABEL,
} from '../../evidence/items/candle-items.ts';
import {
  POOL_CREATED_LABEL,
  PRICE_CHANGE_LABEL,
  PRICE_WINDOW_LABEL,
} from '../../evidence/items/pool-items.ts';
import { TOKEN_LABEL } from '../../evidence/items/token-items.ts';
import type { NoteModel } from '../llm/provider.ts';
import { evidenceById, toPlainText } from '../render/placeholders.ts';
import { writeDraft } from '../write.ts';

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

/** The AU79 pool of issue 197: opened 31 minutes before the note, a 1 hour window. CoinGecko reports 11,765.87% for it. */
const young: Evidence[] = [
  item('e1', 'token', TOKEN_LABEL, 'AU79', 'text'),
  item('e3', 'window', PRICE_WINDOW_LABEL, '1 hour', 'text'),
  item('e4', 'pool', POOL_CREATED_LABEL, '2026-12-08T22:26:00Z', 'time'),
];

/** The change CoinGecko reports for the window, and the same pool with the change computed from its candles (issue 248). */
const reported: Evidence[] = [
  ...young,
  item('e2', 'price_change', PRICE_CHANGE_LABEL, 11765.87, 'pct'),
];
const computed: Evidence[] = [
  ...young,
  item('e5', 'ohlcv', FIRST_CANDLE_OPEN_LABEL, 0.0002911, 'usd'),
  item('e6', 'ohlcv', CLOSE_LATEST_LABEL, 0.000833, 'usd'),
  item(
    'e7',
    'window',
    CANDLES_RANGE_LABEL,
    '2026-12-08T22:27:00.000Z to 2026-12-08T22:57:00.000Z',
    'period',
  ),
  item('e2', 'price_change', CHANGE_SINCE_OPEN_LABEL, 186.2543, 'pct'),
];
/** A pool with no trade in the minute of its creation: its first candle starts 1 minute later. */
const late: Evidence[] = [
  ...computed,
  item('e8', 'window', FIRST_CANDLE_START_LABEL, '2026-12-08T22:27:00.000Z', 'time'),
  item('e9', 'window', FIRST_CANDLE_GAP_LABEL, '1 min', 'text'),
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

const plainOf = (evidence: Evidence[]) => (text: string) =>
  toPlainText(text, evidenceById(evidence));

describe('a note of a pool younger than its window', () => {
  it('gives the change since the pool opened, from the candle that holds the creation, and states the creation once', async () => {
    const model: NoteModel = {
      draft: vi.fn().mockResolvedValue(draftOf('The price rose {e2}.', ['e2'])),
    };
    const draft = await writeDraft(move, computed, model);
    const plain = plainOf(computed);
    expect(plain(draft?.headline ?? '')).toBe(
      'AU79: +186.25% since its pool opened at 8 Dec 2026, 22:26 UTC',
    );
    expect(plain(draft?.sentences[0]?.text ?? '')).toBe(
      'The top pool opened at 8 Dec 2026, 22:26 UTC, less than 1 hour before the data was read. The price went from the open of its first candle, $0.0002911, to $0.0008330 (+186.25%) over 8 Dec 2026, 22:27 to 22:57 UTC.',
    );
    expect(draft?.sentences[0]?.evidence).toEqual(expect.arrayContaining(['e5', 'e6']));
    expect(model.draft).toHaveBeenCalledTimes(1);
  });

  it('names the start of the first candle when the pool had no trade in the minute of its creation', async () => {
    const model: NoteModel = {
      draft: async () => draftOf('The price rose {e2}.', ['e2']),
    };
    const draft = await writeDraft(move, late, model);
    const plain = plainOf(late);
    expect(plain(draft?.headline ?? '')).toBe(
      'AU79: +186.25% since 8 Dec 2026, 22:27 UTC, 1 min after its pool opened',
    );
    expect(plain(draft?.sentences[0]?.text ?? '')).toContain(
      'The pool had no trade in the minute of its creation, so its first candle starts at 8 Dec 2026, 22:27 UTC. The price went from the open of that candle, $0.0002911,',
    );
  });

  it('rejects a draft that states the creation, the open or the lowest price that is the open again', async () => {
    const withLow = [...computed, item('e8', 'ohlcv', LOW_LABEL, 0.0002911, 'usd')];
    const again = draftOf(
      'The pool was created at {e4}, and its price went from {e5} to {e6}; the lowest price was {e8}.',
      ['e4', 'e5', 'e6', 'e8'],
    );
    const right = draftOf('The price rose {e2}.', ['e2']);
    const model: NoteModel = {
      draft: vi.fn().mockResolvedValueOnce(again).mockResolvedValue(right),
    };
    await writeDraft(move, withLow, model);
    const problems = vi
      .mocked(model.draft)
      .mock.calls[1]?.[2]?.issues.map((issue) => issue.problem)
      .join('\n');
    expect(problems).toMatch(/creation time of the pool \(\{e4\}\) again/);
    expect(problems).toMatch(/open price of the pool \(\{e5\}\) again/);
    expect(problems).toMatch(/latest close \(\{e6\}\) again/);
    expect(problems).toMatch(/lowest price, which is the open price \(\{e8\}\) again/);
  });

  it('leaves out a sentence that only repeats the creation, and keeps the rest of the draft', async () => {
    const draft = {
      headline: 'AU79 rose',
      sentences: [
        { text: 'The price rose {e2}.', evidence: ['e2'] },
        { text: 'The pool was created at {e4}.', evidence: ['e4'] },
      ],
    };
    const model: NoteModel = { draft: vi.fn().mockResolvedValue(draft) };
    const written = await writeDraft(move, computed, model);
    expect(model.draft).toHaveBeenCalledTimes(1);
    const texts = written?.sentences.map((sentence) => sentence.text) ?? [];
    expect(texts).toContain('The price rose {e2}.');
    expect(texts).not.toContain('The pool was created at {e4}.');
  });

  it("never calls CoinGecko's figure for the window a change since the pool opened", async () => {
    const model: NoteModel = {
      draft: async () => draftOf('The price rose {e2}.', ['e2']),
    };
    const draft = await writeDraft(move, reported, model);
    const plain = plainOf(reported);
    expect(plain(draft?.headline ?? '')).toBe(
      "AU79: +11,765.87% by CoinGecko's figure for a pool created at 8 Dec 2026, 22:26 UTC",
    );
    expect(plain(draft?.sentences[0]?.text ?? '')).toMatch(
      /covers less than the window\. No candle after its creation is stored/,
    );
  });

  it('rejects a draft that gives the change over the last window, and accepts the fix', async () => {
    const wrong = draftOf('The price rose {e2} over the last {e3}.', ['e2', 'e3']);
    const right = draftOf('The price rose {e2}.', ['e2']);
    const model: NoteModel = {
      draft: vi.fn().mockResolvedValueOnce(wrong).mockResolvedValue(right),
    };
    const draft = await writeDraft(move, computed, model);
    expect(model.draft).toHaveBeenCalledTimes(2);
    expect(vi.mocked(model.draft).mock.calls[1]?.[2]?.issues[0]?.problem).toMatch(
      /pool is younger than the window/,
    );
    expect(draft?.sentences).toHaveLength(2);
  });

  it('keeps the usual headline and window for a pool as old as the window', async () => {
    const old = reported.filter((entry) => entry.id !== 'e4');
    const model: NoteModel = {
      draft: async () => draftOf('The price rose {e2} over the last {e3}.', ['e2', 'e3']),
    };
    const draft = await writeDraft(move, old, model);
    expect(plainOf(old)(draft?.headline ?? '')).toBe('AU79: +11,765.87% over the last 1 hour');
    expect(draft?.sentences).toHaveLength(1);
  });
});
