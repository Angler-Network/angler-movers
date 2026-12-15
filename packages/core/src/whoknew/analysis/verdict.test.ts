import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { toPlainText } from '../../note/index.ts';
import type { PoolSummary } from '../note-schema.ts';
import { type VerdictRules, verdictOf } from './verdict.ts';

const RULES: VerdictRules = { ratio: 3, minUsd: 1_000 };
const WINDOW = '2026-12-11T12:55:00.000Z to 2026-12-11T13:10:00.000Z';
const BASELINE = '2026-12-11T12:40:00.000Z to 2026-12-11T12:55:00.000Z';
const HORIZON = '2026-12-11T13:10:00.000Z to 2026-12-11T14:10:00.000Z';

const item = (id: string, value: string | number, unit: Evidence['unit']) =>
  ({ id, kind: 'trades', label: id, value, unit, source: {} }) as Evidence;

interface Flow {
  buy: number;
  sell: number;
  baseBuy?: number;
  baseSell?: number;
  whole?: boolean;
  /** The part of the window a cut read holds. */
  covers?: string;
  after?: { change: number; complete: boolean };
}

/** One pool with the figures of `flow`, as the note stores them: ids that point to evidence. */
function note({ buy, sell, baseBuy, baseSell, whole = true, covers, after }: Flow) {
  const evidence = [
    item('e1', buy, 'usd'),
    item('e2', sell, 'usd'),
    item('e3', 23, 'count'),
    item('e4', WINDOW, 'period'),
    item('e5', whole ? 'yes' : 'no', 'text'),
    item('e6', BASELINE, 'period'),
    item('e7', baseBuy === undefined ? 'no' : 'yes', 'text'),
    item('e8', baseBuy ?? 0, 'usd'),
    item('e9', baseSell ?? 0, 'usd'),
    item('e10', after?.change ?? 0, 'pct'),
    item('e11', HORIZON, 'period'),
    item('e12', after?.complete ? 'yes' : 'no', 'text'),
    ...(covers ? [item('e14', covers, 'period')] : []),
  ];
  const pool = {
    pool: 'e13',
    series: 'all',
    empty: false,
    window: 'e4',
    covered: 'e5',
    ...(covers && { covers: 'e14' }),
    buyUsd: 'e1',
    sellUsd: 'e2',
    wallets: 'e3',
    baseline: { range: 'e6', covered: 'e7', buyUsd: 'e8', sellUsd: 'e9' },
    buyers: [],
    ...(after && {
      after: { change: 'e10', horizon: 'e11', complete: 'e12' },
    }),
  } as unknown as PoolSummary;
  return { summary: [pool], evidence, token: { symbol: 'JUP', mint: 'm' } };
}

describe('the verdict of a Who knew note', () => {
  it.each([
    [
      'buys far above sells and above the period before',
      { buy: 8_850, sell: 684, baseBuy: 3_840, baseSell: 5_080 },
      'unusual-buying',
    ],
    [
      'sells far above buys and above the period before',
      { buy: 700, sell: 9_000, baseBuy: 800, baseSell: 2_000 },
      'unusual-selling',
    ],
    [
      'buys above sells but below the period before',
      { buy: 2_000, sell: 100, baseBuy: 6_000, baseSell: 100 },
      'nothing-unusual',
    ],
    [
      'a one-sided flow under the minimum',
      { buy: 500, sell: 10, baseBuy: 5, baseSell: 5 },
      'nothing-unusual',
    ],
    [
      'balanced flow',
      { buy: 5_000, sell: 4_000, baseBuy: 1_000, baseSell: 1_000 },
      'nothing-unusual',
    ],
    ['no baseline to compare with', { buy: 8_850, sell: 684 }, 'not-enough-data'],
    [
      'data that does not hold the whole window',
      { buy: 8_850, sell: 684, baseBuy: 1, baseSell: 1, whole: false },
      'not-enough-data',
    ],
  ] as const)('labels %s', (_, flow, label) => {
    expect(verdictOf(note(flow), RULES)?.label).toBe(label);
  });

  it('states the finding in everyday time phrases, and every figure is a stored item', () => {
    const input = note({
      buy: 8_850,
      sell: 684,
      baseBuy: 3_840,
      baseSell: 5_080,
      after: { change: -0.96, complete: true },
    });
    const verdict = verdictOf(input, RULES);
    const byId = new Map(input.evidence.map((e) => [e.id, e]));
    expect(verdict && toPlainText(verdict.text, byId)).toBe(
      'In the 15 minutes before the article, 23 wallets traded JUP: buys were $8.85K and sells $684.00. In the 15 minutes before that, buys were $3.84K and sells $5.08K. In the hour after, the pool price changed \u22120.96%.',
    );
    const placeholders = [...(verdict?.text.matchAll(/\{(e\d+)\}/g) ?? [])].map((m) => m[1]);
    expect(placeholders.every((id) => id && verdict?.evidence.includes(id))).toBe(true);
    const digitsOutside = (verdict?.text.replace(/\{e\d+\}/g, '') ?? '').match(/\d+/g);
    expect(digitsOutside).toEqual(['15', '15']);
  });

  it('says "no sells" and "1 wallet", never a zero or a wrong plural', () => {
    const input = note({ buy: 625.93, sell: 0, baseBuy: 10, baseSell: 0 });
    input.evidence[2] = item('e3', 1, 'count');
    const byId = new Map(input.evidence.map((e) => [e.id, e]));
    const verdict = verdictOf(input, RULES);
    expect(verdict && toPlainText(verdict.text, byId)).toBe(
      'In the 15 minutes before the article, 1 wallet traded JUP: buys were $625.93 and there were no sells. In the 15 minutes before that, buys were $10.00 and there were no sells.',
    );
    expect(verdict && toPlainText(verdict.short, byId)).toBe(
      'Bought $625.93, sold nothing in the 15 minutes before the article',
    );
  });

  it('marks a side with nothing as none, in the tiles as in the text', () => {
    const verdict = verdictOf(note({ buy: 625.93, sell: 0, baseBuy: 0, baseSell: 0 }), RULES);
    const none = Object.fromEntries(verdict?.tiles.map((tile) => [tile.label, tile.none]) ?? []);
    expect(none).toMatchObject({ Bought: false, Sold: true, 'Bought before that': true });
  });

  it('says the price covers only part of the hour while it has not passed', () => {
    const input = note({ buy: 1, sell: 1, after: { change: 1.5, complete: false } });
    expect(verdictOf(input, RULES)?.text).toContain(
      'So far, in the part of the hour after that has passed',
    );
  });

  it('says the data covers only part of the period, and names no period it cannot compare', () => {
    const verdict = verdictOf(note({ buy: 8_850, sell: 684, whole: false }), RULES);
    expect(
      verdict?.text.startsWith(
        'The trade data covers only part of the 15 minutes before the article.',
      ),
    ).toBe(true);
    expect(verdict?.text).not.toContain('before that');
  });

  // A SOL note of 4 Dec 2026 read "Not enough data" under "Trade data covers the whole window", with no reason.
  it('says why a whole window is not rated: the period before it is not whole', () => {
    const input = note({ buy: 860_124.02, sell: 892_206.68 });
    const verdict = verdictOf(input, RULES);
    const byId = new Map(input.evidence.map((e) => [e.id, e]));
    expect(verdict?.label).toBe('not-enough-data');
    expect(verdict && toPlainText(verdict.text, byId)).toBe(
      'In the 15 minutes before the article, 23 wallets traded JUP: buys were $860.12K and sells $892.21K. The trade data does not cover the whole 15 minutes before that, so the flow is not compared with it.',
    );
    expect(verdict?.evidence).toEqual(expect.arrayContaining(['e6', 'e7']));
  });

  it('names the part of the window a cut read holds, with its source', () => {
    const covers = '2026-12-11T13:04:00.000Z to 2026-12-11T13:10:00.000Z';
    const verdict = verdictOf(note({ buy: 8_850, sell: 684, whole: false, covers }), RULES);
    expect(verdict?.text).toMatch(
      /^The trade data covers only part of the 15 minutes before the article \({e14}\)\. In it,/,
    );
    expect(verdict?.evidence).toContain('e14');
  });

  it.each([
    [
      'a note stored before the summary',
      { summary: undefined, evidence: [], token: { symbol: 'X', mint: 'm' } },
    ],
    [
      'no pool holds a trade',
      {
        ...note({ buy: 1, sell: 1 }),
        summary: [{ ...note({ buy: 1, sell: 1 }).summary[0], empty: true } as PoolSummary],
      },
    ],
  ])('has no verdict for %s', (_, input) => {
    expect(verdictOf(input, RULES)).toBeUndefined();
  });
});
