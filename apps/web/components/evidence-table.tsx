import type { Evidence } from '@angler-movers/core';
import { formatValue, PROVIDER_NAMES } from '@/src/core';

/** Every stored fact behind the note, each linked to the page it came from. */
export function EvidenceTable({ evidence }: { evidence: readonly Evidence[] }) {
  return (
    <ul className="divide-y divide-app-hairline text-[13px]">
      {evidence.map((item) => (
        <li key={item.id} className="flex items-baseline gap-3 py-2">
          <span className="w-8 shrink-0 text-[11px] uppercase text-app-faint">{item.id}</span>
          <span title={item.label} className="min-w-0 flex-1 truncate text-app-muted">
            {item.label}
          </span>
          <a
            href={item.source.url}
            target="_blank"
            rel="noopener noreferrer"
            className="shrink-0 font-semibold tabular-nums hover:underline"
          >
            {formatValue(item)}
          </a>
          <span className="w-20 shrink-0 text-right text-[11px] text-app-faint">
            {PROVIDER_NAMES[item.source.provider]}
          </span>
        </li>
      ))}
    </ul>
  );
}
