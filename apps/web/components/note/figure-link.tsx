import type { Evidence } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { formatValue } from '@/src/core.ts';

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

/** A transaction, as a stored figure: mono type, an underline on hover and a small icon that says it opens another site. */
export function TransactionLink({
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
      className="relative inline-flex items-center gap-1 font-mono hover:underline focus-visible:underline after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
    >
      {formatValue(item)}
      <ExternalLink className="size-3 text-app-faint" aria-hidden />
    </ExternalAnchor>
  );
}
