import { ChevronRight } from 'lucide-react';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { SURFACE } from '@/components/card';

/** The surface of a list of rows. */
export function ListCard({ children }: { children: ReactNode }) {
  return <ul className={`overflow-hidden ${SURFACE}`}>{children}</ul>;
}

const ROW = 'flex gap-3 px-4 py-(--news-padding)';

/**
 * One row of a list: avatar, a top line (symbol, badges, time), and the lines below it. With an
 * `href` the whole row is a link with a chevron.
 */
export function NoteRow({
  href,
  avatar,
  top,
  children,
}: {
  href?: string;
  avatar: ReactNode;
  top: ReactNode;
  children: ReactNode;
}) {
  const body = (
    <>
      {avatar}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">{top}</div>
        {children}
      </div>
    </>
  );
  return (
    <li className="border-b border-app-hairline last:border-b-0">
      {href ? (
        <Link href={href} className={`${ROW} items-center hover:bg-app-chip`}>
          {body}
          <ChevronRight className="size-4 shrink-0 text-app-faint" aria-hidden />
        </Link>
      ) : (
        <div className={ROW}>{body}</div>
      )}
    </li>
  );
}
