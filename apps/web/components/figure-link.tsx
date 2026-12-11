import type { Evidence } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/external-link';
import { formatValue } from '@/src/core';

/** One stored figure, as a link to the page it came from. A missing id shows a dash, never a number. */
export function FigureLink({
  id,
  byId,
}: {
  id: string | undefined;
  byId: ReadonlyMap<string, Evidence>;
}) {
  const item = id ? byId.get(id) : undefined;
  if (!item) return <span className="text-app-faint">-</span>;
  return (
    <ExternalAnchor
      href={item.source.url}
      title={item.label}
      className="font-semibold hover:underline focus-visible:underline"
    >
      {formatValue(item)}
    </ExternalAnchor>
  );
}
