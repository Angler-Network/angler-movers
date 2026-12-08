import { formatValue, type Move } from '@angler-movers/core';

/** `ABC +12.5% 24h`: the token, the change as a note writes it and its window. */
export function moveLabel({ token, changePct, window }: Move): string {
  return `${token.symbol} ${formatValue({ kind: 'price_change', value: changePct, unit: 'pct' })} ${window}`;
}
