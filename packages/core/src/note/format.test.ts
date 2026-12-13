import { describe, expect, it } from 'vitest';
import { formatUsd, formatValue, plural, signedPct, signedUsd } from './format.ts';

describe('formatValue', () => {
  it.each([
    ['signs a price change up', 'price_change', 12.5, '+12.5%'],
    ['signs a price change down', 'price_change', -6.7, '−6.7%'],
    ['does not sign a share of supply', 'holders', 64.69, '64.69%'],
  ] as const)('%s', (_name, kind, value, shown) => {
    expect(formatValue({ kind, value, unit: 'pct' })).toBe(shown);
  });

  it.each([
    ['a price before and after a change of -0.24%', 1.193, 1.1901, '$1.193', '$1.190'],
    ['the two ends of a range of a small price', 0.000923, 0.0005632, '$0.0009230', '$0.0005632'],
    ['a price from ten up keeps its cents', 12.3, 11.9, '$12.30', '$11.90'],
    [
      'a price of a thousand or more is not compacted',
      95123.456,
      94001.2,
      '$95,123.46',
      '$94,001.20',
    ],
  ] as const)('shows two prices with the same precision: %s', (_name, first, second, a, b) => {
    expect(formatValue({ kind: 'ohlcv', value: first, unit: 'usd' })).toBe(a);
    expect(formatValue({ kind: 'price', value: second, unit: 'usd' })).toBe(b);
  });

  it('keeps the compact figure for a volume', () => {
    expect(formatValue({ kind: 'volume', value: 818_990, unit: 'usd' })).toBe('$818.99K');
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

describe('a length of time', () => {
  it.each([
    ['a fraction of a minute from the time of the note is rounded', 141.87, '2 hours 22 minutes'],
    ['a minute is singular', 1, '1 minute'],
    ['under an hour is minutes', 45.4, '45 minutes'],
    ['whole hours drop the minutes', 120, '2 hours'],
    ['six hours and over drop the minutes', 6 * 60 + 29, '6 hours'],
    ['a pool aged 1,450 hours is shown in days', 1450 * 60, '60 days'],
    ['a pool of a few days keeps hours', 40 * 60, '40 hours'],
  ] as const)('%s', (_name, minutes, shown) => {
    expect(formatValue({ kind: 'pool', value: minutes, unit: 'minutes' })).toBe(shown);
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

describe('signed figures use the true minus sign (U+2212), never the hyphen', () => {
  it.each([
    [6.574, '+6.57%'],
    [-6.574, '\u22126.57%'],
    [-0.004, '0.00%'],
    [0.004, '0.00%'],
    [-0.005, '\u22120.01%'],
  ])('a change of %d is "%s", rounded before it is signed', (pct, shown) => {
    expect(signedPct(pct)).toBe(shown);
  });

  it.each([
    [1200, '+$1.2K'],
    [-380.4, '\u2212$380.40'],
  ])('an amount of %d USD is "%s"', (usd, shown) => {
    expect(signedUsd(usd)).toBe(shown);
  });

  it('a negative amount or price change never prints a hyphen', () => {
    expect(formatUsd(-1500)).toBe('\u2212$1.5K');
    expect(formatValue({ kind: 'price_change', value: -0.001, unit: 'pct' })).toBe('\u22120.001%');
  });
});
