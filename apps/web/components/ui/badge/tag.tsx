import type { ReactNode } from 'react';

/** A short status word in the 10 px uppercase of the Angler design system: the only uppercase text. */
export function Tag({ title, children }: { title?: string; children: ReactNode }) {
  return (
    <span
      title={title}
      className="inline-flex h-5 shrink-0 items-center rounded-tag bg-app-chip px-1.5 text-tag text-app-muted"
    >
      {children}
    </span>
  );
}
