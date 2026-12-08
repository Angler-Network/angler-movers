import type { Evidence } from '@angler-movers/core';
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
    <a
      href={item.source.url}
      target="_blank"
      rel="noopener noreferrer"
      title={item.label}
      className="font-semibold tabular-nums underline decoration-app-hairline-strong decoration-2 underline-offset-2 hover:decoration-app-focus"
    >
      {formatValue(item)}
    </a>
  );
}
