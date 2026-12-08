import type { Move } from '@angler-movers/core';
import { TrendingDown, TrendingUp } from 'lucide-react';
import { formatValue } from '@/src/core';

export function ChangeBadge({ move }: { move: Pick<Move, 'changePct' | 'window'> }) {
  const up = move.changePct >= 0;
  const Icon = up ? TrendingUp : TrendingDown;
  return (
    <span
      className={`inline-flex items-center gap-1 text-[13px] font-semibold tabular-nums ${up ? 'text-app-up' : 'text-app-down'}`}
    >
      <Icon className="size-3.5" aria-hidden />
      {formatValue({ kind: 'price_change', value: move.changePct, unit: 'pct' })}
      <span className="font-normal text-app-faint">{move.window}</span>
    </span>
  );
}
