import type { Move } from '@angler-movers/core';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { formatValue, isFlatChange, moveSpan } from '@/src/core';

export function ChangeBadge({
  move,
  withWindow = true,
}: {
  move: Pick<Move, 'changePct' | 'window' | 'sinceOpen'>;
  withWindow?: boolean;
}) {
  const flat = isFlatChange(move.changePct);
  const up = move.changePct >= 0;
  const Icon = flat ? Minus : up ? TrendingUp : TrendingDown;
  const tone = flat ? 'text-app-muted' : up ? 'text-app-up' : 'text-app-down';
  return (
    <span
      className={`inline-flex items-center gap-1 text-small font-semibold tabular-nums ${tone}`}
    >
      <Icon className="size-3.5" aria-hidden />
      {formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' })}
      {withWindow && <span className="font-normal text-app-faint">{moveSpan(move)}</span>}
    </span>
  );
}
