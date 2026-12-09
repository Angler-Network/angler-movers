import { formatValue, type Move, moveSpan } from '@angler-movers/core';

/** `ABC +12.5% 24h`: the token, the change as a note writes it and the span it covers. */
export function moveLabel(move: Move): string {
  const { token, changePct } = move;
  return `${token.symbol} ${formatValue({ kind: 'price_change', value: changePct, unit: 'pct' })} ${moveSpan(move)}`;
}
