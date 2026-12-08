import type { Evidence } from '../model.ts';

const LOCALE = 'en-US';
const COMPACT_FROM = 1000;
const SMALL_PRICE_DIGITS = 4;

const compact = new Intl.NumberFormat(LOCALE, { notation: 'compact', maximumFractionDigits: 2 });
const plain = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const change = new Intl.NumberFormat(LOCALE, {
  maximumFractionDigits: 2,
  signDisplay: 'exceptZero',
});
/** A share of supply has no direction, so it carries no sign. */
const share = new Intl.NumberFormat(LOCALE, { maximumFractionDigits: 2 });
const usdLarge = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  notation: 'compact',
  maximumFractionDigits: 2,
});
const usdNormal = new Intl.NumberFormat(LOCALE, { style: 'currency', currency: 'USD' });
const usdSmall = new Intl.NumberFormat(LOCALE, {
  style: 'currency',
  currency: 'USD',
  maximumSignificantDigits: SMALL_PRICE_DIGITS,
});

function formatUsd(value: number): string {
  const size = Math.abs(value);
  if (size >= COMPACT_FROM) return usdLarge.format(value);
  if (size >= 1 || size === 0) return usdNormal.format(value);
  return usdSmall.format(value);
}

/** Display text of an evidence value. A string value is shown as stored. */
export function formatValue(evidence: Pick<Evidence, 'kind' | 'value' | 'unit'>): string {
  const { kind, value, unit } = evidence;
  if (typeof value === 'string') return value;
  switch (unit) {
    case 'usd':
      return formatUsd(value);
    case 'pct':
      return `${(kind === 'price_change' ? change : share).format(value)}%`;
    case 'count':
    case 'tokens':
      return Math.abs(value) >= COMPACT_FROM ? compact.format(value) : plain.format(value);
    case 'text':
      return String(value);
  }
}
