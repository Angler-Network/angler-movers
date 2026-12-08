import { describe, expect, it } from 'vitest';
import { formatValue } from './format.ts';

describe('formatValue', () => {
  it.each([
    ['signs a price change up', 'price_change', 12.5, '+12.5%'],
    ['signs a price change down', 'price_change', -6.7, '-6.7%'],
    ['does not sign a share of supply', 'holders', 64.69, '64.69%'],
  ] as const)('%s', (_name, kind, value, shown) => {
    expect(formatValue({ kind, value, unit: 'pct' })).toBe(shown);
  });
});
