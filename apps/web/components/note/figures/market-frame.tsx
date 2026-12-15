import type { ReactNode } from 'react';
import { marketTable as M } from '@/components/ui/table/market-table.ts';

/** A table in the card of the Angler Trade markets table: a title and a subtitle over it, and an optional `aside` at the end of the header. */
export function MarketFrame({
  title,
  subtitle,
  aside,
  children,
}: {
  title: string;
  subtitle?: ReactNode;
  aside?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className={M.frame} aria-label={title}>
      <header className={M.header}>
        <h2 className={M.title}>{title}</h2>
        {subtitle && <p className={M.subtitle}>{subtitle}</p>}
        {aside}
      </header>
      <div className={M.scroll}>{children}</div>
    </section>
  );
}
