import { describe, expect, it } from 'vitest';
import { loadConfig } from '../../config/config.ts';
import type { Evidence, NoteDraft } from '../../data-model.ts';
import {
  POOL_CHOICE_LABEL,
  PRICE_CHANGE_LABEL,
  PRICE_WINDOW_LABEL,
} from '../../evidence/items/pool-items.ts';
import {
  BUY_TRADES_LABEL,
  SELL_TRADES_LABEL,
  TRADES_COUNT_LABEL,
  TRADES_RANGE_LABEL,
} from '../../evidence/items/trade-items.ts';
import { llmFixturesDir, loadNoteFixtures } from '../fixtures.ts';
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
  item('e10', 'volume', 'Trading volume over the last day', 187_500, 'usd'),
  item('e11', 'ohlcv', 'Lowest price over the window', 0.0001468, 'usd'),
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
      name: 'a change that falls',
      note: draft(GOOD_HEADLINE, ['The price change fell {e1} over the last {e2}.', ['e1', 'e2']]),
      problem: 'the change does not rise or fall, the token or its price does',
    },
    {
      name: 'a price change of the top pool that rises',
      note: draft(GOOD_HEADLINE, [
        'The price change of the top pool in {e3} fell {e1} over the last {e2}.',
        ['e1', 'e2', 'e3'],
      ]),
      problem: 'the change does not rise or fall, the token or its price does',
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
      problem: 'gives trade counts without the time range the trades cover',
    },
    {
      name: 'a direction word next to a change that rounds to zero',
      note: draft(GOOD_HEADLINE, ['The price rose {e9} over the last {e2}.', ['e9', 'e2']]),
      evidence: [...evidence, item('e9', 'price_change', PRICE_CHANGE_LABEL, 0.001, 'pct')],
      problem: 'the change it shows rounds to zero',
    },
    {
      name: 'a from-to pair of prices that the percent does not connect',
      note: draft(GOOD_HEADLINE, [
        'The price fell {e1} over the last {e2}, from {e4} to {e3}.',
        ['e1', 'e2', 'e3', 'e4'],
      ]),
      problem: 'writes a "from X to Y" pair of prices',
    },
    {
      name: 'a count of zero written as a figure',
      note: draft(
        GOOD_HEADLINE,
        ['The price fell {e1} over the last {e2}.', ['e1', 'e2']],
        ['Over {e8}, buys were {e5} and sells were {e6}.', ['e5', 'e6', 'e8']],
      ),
      evidence: evidence.map((entry) => (entry.id === 'e6' ? { ...entry, value: 0 } : entry)),
      problem: 'whose value is zero',
    },
  ])('rejects $name', ({ note, problem, ...rest }) => {
    const issues = checkConsistency(note, 'evidence' in rest ? rest.evidence : evidence);
    expect(issues.map((issue) => issue.problem).join('\n')).toContain(problem);
  });

  it.each([
    {
      name: 'a direction word of another clause, away from the change',
      note: draft(GOOD_HEADLINE, [
        'Despite higher volume {e10}, the pool changed {e1} over the last {e2}.',
        ['e10', 'e1', 'e2'],
      ]),
    },
    {
      name: 'a change that is stated, with a direction verb for the token',
      note: draft(GOOD_HEADLINE, [
        'The change shows the token fell {e1} over the last {e2}.',
        ['e1', 'e2'],
      ]),
    },
    {
      name: 'a negated direction word',
      note: draft(GOOD_HEADLINE, ['The price did not fall {e9} over the last {e2}.', ['e9', 'e2']]),
      evidence: [...evidence, item('e9', 'price_change', PRICE_CHANGE_LABEL, 42.48, 'pct')],
    },
    {
      name: 'the low and the high of the window as a pair',
      note: draft(GOOD_HEADLINE, [
        'The price fell {e1} over the last {e2}, from a high of {e4} to a low of {e11}.',
        ['e1', 'e2', 'e4', 'e11'],
      ]),
    },
    {
      name: 'flow words in the sentence that gives the range',
      note: draft(
        GOOD_HEADLINE,
        ['The price fell {e1} over the last {e2}.', ['e1', 'e2']],
        ['Over {e8}, buying pressure was low and buys led.', ['e8']],
      ),
    },
  ])('accepts $name', ({ note, ...rest }) => {
    expect(checkConsistency(note, 'evidence' in rest ? rest.evidence : evidence)).toEqual([]);
  });

  it('rejects a headline direction word against the change the note cites, with no figure in the headline', () => {
    const note = draft('It rose over the last {e2}', [
      'The price fell {e1} over the last {e2}.',
      ['e1', 'e2'],
    ]);
    expect(checkConsistency(note, evidence).map((issue) => issue.problem)).toEqual([
      expect.stringContaining('says the price went up, but the change it shows is negative'),
    ]);
  });

  it('rejects flow words in a sentence with no range', () => {
    const note = draft(
      GOOD_HEADLINE,
      ['The price fell {e1} over the last {e2}.', ['e1', 'e2']],
      ['Buying pressure was heavy.', ['e10']],
    );
    expect(checkConsistency(note, evidence).map((issue) => issue.problem)).toEqual([
      expect.stringContaining('speaks of the flow without the time range'),
    ]);
  });

  it('asks for the pool the change is from when the evidence names it', () => {
    const named = [
      ...evidence,
      item('e12', 'pool', POOL_CHOICE_LABEL, 'ABC / SOL, the most liquid pool that traded', 'text'),
    ];
    const without = draft(
      GOOD_HEADLINE,
      ['The price fell {e1} over the last {e2}.', ['e1', 'e2']],
      GOOD_TRADES,
    );
    const within = draft(
      GOOD_HEADLINE,
      ['The price fell {e1} over the last {e2} in {e12}.', ['e1', 'e2', 'e12']],
      GOOD_TRADES,
    );
    expect(checkConsistency(without, named).map((issue) => issue.problem)).toEqual([
      expect.stringContaining('which pool the change is from'),
    ]);
    expect(checkConsistency(within, named)).toEqual([]);
  });

  it('leaves a note alone when the evidence has no window to name', () => {
    const bare = evidence.filter((entry) => entry.kind !== 'window' && entry.kind !== 'trades');
    const note = draft('It fell', ['The price fell {e1}.', ['e1']]);
    expect(checkConsistency(note, bare)).toEqual([]);
  });
});

describe('the recorded drafts', () => {
  it('pass the check on the evidence they were written from', async () => {
    const fixtures = await loadNoteFixtures(llmFixturesDir(loadConfig({})));
    expect(fixtures.length).toBeGreaterThan(0);
    for (const { draft: recorded, evidence: items } of fixtures) {
      expect(checkConsistency(recorded, items)).toEqual([]);
    }
  });
});
