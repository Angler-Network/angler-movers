import type { WhoKnewNote } from '@angler-movers/core';
import { formatUsd, formatValue } from '@/src/core';
import { netFlow } from '@/src/net-flow';

const MIN_SHARE_PCT = 6;

/**
 * Which side of the flow before the news was larger, as a bar that grows from the left in the colour
 * of that side, and the price after as a coloured figure. The two stored sums are in the title.
 */
export function NetFlowBar({ note }: { note: Pick<WhoKnewNote, 'summary' | 'evidence'> }) {
  const flow = netFlow(note);
  if (!flow) return null;
  const buy = flow.side === 'buy';
  const width = Math.max(MIN_SHARE_PCT, Math.round(flow.share * 100));
  const title = `Bought ${formatUsd(flow.buyUsd)}, sold ${formatUsd(flow.sellUsd)} before publication`;
  return (
    <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-label">
      <span title={title} className="inline-flex items-center gap-2">
        <span aria-hidden className="h-2 w-24 overflow-hidden rounded-full bg-app-chip">
          <span
            className={`block h-full rounded-full ${buy ? 'bg-app-up' : 'bg-app-down'}`}
            style={{ width: `${width}%` }}
          />
        </span>
        <span className={buy ? 'text-app-up' : 'text-app-down'}>
          {buy ? 'More bought than sold' : 'More sold than bought'}
        </span>
      </span>
      {flow.after !== undefined && (
        <span
          className={`font-semibold ${flow.after > 0 ? 'text-app-up' : flow.after < 0 ? 'text-app-down' : 'text-app-muted'}`}
        >
          {formatValue({ kind: 'price_change', value: flow.after, unit: 'pct' })}
          <span className="font-normal text-app-muted"> after</span>
        </span>
      )}
    </div>
  );
}
