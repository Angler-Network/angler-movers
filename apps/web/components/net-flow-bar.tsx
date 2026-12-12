import type { WhoKnewNote } from '@angler-movers/core';
import { netFlow } from '@/src/net-flow';

const MIN_SHARE_PCT = 6;

/**
 * Which side of the flow before the news was larger, as a thin bar the full width of the card that
 * grows from the left in the colour of that side. The line of figures above it says the sums in
 * words, so the bar is a picture of them and a screen reader skips it.
 */
export function NetFlowBar({ note }: { note: Pick<WhoKnewNote, 'summary' | 'evidence'> }) {
  const flow = netFlow(note);
  if (!flow) return null;
  const width = Math.max(MIN_SHARE_PCT, Math.round(flow.share * 100));
  return (
    <div aria-hidden className="mt-1.5 h-1 overflow-hidden rounded-full bg-app-chip">
      <div
        className={`h-full rounded-full ${flow.side === 'buy' ? 'bg-app-up' : 'bg-app-down'}`}
        style={{ width: `${width}%` }}
      />
    </div>
  );
}
