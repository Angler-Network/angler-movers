import type { Move } from '@angler-movers/core';
import { Minus, TrendingDown, TrendingUp } from 'lucide-react';
import { changeDirection, formatValue, moveSpan } from '@/src/core.ts';
import { TONE } from '@/src/lib/format/format.ts';

const ICON = { up: TrendingUp, down: TrendingDown, flat: Minus } as const;

export function ChangeBadge({
  move,
  withWindow = true,
}: {
  move: Pick<Move, 'changePct' | 'window' | 'sinceOpen'>;
  withWindow?: boolean;
}) {
  const direction = changeDirection(move.changePct);
  const Icon = ICON[direction];
  return (
    <span
      className={`inline-flex items-center gap-1 text-body font-semibold tabular-nums ${TONE[direction]}`}
    >
      <Icon className="size-3.5" aria-hidden />
      {formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' })}
      {withWindow && <span className="font-normal text-app-faint">{moveSpan(move)}</span>}
    </span>
  );
}
