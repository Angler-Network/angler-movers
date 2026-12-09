import type { ReactNode } from 'react';

/** The surface that a card and a list of rows share. */
export const SURFACE = 'rounded-card border border-app-hairline bg-app-card shadow-sm';

export function Card({ title, children }: { title?: string | undefined; children: ReactNode }) {
  return (
    <section className={`${SURFACE} px-card-x py-card-y`}>
      {title && (
        <h2 className="mb-1 text-caption font-semibold uppercase tracking-wide text-app-faint">
          {title}
        </h2>
      )}
      {children}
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
        <h2 className="inline text-caption font-semibold uppercase tracking-wide text-app-faint">
          {title}
        </h2>
        {hint && <span className="text-small text-app-muted"> ({hint})</span>}
      </summary>
      <div className="mt-3">{children}</div>
    </details>
  );
}
