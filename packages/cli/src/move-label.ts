import type { Move } from '@angler-movers/core';

/** `BONK +12.5% 24h`: the token, the signed change and its window. */
export function moveLabel({ token, changePct, window }: Move): string {
  return `${token.symbol} ${changePct > 0 ? '+' : ''}${changePct}% ${window}`;
}
