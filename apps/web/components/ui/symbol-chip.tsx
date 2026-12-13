import { ArrowDown, ArrowUp } from 'lucide-react';

/** A token symbol with its direction: the change in percent when known, else an arrow on a tinted square. */
export function SymbolChip({
  symbol,
  up,
  change,
}: {
  symbol: string;
  up: boolean;
  change?: string | undefined;
}) {
  const Arrow = up ? ArrowUp : ArrowDown;
  return (
    <span className="inline-flex items-center gap-1.5 text-[13px] font-semibold text-app-ink">
      {symbol}
      {change ? (
        <span
          className={`text-[11px] font-medium tabular-nums ${up ? 'text-app-up' : 'text-app-down'}`}
        >
          {change}
        </span>
      ) : (
        <span
          className={`inline-flex size-4 items-center justify-center rounded ${up ? 'bg-app-up/15 text-app-up' : 'bg-app-down/15 text-app-down'}`}
        >
          <Arrow className="size-3" strokeWidth={2.5} aria-label={up ? 'Up' : 'Down'} />
        </span>
      )}
    </span>
  );
}
