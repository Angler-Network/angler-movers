import type { Evidence } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/external-link';
import { formatValue, PROVIDER_NAMES } from '@/src/core';
import { withoutSeries } from '@/src/format';

/** Every stored fact behind the note, each linked to the page it came from. */
export function EvidenceTable({ evidence }: { evidence: readonly Evidence[] }) {
  return (
    <ul className="divide-y divide-app-hairline text-small">
      {evidence.map((item) => (
        <li key={item.id} className="flex items-baseline gap-3 py-2">
          <span className="w-8 shrink-0 text-micro uppercase text-app-faint">{item.id}</span>
          <span
            title={item.label}
            className="min-w-0 flex-1 text-app-muted [overflow-wrap:anywhere]"
          >
            {withoutSeries(item.label)}
          </span>
          <ExternalAnchor
            href={item.source.url}
            title={String(item.value)}
            className="min-w-0 max-w-[55%] text-right font-semibold tabular-nums [overflow-wrap:anywhere] hover:underline"
          >
            {formatValue(item)}
          </ExternalAnchor>
          <span className="w-20 shrink-0 text-right text-micro text-app-faint">
            {PROVIDER_NAMES[item.source.provider]}
          </span>
        </li>
      ))}
    </ul>
  );
}
