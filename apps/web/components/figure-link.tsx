import type { Evidence } from '@angler-movers/core';
import { ExternalAnchor } from '@/components/external-link';
import { formatValue } from '@/src/core';

/** A figure is bold text. The link around it reaches past the text, so a tap hits it. */
export const FIGURE_CLASS =
  "relative font-semibold hover:underline focus-visible:underline after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']";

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
      data-figure={item.id}
      className={FIGURE_CLASS}
    >
      {formatValue(item)}
    </ExternalAnchor>
  );
}
