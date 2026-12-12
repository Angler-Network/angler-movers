import { formatValue, type Move, moveSpan } from '@angler-movers/core';

/**
 * `ABC +12.5% 24h`: the token, the change as a note writes it and the span it covers. A pool younger
 * than the window has no such change, only one since its first candle, which a reader would take for
 * a move of millions of percent: it is named a new pool and its figure is left to the note.
 */
export function moveLabel(move: Move): string {
  const { token, changePct } = move;
  if (move.sinceOpen) return `${token.symbol} new pool, change since its first candle`;
  return `${token.symbol} ${formatValue({ kind: 'price_change', value: changePct, unit: 'pct' })} ${moveSpan(move)}`;
}
