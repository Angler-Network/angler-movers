import { describe, expect, it } from 'vitest';
import { formatValue } from './format.ts';

describe('formatValue', () => {
  it('signs a price change', () => {
    expect(formatValue({ kind: 'price_change', value: 12.5, unit: 'pct' })).toBe('+12.5%');
    expect(formatValue({ kind: 'price_change', value: -6.7, unit: 'pct' })).toBe('-6.7%');
  });

  it('does not sign a share of supply', () => {
    expect(formatValue({ kind: 'holders', value: 64.69, unit: 'pct' })).toBe('64.69%');
  });
});
