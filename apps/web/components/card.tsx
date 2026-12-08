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
