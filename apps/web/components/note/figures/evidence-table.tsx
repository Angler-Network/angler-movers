import type { Evidence } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { formatValue, PROVIDER_NAMES } from '@/src/core.ts';
import { withoutSeries } from '@/src/lib/format/format.ts';

/** Every stored fact behind the note, each linked to the page it came from. */
export function EvidenceTable({ evidence }: { evidence: readonly Evidence[] }) {
  return (
    <ul className="divide-y divide-app-hairline text-body">
      {evidence.map((item) => (
        <li key={item.id} className="flex items-baseline gap-3 py-2">
          <span className="w-8 shrink-0 font-mono text-label text-app-faint">{item.id}</span>
          <div className="min-w-0 flex-1 sm:flex sm:items-baseline sm:gap-3">
            <span
              title={item.label}
              className="block text-app-muted [overflow-wrap:anywhere] sm:min-w-0 sm:flex-1"
            >
              {withoutSeries(item.label)}
            </span>
            <div className="mt-0.5 flex items-baseline justify-between gap-3 sm:mt-0 sm:contents">
              <ExternalAnchor
                href={item.source.url}
                title={String(item.value)}
                className="min-w-0 font-semibold tabular-nums [overflow-wrap:anywhere] hover:underline sm:max-w-[55%] sm:text-right"
              >
                {formatValue(item)}
              </ExternalAnchor>
              <span className="shrink-0 text-right text-label text-app-faint sm:w-20">
                {PROVIDER_NAMES[item.source.provider]}
              </span>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}
