import type { ReactNode } from 'react';

export function Card({ title, children }: { title?: string | undefined; children: ReactNode }) {
  return (
    <section className="rounded-2xl border border-app-hairline bg-app-card px-5 py-4 shadow-sm">
      {title && (
        <h2 className="mb-1 text-[12px] font-semibold uppercase tracking-wide text-app-faint">
          {title}
        </h2>
      )}
      {children}
    </section>
  );
}
