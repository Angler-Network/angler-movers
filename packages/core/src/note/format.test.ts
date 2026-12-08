import { describe, expect, it } from 'vitest';
import { formatValue, plural } from './format.ts';

describe('formatValue', () => {
  it.each([
    ['signs a price change up', 'price_change', 12.5, '+12.5%'],
    ['signs a price change down', 'price_change', -6.7, '-6.7%'],
    ['does not sign a share of supply', 'holders', 64.69, '64.69%'],
  ] as const)('%s', (_name, kind, value, shown) => {
    expect(formatValue({ kind, value, unit: 'pct' })).toBe(shown);
  });

  it('shortens an address to its edges and leaves a short one whole', () => {
    const long = 'HTUGbZKTFGvtroyq1p74fAmPsYo57MB5qTDHyho86ut3';
    expect(formatValue({ kind: 'trades', value: long, unit: 'address' })).toBe('HTUG…6ut3');
    expect(formatValue({ kind: 'trades', value: 'Short1', unit: 'address' })).toBe('Short1');
  });

  it.each([
    ['time', '2026-12-08T11:29:31.000Z', '11:29 UTC, 8 Dec 2026'],
    [
      'period',
      '2026-12-08T11:14:31.000Z to 2026-12-08T11:29:31.000Z',
      '11:14 to 11:29 UTC, 8 Dec 2026',
    ],
    [
      'period',
      '2026-12-07T23:50:00.000Z to 2026-12-08T00:05:00.000Z',
      '23:50 UTC, 7 Dec 2026 to 00:05 UTC, 8 Dec 2026',
    ],
    ['period', 'not a period', 'not a period'],
  ] as const)('shows a %s in UTC without seconds or milliseconds: %s', (unit, value, shown) => {
    expect(formatValue({ kind: 'trades', value, unit })).toBe(shown);
  });
});

describe('plural', () => {
  it.each([
    [1, 'trade', undefined, 'trade'],
    [0, 'trade', undefined, 'trades'],
    [2, 'trade', undefined, 'trades'],
    [1, 'token is', 'tokens are', 'token is'],
    [3, 'token is', 'tokens are', 'tokens are'],
  ] as const)('a count of %i of "%s" is "%s"', (count, singular, pluralForm, shown) => {
    expect(plural(count, singular, pluralForm)).toBe(shown);
  });
});
