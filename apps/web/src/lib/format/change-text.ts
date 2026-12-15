import { formatValue } from '../../core.ts';

/** A price change in percent, as the notes write it. It reads core, so a server component only. */
export const changeText = (value: number): string =>
  formatValue({ kind: 'price_change', value, unit: 'pct' });
