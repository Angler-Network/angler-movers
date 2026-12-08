import { describe, expect, it } from 'vitest';
import {
  BUY_TRADES_LABEL,
  PRICE_CHANGE_LABEL,
  PRICE_WINDOW_LABEL,
  SELL_TRADES_LABEL,
  TRADES_COUNT_LABEL,
  TRADES_RANGE_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence, NoteDraft } from '../model.ts';
import { checkConsistency } from './consistency.ts';

const SOURCE = {
  provider: 'coingecko',
  url: 'https://www.coingecko.com/en/coins/example',
  endpoint: '/onchain/pools',
  fetchedAt: '2026-12-08T10:00:00.000Z',
} as const;

const item = (
  id: string,
  kind: Evidence['kind'],
  label: string,
  value: number | string,
  unit: Evidence['unit'],
): Evidence => ({ id, kind, label, value, unit, source: SOURCE });

/** A move whose price fell over six hours, with the trades of a short sample. */
const evidence: Evidence[] = [
  item('e1', 'price_change', PRICE_CHANGE_LABEL, -53.37, 'pct'),
  item('e2', 'window', PRICE_WINDOW_LABEL, '6 hours', 'text'),
  item('e3', 'price', 'Price', 0.0002151, 'usd'),
  item('e4', 'ohlcv', 'Highest price over the window', 0.00025, 'usd'),
  item('e5', 'trades', BUY_TRADES_LABEL, 16, 'count'),
  item('e6', 'trades', SELL_TRADES_LABEL, 4, 'count'),
  item('e7', 'trades', TRADES_COUNT_LABEL, 20, 'count'),
  item(
    'e8',
    'window',
    TRADES_RANGE_LABEL,
    '2026-12-08T09:54:00.000Z to 2026-12-08T10:00:00.000Z',
    'period',
  ),
];

const draft = (headline: string, ...sentences: [string, string[]][]): NoteDraft => ({
  headline,
  sentences: sentences.map(([text, cited]) => ({ text, evidence: cited })),
});

const GOOD_HEADLINE = 'It fell over the last {e2}';
const GOOD_TRADES: [string, string[]] = [
  'Over {e8}, buys were {e5} and sells were {e6} among {e7} trades.',
  ['e5', 'e6', 'e7', 'e8'],
];

describe('checkConsistency', () => {
  it('accepts a note that names the window of the change and the range of the trades', () => {
    const good = draft(
      GOOD_HEADLINE,
      ['The price fell {e1} over the last {e2}.', ['e1', 'e2']],
      GOOD_TRADES,
    );
    expect(checkConsistency(good, evidence)).toEqual([]);
  });

  it.each([
    {
      name: 'a rise claimed next to a negative change',
      note: draft(GOOD_HEADLINE, ['The price rose {e1} over the last {e2}.', ['e1', 'e2']]),
      problem: 'says the price went up, but the change it shows is negative',
    },
    {
      name: 'a fall claimed next to a positive change',
      note: draft(GOOD_HEADLINE, ['The price fell {e9} over the last {e2}.', ['e9', 'e2']]),
      evidence: [...evidence, item('e9', 'price_change', PRICE_CHANGE_LABEL, 42.48, 'pct')],
      problem: 'says the price went down, but the change it shows is positive',
    },
    {
      name: 'a headline with no window',
      note: draft('It fell', ['The price fell {e1} over the last {e2}.', ['e1', 'e2']]),
      problem: 'does not name the window of the price change',
    },
    {
      name: 'a text that never names the window',
      note: draft(GOOD_HEADLINE, ['The price fell {e1}.', ['e1']]),
      problem: 'no sentence names the window of the price change',
    },
    {
      name: 'trade counts with no time range',
      note: draft(
        GOOD_HEADLINE,
        ['The price fell {e1} over the last {e2}.', ['e1', 'e2']],
        ['Buys were {e5} and sells were {e6}.', ['e5', 'e6']],
      ),
      problem: 'gives trade counts without the time range they cover',
    },
    {
      name: 'a from-to pair of prices that the percent does not connect',
      note: draft(GOOD_HEADLINE, [
        'The price fell {e1} over the last {e2}, from {e4} to {e3}.',
        ['e1', 'e2', 'e3', 'e4'],
      ]),
      problem: 'writes a "from X to Y" pair of prices',
    },
  ])('rejects $name', ({ note, problem, ...rest }) => {
    const issues = checkConsistency(note, 'evidence' in rest ? rest.evidence : evidence);
    expect(issues.map((issue) => issue.problem).join('\n')).toContain(problem);
  });

  it('leaves a note alone when the evidence has no window to name', () => {
    const bare = evidence.filter((entry) => entry.kind !== 'window' && entry.kind !== 'trades');
    const note = draft('It fell', ['The price fell {e1}.', ['e1']]);
    expect(checkConsistency(note, bare)).toEqual([]);
  });
});
