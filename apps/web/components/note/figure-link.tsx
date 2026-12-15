import type { Evidence } from '@angler-movers/core';
import { ExternalLink } from 'lucide-react';
import type { ReactNode } from 'react';
import { ExternalAnchor } from '@/components/ui/external-link.tsx';
import { formatValue } from '@/src/core.ts';

/** A figure is bold text. The link around it reaches past the text, so a tap hits it. */
export const FIGURE_CLASS =
  "relative font-semibold hover:underline focus-visible:underline after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']";

type ById = ReadonlyMap<string, Evidence>;

/** The link of one stored figure to the page it came from. A missing id shows a dash, never a number. */
export function StoredLink({
  id,
  byId,
  className,
  render,
}: {
  id: string | undefined;
  byId: ById;
  className: string;
  render: (item: Evidence) => ReactNode;
}) {
  const item = id ? byId.get(id) : undefined;
  if (!item) return <span className="text-app-faint">-</span>;
  return (
    <ExternalAnchor
      href={item.source.url}
      title={item.label}
      data-figure={item.id}
      className={className}
    >
      {render(item)}
    </ExternalAnchor>
  );
}

/** One stored figure, as a link to the page it came from. */
export function FigureLink({ id, byId }: { id: string | undefined; byId: ById }) {
  return <StoredLink id={id} byId={byId} className={FIGURE_CLASS} render={formatValue} />;
}

/** A transaction, as a stored figure: mono type, an underline on hover and a small icon that says it opens another site. */
export function TransactionLink({ id, byId }: { id: string | undefined; byId: ById }) {
  return (
    <StoredLink
      id={id}
      byId={byId}
      className="relative inline-flex items-center gap-1 font-mono hover:underline focus-visible:underline after:absolute after:inset-x-0 after:-inset-y-2 after:content-['']"
      render={(item) => (
        <>
          {formatValue(item)}
          <ExternalLink className="size-3 text-app-faint" aria-hidden />
        </>
      )}
    />
  );
}
