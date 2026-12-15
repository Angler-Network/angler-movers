import { describe, expect, it } from 'vitest';
import type { Evidence } from '../../data-model.ts';
import { CANDLES_RANGE_LABEL } from '../../evidence/items/candle-items.ts';
import { PRICE_CHANGE_LABEL, PRICE_WINDOW_LABEL } from '../../evidence/items/pool-items.ts';
import { candleCoverageSentence } from './candle-coverage.ts';

const SOURCE = {
  provider: 'coingecko',
  url: 'https://www.coingecko.com/en/coins/example',
  endpoint: '/onchain/pools',
  fetchedAt: '2026-12-09T03:01:00.000Z',
} as const;

const evidenceOf = (change: number, range: string): Evidence[] => [
  {
    id: 'e1',
    kind: 'price_change',
    label: PRICE_CHANGE_LABEL,
    value: change,
    unit: 'pct',
    source: SOURCE,
  },
  {
    id: 'e2',
    kind: 'window',
    label: PRICE_WINDOW_LABEL,
    value: '1 hour',
    unit: 'text',
    source: SOURCE,
  },
  {
    id: 'e3',
    kind: 'window',
    label: CANDLES_RANGE_LABEL,
    value: range,
    unit: 'period',
    source: SOURCE,
  },
];

const ONE_CANDLE = '2026-12-09T02:40:00.000Z to 2026-12-09T02:45:00.000Z';
const WHOLE_HOUR = '2026-12-09T02:00:00.000Z to 2026-12-09T03:00:00.000Z';

describe('the sentence that says a flat change rests on part of the window', () => {
  it('cites the candle range and the window for a flat change over one candle of the hour', () => {
    expect(candleCoverageSentence(evidenceOf(0.001, ONE_CANDLE))?.evidence).toEqual(['e3', 'e2']);
  });

  it.each([
    ['a change that moved', evidenceOf(1.5, ONE_CANDLE)],
    ['candles that cover the window', evidenceOf(0.001, WHOLE_HOUR)],
  ])('is not written for %s', (_name, evidence) => {
    expect(candleCoverageSentence(evidence)).toBeUndefined();
  });
});
