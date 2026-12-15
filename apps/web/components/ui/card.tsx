import type { ReactNode } from 'react';

/** The surface that a card and a list of rows share: the card of Angler Trade. */
export const SURFACE = 'surface-card rounded-2xl';

/** A card; with a title, a header row over a hairline, as the cards of Angler Trade have. */
export function Card({ title, children }: { title?: string | undefined; children: ReactNode }) {
  if (!title) return <section className={`${SURFACE} px-card-x py-card-y`}>{children}</section>;
  return (
    <section className={`${SURFACE} overflow-hidden`}>
      <h2 className="border-b border-app-hairline px-4 py-3 text-[14px] font-semibold text-app-ink">
        {title}
      </h2>
      <div className="px-card-x py-card-y">{children}</div>
    </section>
  );
}

/** A card that opens on a click: a long text a visitor reads on purpose stays out of the way of the list under it. */
export function FoldCard({
  title,
  hint,
  children,
}: {
  title: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <details className={`${SURFACE} px-card-x py-card-y`}>
      <summary className="cursor-pointer">
        <h2 className="inline text-[14px] font-semibold text-app-ink">{title}</h2>
        {hint && <span className="text-body text-app-muted"> ({hint})</span>}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
