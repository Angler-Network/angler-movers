import { describe, expect, it } from 'vitest';
import {
  CANDLES_RANGE_LABEL,
  HIGH_LABEL,
  LOW_LABEL,
  POOL_CREATED_LABEL,
  PRICE_CHANGE_LABEL,
} from '../evidence/coingecko-items.ts';
import type { Evidence } from '../model.ts';
import { rangeIssues } from './range-check.ts';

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

/** The ETCHY pool of issue 153: a fall of 23.13% over 1 hour, the range of the current clock hour only. */
const etchy = (low: number, high: number): Evidence[] => [
  item('e1', 'price_change', PRICE_CHANGE_LABEL, -23.13, 'pct'),
  item('e2', 'ohlcv', HIGH_LABEL, high, 'usd'),
  item('e3', 'ohlcv', LOW_LABEL, low, 'usd'),
  item(
    'e4',
    'window',
    CANDLES_RANGE_LABEL,
    '2026-12-08T18:05:00.000Z to 2026-12-08T19:10:00.000Z',
    'period',
  ),
];

const texts = (...sentences: string[]) =>
  sentences.map((text, index) => ({ where: `sentence ${index + 1}` as const, text }));

describe('rangeIssues', () => {
  const cases = [
    {
      name: 'a fall of 23% beside a range 12% wide is rejected',
      evidence: etchy(0.003237, 0.003638),
      text: texts('ETCHY fell {e1}.', 'Over {e4}, the low was {e3} and the high was {e2}.'),
      problems: [/only 12\.4% apart/],
    },
    {
      name: 'the same fall beside the range of the whole hour is accepted',
      evidence: etchy(0.0030836, 0.0048108),
      text: texts('ETCHY fell {e1}.', 'Over {e4}, the low was {e3} and the high was {e2}.'),
      problems: [],
    },
    {
      name: 'a narrow range alone, without the change, is accepted',
      evidence: etchy(0.003237, 0.003638),
      text: texts('Over {e4}, the low was {e3} and the high was {e2}.'),
      problems: [],
    },
    {
      name: 'a rise that exceeds the range by rounding only is accepted',
      evidence: [
        item('e1', 'price_change', PRICE_CHANGE_LABEL, 20.4, 'pct'),
        ...etchy(1, 1.2).slice(1),
      ],
      text: texts('ETCHY rose {e1}.', 'Over {e4}, the low was {e3} and the high was {e2}.'),
      problems: [],
    },
    {
      name: 'a low or high without the time range of its candles is rejected',
      evidence: etchy(0.0030836, 0.0048108),
      text: texts('ETCHY fell {e1}.', 'The high was {e2}.'),
      problems: [/without the time range of its candles/],
    },
    {
      name: 'a range of a pool younger than the window without its creation time is rejected',
      evidence: [
        ...etchy(0.0030836, 0.0048108),
        item('e5', 'pool', POOL_CREATED_LABEL, '2026-12-08T01:08:29Z', 'time'),
      ],
      text: texts('ETCHY fell {e1}.', 'Over {e4}, the low was {e3} and the high was {e2}.'),
      problems: [/without saying when the pool was created/],
    },
    {
      name: 'the same range with the creation time is accepted',
      evidence: [
        ...etchy(0.0030836, 0.0048108),
        item('e5', 'pool', POOL_CREATED_LABEL, '2026-12-08T01:08:29Z', 'time'),
      ],
      text: texts(
        'ETCHY fell {e1}.',
        'The pool was created at {e5}; over {e4} after that, the low was {e3} and the high was {e2}.',
      ),
      problems: [],
    },
  ];

  it.each(cases)('$name', ({ evidence, text, problems }) => {
    const found = rangeIssues(text, evidence).map(({ problem }) => problem);
    expect(found).toHaveLength(problems.length);
    problems.forEach((pattern, index) => {
      expect(found[index]).toMatch(pattern);
    });
  });

  it('has nothing to say when the evidence has no range', () => {
    expect(rangeIssues(texts('ETCHY fell {e1}.'), etchy(1, 2).slice(0, 1))).toEqual([]);
  });
});
