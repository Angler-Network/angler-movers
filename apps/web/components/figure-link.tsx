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
      className="font-semibold tabular-nums underline decoration-app-hairline-strong decoration-2 underline-offset-2 hover:decoration-app-focus"
    >
      {formatValue(item)}
    </ExternalAnchor>
  );
}
